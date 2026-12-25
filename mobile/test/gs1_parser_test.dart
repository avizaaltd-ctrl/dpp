import 'package:avizaa_dpp_mobile/core/gs1/gs1_parser.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Gs1Parser (Flutter parity with @avizaa/dpp-core)', () {
    test('parses full HTTPS GS1 Digital Link URLs', () {
      final parsed = Gs1Parser.parse(
        'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142?ref=qr',
      );
      expect(parsed, isNotNull);
      expect(parsed!.gtin, '04012345678901');
      expect(parsed.batchLot, 'BATCH2027A');
      expect(parsed.serialNumber, 'SN000142');
      expect(parsed.canonicalPath, '/01/04012345678901/10/BATCH2027A/21/SN000142');
    });

    test('parses relative path, parenthesized GS1, and raw FNC1 DataMatrix', () {
      expect(
        Gs1Parser.parse('/01/04012345678994/10/BESS2027Q1/21/IND88001')?.canonicalPath,
        '/01/04012345678994/10/BESS2027Q1/21/IND88001',
      );
      expect(
        Gs1Parser.parse('(01)04012345678901(10)BATCH2027A(21)SN000142')?.canonicalPath,
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
      );
      expect(
        Gs1Parser.parse(']d2010401234567890110BATCH2027A\x1d21SN000142')?.canonicalPath,
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
      );
    });

    test('rejects invalid GTIN and non-GS1 URIs', () {
      expect(Gs1Parser.isValidSegments('123', 'BATCH', 'SN1'), isFalse);
      expect(Gs1Parser.parse('https://example.com/menu'), isNull);
      expect(Gs1Parser.parse('   '), isNull);
    });

    test('encodes and decodes NFC Forum RTD-URI NDEF payload losslessly', () {
      final url = Gs1Parser.buildGs1Url(
        'https://dpp.avizaa.com/',
        '04012345678901',
        'BATCH2027A',
        'SN000142',
      );
      expect(url, 'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142');

      final payload = Gs1Parser.buildNdefUriPayload(url);
      expect(payload.first, 0x04); // https:// prefix code

      final decoded = Gs1Parser.parseNdefUriRecord(payload);
      expect(decoded.uri, url);
      expect(decoded.gs1?.canonicalPath, '/01/04012345678901/10/BATCH2027A/21/SN000142');
    });
  });
}
