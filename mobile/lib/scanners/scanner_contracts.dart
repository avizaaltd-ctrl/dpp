import '../core/gs1/gs1_parser.dart';

enum ScanSource { qr, nfc, manual }

class BatteryScanResult {
  const BatteryScanResult({
    required this.source,
    required this.rawPayload,
    required this.identifiers,
    required this.scannedAt,
  });

  final ScanSource source;
  final String rawPayload;
  final Gs1DigitalLinkIdentifiers identifiers;
  final DateTime scannedAt;
}

enum NfcHardwareState {
  available,
  disabled,
  unsupported,
}

/// Modular hardware contract for reading and writing battery NFC tags.
/// Keeps UI screens decoupled from platform-channel plugins so tests can mock NFC cleanly.
abstract class NfcScannerService {
  Future<NfcHardwareState> checkAvailability();

  Future<BatteryScanResult> readGs1Tag({
    String promptMessage = 'Hold the top of your phone near the battery NFC tag.',
  });

  Future<void> writeGs1Tag({
    required String gs1Url,
    String promptMessage = 'Hold your phone near a writable NTAG 213/215/216 sticker.',
  });

  Future<void> stopSession();
}
