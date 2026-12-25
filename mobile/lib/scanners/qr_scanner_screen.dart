import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../core/gs1/gs1_parser.dart';
import '../core/theme/avizaa_theme.dart';
import 'scanner_contracts.dart';

/// Live camera QR & GS1 DataMatrix scanner tab built with `mobile_scanner`.
/// Automatically parses GS1 Digital Links and emits a [BatteryScanResult].
class QrScannerView extends StatefulWidget {
  const QrScannerView({
    super.key,
    required this.onValidScan,
  });

  final ValueChanged<BatteryScanResult> onValidScan;

  @override
  State<QrScannerView> createState() => _QrScannerViewState();
}

class _QrScannerViewState extends State<QrScannerView> {
  final MobileScannerController _controller = MobileScannerController(
    detectionSpeed: DetectionSpeed.normal,
    formats: const [BarcodeFormat.qrCode, BarcodeFormat.dataMatrix],
  );

  bool _torchOn = false;
  bool _handlingScan = false;
  String? _statusMessage;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    if (_handlingScan) return;
    for (final barcode in capture.barcodes) {
      final raw = barcode.rawValue;
      if (raw == null || raw.trim().isEmpty) continue;

      final parsed = Gs1Parser.parse(raw);
      if (parsed != null) {
        _handlingScan = true;
        widget.onValidScan(
          BatteryScanResult(
            source: ScanSource.qr,
            rawPayload: raw,
            identifiers: parsed,
            scannedAt: DateTime.now().toUtc(),
          ),
        );
        // Re-arm after navigation cooldown
        Future<void>.delayed(const Duration(seconds: 2), () {
          if (mounted) _handlingScan = false;
        });
        return;
      }

      if (mounted) {
        setState(() {
          _statusMessage = 'Non-GS1 barcode ignored: ${raw.length > 42 ? '${raw.substring(0, 42)}…' : raw}';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        MobileScanner(
          controller: _controller,
          onDetect: _onDetect,
          errorBuilder: (context, error) => Container(
            color: AvizaaColors.petrolDark,
            padding: const EdgeInsets.all(24),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.videocam_off_rounded, color: AvizaaColors.emeraldBright, size: 48),
                  const SizedBox(height: 12),
                  const Text(
                    'Camera Access Required',
                    style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    error.errorDetails?.message ?? 'Grant camera permission in OS Settings to scan battery QR labels.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white70, fontSize: 13),
                  ),
                ],
              ),
            ),
          ),
        ),
        // Emerald framing reticle overlay
        IgnorePointer(
          child: Center(
            child: Container(
              width: 250,
              height: 250,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AvizaaColors.emeraldBright, width: 3),
              ),
            ),
          ),
        ),
        // Top helper banner
        Positioned(
          top: 16,
          left: 16,
          right: 16,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: AvizaaColors.petrolDark.withValues(alpha: 0.85),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              _statusMessage ?? 'Point camera at EU Battery Passport QR or GS1 DataMatrix',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w500),
            ),
          ),
        ),
        // Torch & switch camera controls
        Positioned(
          bottom: 24,
          left: 24,
          right: 24,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              FilledButton.tonalIcon(
                style: FilledButton.styleFrom(
                  backgroundColor: AvizaaColors.petrolDark.withValues(alpha: 0.88),
                  foregroundColor: Colors.white,
                ),
                onPressed: () async {
                  await _controller.toggleTorch();
                  setState(() => _torchOn = !_torchOn);
                },
                icon: Icon(_torchOn ? Icons.flash_on_rounded : Icons.flash_off_rounded),
                label: Text(_torchOn ? 'Flash On' : 'Flash Off'),
              ),
              const SizedBox(width: 12),
              FilledButton.tonalIcon(
                style: FilledButton.styleFrom(
                  backgroundColor: AvizaaColors.petrolDark.withValues(alpha: 0.88),
                  foregroundColor: Colors.white,
                ),
                onPressed: () => _controller.switchCamera(),
                icon: const Icon(Icons.cameraswitch_rounded),
                label: const Text('Flip'),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
