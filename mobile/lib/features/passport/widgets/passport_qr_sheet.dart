import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import '../../../core/gs1/gs1_parser.dart';
import '../../../core/models/passport_models.dart';
import '../../../core/theme/avizaa_theme.dart';
import '../../../scanners/scanner_contracts.dart';

/// Bottom sheet rendering a scannable GS1 Digital Link QR code for any Battery Passport,
/// with native Share, Copy Link, and one-tap Factory NFC Tag Programming.
class PassportQrSheet extends StatefulWidget {
  const PassportQrSheet({
    super.key,
    required this.passport,
    required this.apiBaseUrl,
    required this.nfcService,
  });

  final ResolvedPassport passport;
  final String apiBaseUrl;
  final NfcScannerService nfcService;

  @override
  State<PassportQrSheet> createState() => _PassportQrSheetState();
}

class _PassportQrSheetState extends State<PassportQrSheet> {
  bool _writingNfc = false;
  String? _nfcFeedback;
  bool _nfcError = false;

  String get _fullGs1Url {
    final base = widget.apiBaseUrl.replaceFirst(RegExp(r'/+$'), '');
    final path = widget.passport.gs1DigitalLink.startsWith('/')
        ? widget.passport.gs1DigitalLink
        : '/${widget.passport.gs1DigitalLink}';
    return '$base$path';
  }

  Future<void> _sharePassport() async {
    final text =
        'EU Digital Battery Passport — ${widget.passport.modelName}\n'
        'Category: ${widget.passport.batteryCategory} (${widget.passport.capacityKwh} kWh)\n'
        'GS1 Digital Link: $_fullGs1Url';
    await SharePlus.instance.share(
      ShareParams(
        text: text,
        subject: 'Avizaa DPP: ${widget.passport.modelName}',
      ),
    );
  }

  Future<void> _copyLink() async {
    await Clipboard.setData(ClipboardData(text: _fullGs1Url));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('GS1 Digital Link copied to clipboard')),
    );
  }

  Future<void> _writeToNfcSticker() async {
    setState(() {
      _writingNfc = true;
      _nfcError = false;
      _nfcFeedback = 'Hold phone steady against blank NTAG 213/215/216 sticker…';
    });
    try {
      await widget.nfcService.writeGs1Tag(gs1Url: _fullGs1Url);
      if (mounted) {
        setState(() {
          _nfcError = false;
          _nfcFeedback = 'Written to NFC tag successfully!';
        });
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _nfcError = true;
          _nfcFeedback = err.toString();
        });
      }
    } finally {
      if (mounted) setState(() => _writingNfc = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final parsed = Gs1Parser.parse(_fullGs1Url);

    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'GS1 Battery Passport QR Label',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            Text(
              widget.passport.modelName,
              style: const TextStyle(fontSize: 13, color: AvizaaColors.textSecondary),
            ),
            const SizedBox(height: 16),
            Center(
              child: Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: AvizaaColors.border, width: 1.5),
                ),
                child: QrImageView(
                  data: _fullGs1Url,
                  version: QrVersions.auto,
                  size: 210,
                  backgroundColor: Colors.white,
                  eyeStyle: const QrEyeStyle(
                    eyeShape: QrEyeShape.square,
                    color: AvizaaColors.petrolDark,
                  ),
                  dataModuleStyle: const QrDataModuleStyle(
                    dataModuleShape: QrDataModuleShape.square,
                    color: AvizaaColors.petrolDark,
                  ),
                ),
              ),
            ),
            if (parsed != null) ...[
              const SizedBox(height: 14),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 6,
                children: [
                  _Gs1Chip(ai: '01 GTIN', value: parsed.gtin),
                  _Gs1Chip(ai: '10 Batch', value: parsed.batchLot),
                  _Gs1Chip(ai: '21 Serial', value: parsed.serialNumber),
                ],
              ),
            ],
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AvizaaColors.surfaceAlt,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                _fullGs1Url,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 11.5,
                  color: AvizaaColors.textPrimary,
                ),
              ),
            ),
            if (_nfcFeedback != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: _nfcError ? AvizaaColors.dangerSoft : AvizaaColors.emeraldSoft,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  _nfcFeedback!,
                  style: TextStyle(
                    fontSize: 12.5,
                    color: _nfcError ? AvizaaColors.danger : AvizaaColors.petrolDark,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed: _sharePassport,
                    icon: const Icon(Icons.share_rounded, size: 18),
                    label: const Text('Share'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _copyLink,
                    icon: const Icon(Icons.copy_rounded, size: 18),
                    label: const Text('Copy URI'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _writingNfc ? null : _writeToNfcSticker,
              icon: const Icon(Icons.nfc_rounded, size: 18),
              label: Text(_writingNfc ? 'Hold Phone Near NFC Tag…' : 'Write to Physical NFC Tag'),
            ),
          ],
        ),
      ),
    );
  }
}

class _Gs1Chip extends StatelessWidget {
  const _Gs1Chip({required this.ai, required this.value});

  final String ai;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: AvizaaColors.emeraldSoft,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        '$ai: $value',
        style: const TextStyle(
          fontFamily: 'monospace',
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: AvizaaColors.petrolDark,
        ),
      ),
    );
  }
}
