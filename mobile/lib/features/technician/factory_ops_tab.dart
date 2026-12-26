import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/gs1/gs1_parser.dart';
import '../../core/models/passport_models.dart';
import '../../core/theme/avizaa_theme.dart';
import '../../scanners/scanner_contracts.dart';
import 'bms_telemetry_sheet.dart';
import 'gap_report_sheet.dart';

enum BatchTagStatus { pending, written, verified, mismatch }

class BatchNfcItem {
  BatchNfcItem({
    required this.passportId,
    required this.modelName,
    required this.gs1Path,
    required this.batteryCategory,
    required this.batteryStatus,
    this.status = BatchTagStatus.pending,
    this.note,
  });

  final String passportId;
  final String modelName;
  final String gs1Path;
  final String batteryCategory;
  final String batteryStatus;
  BatchTagStatus status;
  String? note;
}

/// Manufacturer & Technician Operations hub:
/// 1. Live BMS Telemetry Push (Points 61–71)
/// 2. EU Feb 2027 Compliance Gap Report + PDF/CSV Audit Export
/// 3. Factory Batch NFC Sticker Writer & Verifier (Write -> Tap-to-Verify GS1 match)
class FactoryOpsTab extends StatefulWidget {
  const FactoryOpsTab({
    super.key,
    required this.apiClient,
    required this.nfcService,
    required this.session,
    required this.fallbackPublicPassports,
    required this.onRequestLogin,
    required this.onOpenPassport,
  });

  final DppApiClient apiClient;
  final NfcScannerService nfcService;
  final AuthSession? session;
  final List<PassportSummary> fallbackPublicPassports;
  final Future<void> Function() onRequestLogin;
  final ValueChanged<String> onOpenPassport;

  @override
  State<FactoryOpsTab> createState() => _FactoryOpsTabState();
}

class _FactoryOpsTabState extends State<FactoryOpsTab> {
  List<BatchNfcItem> _items = [];
  bool _loading = false;
  bool _nfcBusy = false;
  String? _bannerMessage;
  bool _bannerIsError = false;

  bool get _canPushBms => widget.session?.user.canPushBms ?? false;
  bool get _canViewGap => widget.session?.user.canViewGapReport ?? false;

  @override
  void initState() {
    super.initState();
    _loadBatchItems();
  }

