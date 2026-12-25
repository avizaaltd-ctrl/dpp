import 'dart:convert';
import 'dart:typed_data';

/// Canonical GS1 Digital Link identifiers extracted from QR, DataMatrix, or NFC tags.
class Gs1DigitalLinkIdentifiers {
  const Gs1DigitalLinkIdentifiers({
    required this.gtin,
    required this.batchLot,
    required this.serialNumber,
    required this.canonicalPath,
    required this.rawInput,
  });

  final String gtin;
  final String batchLot;
  final String serialNumber;
  final String canonicalPath;
  final String rawInput;
}

class NdefUriDecodeResult {
  const NdefUriDecodeResult({required this.uri, required this.gs1});

  final String uri;
  final Gs1DigitalLinkIdentifiers? gs1;
}

/// Platform-agnostic GS1 Digital Link & NFC Forum RTD-URI 1.0 utilities.
/// Mirrors `@avizaa/dpp-core/src/gs1.ts` 1:1 so Web and Flutter parse identically.
class Gs1Parser {
  Gs1Parser._();

  static final RegExp _gtinRegex = RegExp(r'^(\d{8}|\d{12,14})$');
  static final RegExp _safeSegmentRegex = RegExp(r'^[A-Za-z0-9._-]{1,64}$');
  static final RegExp _pathRegex = RegExp(
    r'/01/([^/?#]+)/10/([^/?#]+)/21/([^/?#]+)',
    caseSensitive: false,
  );
  static final RegExp _parenRegex = RegExp(
    r'\(01\)(\d{8}|\d{12,14})\(10\)([^()]+)\(21\)([^()]+)',
  );
  static final RegExp _fnc1PrefixRegex = RegExp(r'^\]d2|^\]Q3', caseSensitive: false);
  static final RegExp _fnc1Regex = RegExp(r'^01(\d{14})10([^\x1d]+)\x1d21([^\x1d]+)$');

  static const Map<int, String> _ndefUriPrefixes = {
    0x00: '',
    0x01: 'http://www.',
    0x02: 'https://www.',
    0x03: 'http://',
    0x04: 'https://',
  };

  static bool isValidSegments(String gtin, String batchLot, String serialNumber) {
    return _gtinRegex.hasMatch(gtin) &&
        _safeSegmentRegex.hasMatch(batchLot) &&
        _safeSegmentRegex.hasMatch(serialNumber);
  }

  static String buildGs1Path(String gtin, String batchLot, String serialNumber) {
    return '/01/${Uri.encodeComponent(gtin)}/10/${Uri.encodeComponent(batchLot)}/21/${Uri.encodeComponent(serialNumber)}';
  }

  static String buildGs1Url(
    String baseUrl,
    String gtin,
    String batchLot,
    String serialNumber,
  ) {
    final normalized = baseUrl.replaceFirst(RegExp(r'/+$'), '');
    return '$normalized${buildGs1Path(gtin, batchLot, serialNumber)}';
  }

  /// Parses any real-world QR URL, relative path, parenthesized GS1 string, or
  /// raw GS1 DataMatrix FNC1 (`\x1d`) barcode into canonical EU Battery Passport IDs.
  static Gs1DigitalLinkIdentifiers? parse(String rawInput) {
    final trimmed = rawInput.trim();
    if (trimmed.isEmpty) return null;

    // 1. Full URL or relative path: .../01/{gtin}/10/{batch}/21/{serial}
    final pathMatch = _pathRegex.firstMatch(trimmed);
    if (pathMatch != null) {
      final gtin = Uri.decodeComponent(pathMatch.group(1)!);
      final batchLot = Uri.decodeComponent(pathMatch.group(2)!);
      final serialNumber = Uri.decodeComponent(pathMatch.group(3)!);
      if (isValidSegments(gtin, batchLot, serialNumber)) {
        return Gs1DigitalLinkIdentifiers(
          gtin: gtin,
          batchLot: batchLot,
          serialNumber: serialNumber,
          canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
          rawInput: trimmed,
        );
      }
    }

    // 2. Parenthesized GS1 element string: (01)04012345678901(10)BATCH2027A(21)SN000142
    final parenMatch = _parenRegex.firstMatch(trimmed);
    if (parenMatch != null) {
      final gtin = parenMatch.group(1)!;
      final batchLot = parenMatch.group(2)!;
      final serialNumber = parenMatch.group(3)!;
      if (isValidSegments(gtin, batchLot, serialNumber)) {
        return Gs1DigitalLinkIdentifiers(
          gtin: gtin,
          batchLot: batchLot,
          serialNumber: serialNumber,
          canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
          rawInput: trimmed,
        );
      }
    }

    // 3. Raw GS1 DataMatrix FNC1 (\x1d) barcode: 01<14-digit-gtin>10<batch>\x1d21<serial>
    final cleanFnc1 = trimmed.replaceFirst(_fnc1PrefixRegex, '');
    final fncMatch = _fnc1Regex.firstMatch(cleanFnc1);
    if (fncMatch != null) {
      final gtin = fncMatch.group(1)!;
      final batchLot = fncMatch.group(2)!;
      final serialNumber = fncMatch.group(3)!;
      if (isValidSegments(gtin, batchLot, serialNumber)) {
        return Gs1DigitalLinkIdentifiers(
          gtin: gtin,
          batchLot: batchLot,
          serialNumber: serialNumber,
          canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
          rawInput: trimmed,
        );
      }
    }

    return null;
  }

  /// Decodes an NFC Forum RTD-URI NDEF payload (byte 0 = prefix code, rest = UTF-8 URI).
  static NdefUriDecodeResult parseNdefUriRecord(List<int> payloadBytes) {
    if (payloadBytes.isEmpty) {
      return const NdefUriDecodeResult(uri: '', gs1: null);
    }
    final prefix = _ndefUriPrefixes[payloadBytes.first] ?? '';
    final suffix = utf8.decode(payloadBytes.sublist(1), allowMalformed: true);
    final uri = '$prefix$suffix';
    return NdefUriDecodeResult(uri: uri, gs1: parse(uri));
  }

  /// Encodes a GS1 Digital Link URL into an NFC Forum RTD-URI NDEF payload
  /// ready to write onto physical NTAG 213/215/216 stickers.
  static Uint8List buildNdefUriPayload(String gs1Url) {
    var prefixCode = 0x00;
    var remainder = gs1Url;

    if (gs1Url.startsWith('https://www.')) {
      prefixCode = 0x02;
      remainder = gs1Url.substring('https://www.'.length);
    } else if (gs1Url.startsWith('http://www.')) {
      prefixCode = 0x01;
      remainder = gs1Url.substring('http://www.'.length);
    } else if (gs1Url.startsWith('https://')) {
      prefixCode = 0x04;
      remainder = gs1Url.substring('https://'.length);
    } else if (gs1Url.startsWith('http://')) {
      prefixCode = 0x03;
      remainder = gs1Url.substring('http://'.length);
    }

    final encodedRemainder = utf8.encode(remainder);
    final result = Uint8List(1 + encodedRemainder.length);
    result[0] = prefixCode;
    result.setRange(1, result.length, encodedRemainder);
    return result;
  }
}
