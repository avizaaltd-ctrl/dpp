import 'package:material_ui/material_ui.dart';
import '../../core/gs1/gs1_parser.dart';
import '../../core/theme/avizaa_theme.dart';
import '../../scanners/scanner_contracts.dart';

/// Interactive NFC Tap-to-Read & Factory NTAG 213/215/216 Tag Writer tab,
/// plus quick manual GS1 Digital Link parser.
class NfcScannerTab extends StatefulWidget {
  const NfcScannerTab({
    super.key,
    required this.nfcService,
    required this.apiBaseUrl,
    required this.onResolvedScan,
  });

  final NfcScannerService nfcService;
  final String apiBaseUrl;
  final ValueChanged<BatteryScanResult> onResolvedScan;

  @override
  State<NfcScannerTab> createState() => _NfcScannerTabState();
}

class _NfcScannerTabState extends State<NfcScannerTab> {
  NfcHardwareState _hardwareState = NfcHardwareState.unsupported;
  bool _busy = false;
  String? _statusMessage;
  String? _errorMessage;

  final _writeUrlCtrl = TextEditingController(
    text: 'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142',
  );
  final _manualGs1Ctrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _refreshAvailability();
  }

  @override
  void dispose() {
    _writeUrlCtrl.dispose();
    _manualGs1Ctrl.dispose();
    widget.nfcService.stopSession();
    super.dispose();
  }

  Future<void> _refreshAvailability() async {
    final state = await widget.nfcService.checkAvailability();
    if (mounted) setState(() => _hardwareState = state);
  }

  Future<void> _startRead() async {
    setState(() {
      _busy = true;
      _errorMessage = null;
      _statusMessage = 'Hold phone near the battery NFC sticker…';
    });
    try {
      final result = await widget.nfcService.readGs1Tag();
      if (!mounted) return;
      setState(() => _statusMessage = 'Tag detected: ${result.identifiers.canonicalPath}');
      widget.onResolvedScan(result);
    } catch (err) {
      if (mounted) {
        setState(() {
          _errorMessage = err.toString();
          _statusMessage = null;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _startWrite() async {
    setState(() {
      _busy = true;
      _errorMessage = null;
      _statusMessage = 'Hold phone against blank NTAG 213/215/216 tag to write…';
    });
    try {
      await widget.nfcService.writeGs1Tag(gs1Url: _writeUrlCtrl.text.trim());
      if (mounted) {
        setState(() => _statusMessage = 'GS1 Digital Link written to NFC tag successfully!');
      }
    } catch (err) {
      if (mounted) {
        setState(() {
          _errorMessage = err.toString();
          _statusMessage = null;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _resolveManual() {
    setState(() => _errorMessage = null);
    final parsed = Gs1Parser.parse(_manualGs1Ctrl.text);
    if (parsed == null) {
      setState(() {
        _errorMessage =
            'Invalid GS1 string. Use /01/{gtin}/10/{batch}/21/{serial} or (01)...(10)...(21)...';
      });
      return;
    }
    widget.onResolvedScan(
      BatteryScanResult(
        source: ScanSource.manual,
        rawPayload: _manualGs1Ctrl.text.trim(),
        identifiers: parsed,
        scannedAt: DateTime.now().toUtc(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final badgeText = switch (_hardwareState) {
      NfcHardwareState.available => 'Hardware NFC Ready',
      NfcHardwareState.disabled => 'NFC Disabled in Settings',
      NfcHardwareState.unsupported => 'NFC Not Available on Device',
    };

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AvizaaColors.emeraldSoft,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(Icons.nfc_rounded, color: AvizaaColors.emerald, size: 28),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Tap Battery NFC Tag',
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            badgeText,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: _hardwareState == NfcHardwareState.available
                                  ? AvizaaColors.emerald
                                  : AvizaaColors.gold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                const Text(
                  'Reads NFC Forum RTD-URI NDEF records from physical NTAG 213/215/216 stickers on EV, LMT, and industrial battery packs.',
                  style: TextStyle(fontSize: 13, color: AvizaaColors.textSecondary),
                ),
                const SizedBox(height: 14),
                if (_statusMessage != null)
                  Container(
                    padding: const EdgeInsets.all(10),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      color: AvizaaColors.emeraldSoft,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(_statusMessage!, style: const TextStyle(color: AvizaaColors.petrolDark, fontSize: 12.5)),
                  ),
                if (_errorMessage != null)
                  Container(
                    padding: const EdgeInsets.all(10),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      color: AvizaaColors.dangerSoft,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(_errorMessage!, style: const TextStyle(color: AvizaaColors.danger, fontSize: 12.5)),
                  ),
                ElevatedButton.icon(
                  onPressed: _busy ? null : _startRead,
                  icon: const Icon(Icons.sensors_rounded),
                  label: Text(_busy ? 'Scanning NFC…' : 'Start NFC Tap Scan'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Factory Floor: Write GS1 NFC Sticker',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Program a blank writable NTAG 213/215/216 sticker with a canonical EU Battery Passport GS1 Digital Link URI.',
                  style: TextStyle(fontSize: 12.5, color: AvizaaColors.textSecondary),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _writeUrlCtrl,
                  decoration: const InputDecoration(
                    labelText: 'GS1 Digital Link URL to Encode',
                  ),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _startWrite,
                  icon: const Icon(Icons.edit_note_rounded),
                  label: const Text('Write NDEF URI to NFC Tag'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Manual GS1 String / Simulator Test',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _manualGs1Ctrl,
                  decoration: const InputDecoration(
                    labelText: 'Paste GS1 URL or (01)...(10)...(21)...',
                    hintText: '(01)04012345678901(10)BATCH2027A(21)SN000142',
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    ActionChip(
                      label: const Text('Sample LMT Battery'),
                      onPressed: () => _manualGs1Ctrl.text =
                          '(01)04012345678901(10)BATCH2027A(21)SN000142',
                    ),
                    ActionChip(
                      label: const Text('Sample Industrial BESS'),
                      onPressed: () => _manualGs1Ctrl.text =
                          '${widget.apiBaseUrl}/01/04012345678994/10/BESS2027Q1/21/IND88001',
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                ElevatedButton(
                  onPressed: _resolveManual,
                  child: const Text('Parse & Inspect Passport'),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