  @override
  void didUpdateWidget(covariant FactoryOpsTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.session?.token != widget.session?.token ||
        oldWidget.fallbackPublicPassports.length != widget.fallbackPublicPassports.length) {
      _loadBatchItems();
    }
  }

  Future<void> _loadBatchItems() async {
    if (_canPushBms) {
      setState(() => _loading = true);
      try {
        final tenantPassports = await widget.apiClient.listTenantPassports();
        if (!mounted) return;
        setState(() {
          _items = tenantPassports
              .map(
                (p) => BatchNfcItem(
                  passportId: p.id,
                  modelName: p.modelName,
                  gs1Path: p.gs1Path,
                  batteryCategory: p.batteryCategory,
                  batteryStatus: p.batteryStatus,
                ),
              )
              .toList();
          _bannerMessage = null;
        });
      } catch (err) {
        if (mounted) {
          setState(() {
            _bannerIsError = true;
            _bannerMessage = 'Could not load tenant batch: $err';
          });
        }
      } finally {
        if (mounted) setState(() => _loading = false);
      }
    } else {
      setState(() {
        _items = widget.fallbackPublicPassports
            .map(
              (p) => BatchNfcItem(
                passportId: p.id,
                modelName: p.modelName,
                gs1Path: p.gs1Path,
                batteryCategory: p.batteryCategory,
                batteryStatus: p.batteryStatus,
              ),
            )
            .toList();
      });
    }
  }

  Future<void> _writeSticker(BatchNfcItem item) async {
    final parsed = Gs1Parser.parse(item.gs1Path);
    if (parsed == null) return;
    final url = Gs1Parser.buildGs1Url(
      widget.apiClient.baseUrl,
      parsed.gtin,
      parsed.batchLot,
      parsed.serialNumber,
    );

    setState(() {
      _nfcBusy = true;
      _bannerIsError = false;
      _bannerMessage = 'Hold phone against blank NFC sticker for ${item.modelName}…';
    });

    try {
      await widget.nfcService.writeGs1Tag(
        gs1Url: url,
        promptMessage: 'Write NFC tag for ${item.modelName}',
      );
      if (!mounted) return;
      setState(() {
        item.status = BatchTagStatus.written;
        item.note = 'Programmed — tap Verify to confirm readback';
        _bannerIsError = false;
        _bannerMessage = 'Wrote ${item.gs1Path}. Tap Verify NFC to confirm sticker integrity.';
      });
    } catch (err) {
      if (mounted) {
        setState(() {
          _bannerIsError = true;
          _bannerMessage = 'NFC Write failed: $err';
        });
      }
    } finally {
      if (mounted) setState(() => _nfcBusy = false);
    }
  }

  Future<void> _verifySticker(BatchNfcItem item) async {
    setState(() {
      _nfcBusy = true;
      _bannerIsError = false;
      _bannerMessage = 'Tap the physical NFC sticker on ${item.modelName} to verify…';
    });

    try {
      final scan = await widget.nfcService.readGs1Tag(
        promptMessage: 'Verify NFC sticker for ${item.modelName}',
      );
      if (!mounted) return;
      final matched = scan.identifiers.canonicalPath == item.gs1Path;
      setState(() {
        if (matched) {
          item.status = BatchTagStatus.verified;
          item.note = 'Verified exact GS1 match (${scan.identifiers.serialNumber})';
          _bannerIsError = false;
          _bannerMessage = 'VERIFIED ✓ Sticker matches ${item.gs1Path}';
        } else {
          item.status = BatchTagStatus.mismatch;
          item.note = 'Mismatch! Sticker reads ${scan.identifiers.canonicalPath}';
          _bannerIsError = true;
          _bannerMessage =
              'MISMATCH ✗ Expected ${item.gs1Path}, got ${scan.identifiers.canonicalPath}';
        }
      });
    } catch (err) {
      if (mounted) {
        setState(() {
          _bannerIsError = true;
          _bannerMessage = 'NFC Verify failed: $err';
        });
      }
    } finally {
      if (mounted) setState(() => _nfcBusy = false);
    }
  }

  void _openBmsSheet(BatchNfcItem item) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => BmsTelemetrySheet(
        apiClient: widget.apiClient,
        passportId: item.passportId,
        modelName: item.modelName,
        gs1Path: item.gs1Path,
        initialStatus: item.batteryStatus,
        onIngested: (receipt) {
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                'Synced ${receipt.updatedPoints.length} BMS points for ${item.modelName}',
              ),
            ),
          );
        },
      ),
    );
  }

  void _openGapReport(BatchNfcItem item) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => GapReportSheet(
        apiClient: widget.apiClient,
        passportId: item.passportId,
        modelName: item.modelName,
      ),
    );
  }

  void _resetBatchStatuses() {
    setState(() {
      for (final item in _items) {
        item.status = BatchTagStatus.pending;
        item.note = null;
      }
      _bannerMessage = null;
    });
  }

  (String, Color, Color) _statusBadge(BatchTagStatus status) => switch (status) {
        BatchTagStatus.pending => ('PENDING', AvizaaColors.surfaceAlt, AvizaaColors.textSecondary),
        BatchTagStatus.written => ('WRITTEN', AvizaaColors.cobaltSoft, AvizaaColors.cobalt),
        BatchTagStatus.verified => ('VERIFIED ✓', AvizaaColors.emeraldSoft, AvizaaColors.emerald),
        BatchTagStatus.mismatch => ('MISMATCH ✗', AvizaaColors.dangerSoft, AvizaaColors.danger),
      };

  @override
  Widget build(BuildContext context) {
    final verifiedCount = _items.where((e) => e.status == BatchTagStatus.verified).length;
    final totalCount = _items.length;

    return RefreshIndicator(
      onRefresh: _loadBatchItems,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [AvizaaColors.petrolDark, AvizaaColors.petrolMid],
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.precision_manufacturing_rounded, color: AvizaaColors.emeraldBright),
                    SizedBox(width: 8),
                    Text(
                      'Manufacturer & Field Ops',
                      style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'Push live BMS State-of-Health telemetry, export Feb 2027 PDF/CSV Compliance Gap Reports, and batch-verify factory NFC stickers.',
                  style: TextStyle(color: Colors.white70, fontSize: 12.5),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Batch NFC Verification: $verifiedCount / $totalCount Verified',
                            style: const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                              fontSize: 12.5,
                            ),
                          ),
                          const SizedBox(height: 6),
                          LinearProgressIndicator(
                            value: totalCount == 0 ? 0 : verifiedCount / totalCount,
                            minHeight: 7,
                            borderRadius: BorderRadius.circular(999),
                            backgroundColor: Colors.white24,
                            color: AvizaaColors.emeraldBright,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    TextButton(
                      onPressed: _resetBatchStatuses,
                      child: const Text('Reset', style: TextStyle(color: Colors.white70)),
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (!_canPushBms) ...[
            const SizedBox(height: 12),
            Card(
              color: AvizaaColors.goldSoft,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    const Icon(Icons.admin_panel_settings_outlined, color: AvizaaColors.gold),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Text(
                        'Sign in as Manufacturer Admin (admin@avizaa.com) to push live BMS telemetry and export Compliance Gap Reports.',
                        style: TextStyle(fontSize: 12.5),
                      ),
                    ),
                    TextButton(
                      onPressed: widget.onRequestLogin,
                      child: const Text('Sign In'),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (_bannerMessage != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: _bannerIsError ? AvizaaColors.dangerSoft : AvizaaColors.emeraldSoft,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                _bannerMessage!,
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: _bannerIsError ? AvizaaColors.danger : AvizaaColors.petrolDark,
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          if (_loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(),
              ),
            )
          else if (_items.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(20),
                child: Text('No passports loaded yet. Pull to refresh or configure Server URL.'),
              ),
            )
          else
            ..._items.map((item) {
              final (badgeLabel, badgeBg, badgeFg) = _statusBadge(item.status);
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              item.modelName,
                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14.5),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                            decoration: BoxDecoration(
                              color: badgeBg,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              badgeLabel,
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: badgeFg,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        item.gs1Path,
                        style: const TextStyle(
                          fontFamily: 'monospace',
                          fontSize: 11.5,
                          color: AvizaaColors.textMuted,
                        ),
                      ),
                      if (item.note != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          item.note!,
                          style: TextStyle(
                            fontSize: 12,
                            color: item.status == BatchTagStatus.mismatch
                                ? AvizaaColors.danger
                                : AvizaaColors.emerald,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          OutlinedButton.icon(
                            onPressed: _nfcBusy ? null : () => _writeSticker(item),
                            icon: const Icon(Icons.edit_note_rounded, size: 16),
                            label: const Text('Write NFC'),
                          ),
                          ElevatedButton.icon(
                            onPressed: _nfcBusy ? null : () => _verifySticker(item),
                            icon: const Icon(Icons.verified_outlined, size: 16),
                            label: const Text('Verify NFC'),
                          ),
                          if (_canPushBms && item.passportId.isNotEmpty)
                            OutlinedButton.icon(
                              onPressed: () => _openBmsSheet(item),
                              icon: const Icon(Icons.monitor_heart_outlined, size: 16),
                              label: const Text('Push BMS'),
                            ),
                          if (_canViewGap && item.passportId.isNotEmpty)
                            OutlinedButton.icon(
                              onPressed: () => _openGapReport(item),
                              icon: const Icon(Icons.picture_as_pdf_outlined, size: 16),
                              label: const Text('Gap Report'),
                            ),
                          TextButton(
                            onPressed: () => widget.onOpenPassport(item.gs1Path),
                            child: const Text('Inspect →'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}
