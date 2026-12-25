import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:nfc_manager/ndef_record.dart';
import 'package:nfc_manager/nfc_manager.dart';
import 'package:nfc_manager_ndef/nfc_manager_ndef.dart';
import '../core/gs1/gs1_parser.dart';
import 'scanner_contracts.dart';

/// Production iOS (CoreNFC) & Android NFC NDEF adapter using `nfc_manager` v4 + `nfc_manager_ndef`.
/// Reads standard NTAG 213/215/216 GS1 Digital Link URI stickers and supports factory tag writing.
class NativeNfcScannerService implements NfcScannerService {
  bool get _isMobilePlatform =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.iOS ||
          defaultTargetPlatform == TargetPlatform.android);

  @override
  Future<NfcHardwareState> checkAvailability() async {
    if (!_isMobilePlatform) return NfcHardwareState.unsupported;
    try {
      final state = await NfcManager.instance.checkAvailability();
      return switch (state) {
        NfcAvailability.enabled => NfcHardwareState.available,
        NfcAvailability.disabled => NfcHardwareState.disabled,
        NfcAvailability.unsupported => NfcHardwareState.unsupported,
      };
    } catch (_) {
      return NfcHardwareState.unsupported;
    }
  }

  @override
  Future<BatteryScanResult> readGs1Tag({
    String promptMessage = 'Hold your phone near the battery NFC sticker.',
  }) async {
    final availability = await checkAvailability();
    if (availability != NfcHardwareState.available) {
      throw StateError(
        availability == NfcHardwareState.disabled
            ? 'NFC is turned off in device settings. Enable NFC and try again.'
            : 'NFC hardware is not supported on this device.',
      );
    }

    final completer = Completer<BatteryScanResult>();

    await NfcManager.instance.startSession(
      pollingOptions: const {
        NfcPollingOption.iso14443,
        NfcPollingOption.iso15693,
      },
      alertMessageIos: promptMessage,
      onSessionErrorIos: (err) {
        if (!completer.isCompleted) {
          completer.completeError(StateError('NFC session closed: ${err.message}'));
        }
      },
      onDiscovered: (NfcTag tag) async {
        try {
          final ndef = Ndef.from(tag);
          if (ndef == null) {
            throw StateError('NFC tag detected, but it is not NDEF-formatted.');
          }
          final message = ndef.cachedMessage ?? await ndef.read();
          final records = message?.records ?? const <NdefRecord>[];

          for (final record in records) {
            if (record.payload.isEmpty) continue;
            final decoded = Gs1Parser.parseNdefUriRecord(record.payload);
            if (decoded.gs1 != null) {
              await NfcManager.instance.stopSession(
                alertMessageIos: 'Battery Passport detected!',
              );
              if (!completer.isCompleted) {
                completer.complete(
                  BatteryScanResult(
                    source: ScanSource.nfc,
                    rawPayload: decoded.uri,
                    identifiers: decoded.gs1!,
                    scannedAt: DateTime.now().toUtc(),
                  ),
                );
              }
              return;
            }
          }

          throw StateError(
            'NFC tag read, but no valid EU Battery Passport GS1 Digital Link was found.',
          );
        } catch (err) {
          await NfcManager.instance.stopSession(
            errorMessageIos: err.toString(),
          );
          if (!completer.isCompleted) {
            completer.completeError(err);
          }
        }
      },
    );

    return completer.future;
  }

  @override
  Future<void> writeGs1Tag({
    required String gs1Url,
    String promptMessage = 'Hold phone steady against blank NTAG 213/215/216 tag.',
  }) async {
    final parsed = Gs1Parser.parse(gs1Url);
    if (parsed == null) {
      throw ArgumentError('Cannot write NFC tag: invalid GS1 Digital Link URL ($gs1Url).');
    }

    final availability = await checkAvailability();
    if (availability != NfcHardwareState.available) {
      throw StateError('NFC is unavailable or disabled on this device.');
    }

    final uriPayload = Gs1Parser.buildNdefUriPayload(gs1Url);
    final ndefMessage = NdefMessage(
      records: [
        NdefRecord(
          typeNameFormat: TypeNameFormat.wellKnown,
          type: Uint8List.fromList(const [0x55]), // 'U' = NFC Forum RTD-URI
          identifier: Uint8List(0),
          payload: uriPayload,
        ),
      ],
    );

    final completer = Completer<void>();

    await NfcManager.instance.startSession(
      pollingOptions: const {
        NfcPollingOption.iso14443,
        NfcPollingOption.iso15693,
      },
      alertMessageIos: promptMessage,
      onSessionErrorIos: (err) {
        if (!completer.isCompleted) {
          completer.completeError(StateError('NFC write cancelled: ${err.message}'));
        }
      },
      onDiscovered: (NfcTag tag) async {
        try {
          final ndef = Ndef.from(tag);
          if (ndef == null || !ndef.isWritable) {
            throw StateError('This NFC tag is not writable or is read-only locked.');
          }
          if (ndef.maxSize < ndefMessage.byteLength) {
            throw StateError(
              'NFC tag capacity (${ndef.maxSize} B) is smaller than GS1 URI (${ndefMessage.byteLength} B).',
            );
          }
          await ndef.write(message: ndefMessage);
          await NfcManager.instance.stopSession(
            alertMessageIos: 'GS1 Battery Passport written to NFC tag!',
          );
          if (!completer.isCompleted) completer.complete();
        } catch (err) {
          await NfcManager.instance.stopSession(errorMessageIos: err.toString());
          if (!completer.isCompleted) completer.completeError(err);
        }
      },
    );

    return completer.future;
  }

  @override
  Future<void> stopSession() async {
    if (!_isMobilePlatform) return;
    try {
      await NfcManager.instance.stopSession();
    } catch (_) {
      // Ignore stop errors when no session is active
    }
  }
}
