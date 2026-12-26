import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/storage/offline_passport_cache.dart';
import '../../core/theme/avizaa_theme.dart';
import '../../scanners/scanner_contracts.dart';
import '../technician/bms_telemetry_sheet.dart';
import '../technician/gap_report_sheet.dart';
import 'widgets/bms_health_card.dart';
import 'widgets/passport_qr_sheet.dart';

class PassportScreen extends StatefulWidget {
  const PassportScreen({
    super.key,
    required this.apiClient,
    required this.offlineCache,
    required this.nfcService,
    required this.gs1Path,
    required this.currentAccessTier,
    required this.onRequestLogin,
    this.currentUser,
  });

  final DppApiClient apiClient;
  final OfflinePassportCache offlineCache;
  final NfcScannerService nfcService;
  final String gs1Path;
  final AccessTier Function() currentAccessTier;
  final AuthUser? Function()? currentUser;
  final Future<void> Function() onRequestLogin;

  @override
  State<PassportScreen> createState() => _PassportScreenState();
}

class _PassportScreenState extends State<PassportScreen> {
  ResolvedPassport? _passport;
  DateTime? _cachedAt;
  bool _isOfflineSnapshot = false;
  String? _error;
  bool _loading = true;
  String _selectedSection = 'ALL';
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _loadPassport();
  }

  Future<void> _loadPassport() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final result = await widget.apiClient.resolveGs1Path(widget.gs1Path);
      await widget.offlineCache.savePassport(result);
      if (mounted) {
        setState(() {
          _passport = result;
          _isOfflineSnapshot = false;
          _cachedAt = DateTime.now().toUtc();
        });
      }
    } catch (err) {
      final cached = await widget.offlineCache.loadPassport(
        widget.gs1Path,
        allowedTier: widget.currentAccessTier(),
      );
      if (!mounted) return;
      if (cached != null) {
        setState(() {
          _passport = cached.passport;
          _cachedAt = cached.cachedAt;
          _isOfflineSnapshot = true;
          _error = null;
        });
      } else {
        setState(() => _error = err.toString());
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _handleSignInAndReload() async {
    await widget.onRequestLogin();
    if (mounted) {
      await _loadPassport();
    }
  }

  void _openQrSheet(ResolvedPassport passport) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => PassportQrSheet(
        passport: passport,
        apiBaseUrl: widget.apiClient.baseUrl,
        nfcService: widget.nfcService,
      ),
    );
  }

  void _openBmsPushSheet(ResolvedPassport passport) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => BmsTelemetrySheet(
        apiClient: widget.apiClient,
        passportId: passport.passportId,
        modelName: passport.modelName,
        gs1Path: passport.gs1DigitalLink,
        initialStatus: passport.batteryStatus,
        onIngested: (_) => _loadPassport(),
      ),
    );
  }

  void _openGapReportSheet(ResolvedPassport passport) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => GapReportSheet(
        apiClient: widget.apiClient,
        passportId: passport.passportId,
        modelName: passport.modelName,
      ),
    );
  }

  void _openRepairChat(ResolvedPassport passport) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _RepairChatSheet(
        apiClient: widget.apiClient,
        gs1Path: passport.gs1DigitalLink,
        modelName: passport.modelName,
      ),
    );
  }

  Color _tierBg(AccessTier tier) => switch (tier) {
        AccessTier.publicTier => AvizaaColors.cobaltSoft,
        AccessTier.legitimateInterest => AvizaaColors.emeraldSoft,
        AccessTier.authorities => AvizaaColors.goldSoft,
      };

  Color _tierFg(AccessTier tier) => switch (tier) {
        AccessTier.publicTier => AvizaaColors.cobalt,
        AccessTier.legitimateInterest => AvizaaColors.emerald,
        AccessTier.authorities => AvizaaColors.gold,
      };

  String _formatTime(DateTime dt) {
    final local = dt.toLocal();
    final hh = local.hour.toString().padLeft(2, '0');
    final mm = local.minute.toString().padLeft(2, '0');
    return '$hh:$mm';
  }

  @override
  Widget build(BuildContext context) {
    final passport = _passport;
    final sections = <String>{'ALL', ...(passport?.dataPoints.map((e) => e.section) ?? const [])};
    final q = _searchQuery.trim().toLowerCase();
    final visiblePoints = passport == null
        ? const <PassportDataPoint>[]
        : passport.dataPoints.where((dp) {
            if (_selectedSection != 'ALL' && dp.section != _selectedSection) return false;
            if (q.isEmpty) return true;
            return dp.label.toLowerCase().contains(q) ||
                dp.fieldKey.toLowerCase().contains(q) ||
                dp.displayValue.toLowerCase().contains(q) ||
                '#${dp.dataPointNumber}'.contains(q);
          }).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(passport?.modelName ?? 'EU Battery Passport'),
        actions: [
          if (passport != null)
            IconButton(
              tooltip: 'QR Code & Share',
              onPressed: () => _openQrSheet(passport),
              icon: const Icon(Icons.qr_code_2_rounded),
            ),
          IconButton(
            tooltip: 'Refresh',
            onPressed: _loadPassport,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      floatingActionButton: passport == null
          ? null
          : FloatingActionButton.extended(
              backgroundColor: AvizaaColors.petrolDark,
              foregroundColor: Colors.white,
              onPressed: () => _openRepairChat(passport),
              icon: const Icon(Icons.smart_toy_rounded, color: AvizaaColors.emeraldBright),
              label: const Text('Repair / Disposal AI'),
            ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.error_outline, color: AvizaaColors.danger, size: 44),
                      const SizedBox(height: 10),
                      Text(_error!, textAlign: TextAlign.center),
                      const SizedBox(height: 14),
                      ElevatedButton(onPressed: _loadPassport, child: const Text('Retry')),
                    ],
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _loadPassport,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 92),
                    children: [
                      if (_isOfflineSnapshot)
                        Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: AvizaaColors.goldSoft,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AvizaaColors.gold.withValues(alpha: 0.35)),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.cloud_off_rounded, color: AvizaaColors.gold, size: 20),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'Offline Snapshot${_cachedAt != null ? ' • Saved at ${_formatTime(_cachedAt!)}' : ''}',
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w600,
                                    color: AvizaaColors.textPrimary,
                                  ),
                                ),
                              ),
                              TextButton(
                                onPressed: _loadPassport,
                                child: const Text('Sync'),
                              ),
                            ],
                          ),
                        ),
                      // Hero summary card
                      Container(
                        padding: const EdgeInsets.all(18),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [AvizaaColors.petrolDark, AvizaaColors.petrolMid],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: [
                                _HeroPill(label: passport!.batteryCategory.replaceAll('_', ' ')),
                                _HeroPill(label: '${passport.capacityKwh} kWh'),
                                _HeroPill(label: passport.hasBms ? 'BMS Active' : 'No BMS'),
                                _HeroPill(
                                  label: 'Tier: ${passport.accessTierGranted.label}',
                                  highlight: true,
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Text(
                              passport.modelName,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 20,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              passport.gs1DigitalLink,
                              style: const TextStyle(
                                color: Colors.white70,
                                fontFamily: 'monospace',
                                fontSize: 12,
                              ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                OutlinedButton.icon(
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: Colors.white,
                                    side: const BorderSide(color: Colors.white38),
                                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                  ),
                                  onPressed: () => _openQrSheet(passport),
                                  icon: const Icon(Icons.qr_code_2_rounded, size: 17),
                                  label: const Text('QR & Share'),
                                ),
                                if (widget.currentUser?.call()?.canPushBms == true)
                                  OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: AvizaaColors.emeraldBright,
                                      side: const BorderSide(color: AvizaaColors.emeraldBright),
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                    ),
                                    onPressed: () => _openBmsPushSheet(passport),
                                    icon: const Icon(Icons.monitor_heart_rounded, size: 17),
                                    label: const Text('Push BMS'),
                                  ),
                                if (widget.currentUser?.call()?.canViewGapReport == true)
                                  OutlinedButton.icon(
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      side: const BorderSide(color: Colors.white38),
                                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                                    ),
                                    onPressed: () => _openGapReportSheet(passport),
                                    icon: const Icon(Icons.picture_as_pdf_rounded, size: 17),
                                    label: const Text('Gap Report'),
                                  ),
                                const Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      Icons.offline_pin_rounded,
                                      size: 16,
                                      color: AvizaaColors.emeraldBright,
                                    ),
                                    SizedBox(width: 4),
                                    Text(
                                      'Saved Offline',
                                      style: TextStyle(color: Colors.white70, fontSize: 12),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      // Visual BMS State-of-Health radial gauge & telemetry KPI card
                      BmsHealthCard(
                        passport: passport,
                        onRequestSignIn: _handleSignInAndReload,
                      ),
                      if (passport.restrictedNotice != null &&
                          passport.accessTierGranted == AccessTier.publicTier) ...[
                        const SizedBox(height: 12),
                        Card(
                          color: AvizaaColors.goldSoft,
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Row(
                              children: [
                                const Icon(Icons.lock_outline, color: AvizaaColors.gold),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    passport.restrictedNotice!,
                                    style: const TextStyle(fontSize: 12.5, color: AvizaaColors.textPrimary),
                                  ),
                                ),
                                TextButton(
                                  onPressed: _handleSignInAndReload,
                                  child: const Text('Sign In'),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      TextField(
                        onChanged: (v) => setState(() => _searchQuery = v),
                        decoration: const InputDecoration(
                          hintText: 'Filter 72-point fields (e.g. cobalt, SoH, safety)…',
                          prefixIcon: Icon(Icons.search_rounded, size: 20),
                        ),
                      ),
                      const SizedBox(height: 10),
                      SizedBox(
                        height: 38,
                        child: ListView(
                          scrollDirection: Axis.horizontal,
                          children: sections.map((sec) {
                            final active = sec == _selectedSection;
                            return Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ChoiceChip(
                                label: Text(sec == 'ALL' ? 'All (${passport.dataPoints.length})' : sec),
                                selected: active,
                                onSelected: (_) => setState(() => _selectedSection = sec),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      ...visiblePoints.map(
                        (dp) => Card(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Text(
                                      '#${dp.dataPointNumber.toString().padLeft(2, '0')}',
                                      style: const TextStyle(
                                        fontFamily: 'monospace',
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12,
                                        color: AvizaaColors.textMuted,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        dp.label,
                                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: _tierBg(dp.accessTier),
                                        borderRadius: BorderRadius.circular(999),
                                      ),
                                      child: Text(
                                        dp.accessTier.label,
                                        style: TextStyle(
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w700,
                                          color: _tierFg(dp.accessTier),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  dp.displayValue,
                                  style: const TextStyle(
                                    fontSize: 14.5,
                                    color: AvizaaColors.textPrimary,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                                if (dp.documentUrl != null && dp.documentUrl!.isNotEmpty) ...[
                                  const SizedBox(height: 4),
                                  Text(
                                    'Doc: ${dp.documentUrl}',
                                    style: const TextStyle(fontSize: 11.5, color: AvizaaColors.cobalt),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
    );
  }
}

class _HeroPill extends StatelessWidget {
  const _HeroPill({required this.label, this.highlight = false});

  final String label;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: highlight
            ? AvizaaColors.emeraldBright.withValues(alpha: 0.22)
            : Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: highlight ? AvizaaColors.emeraldBright : Colors.white,
          fontSize: 11.5,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class _RepairChatSheet extends StatefulWidget {
  const _RepairChatSheet({
    required this.apiClient,
    required this.gs1Path,
    required this.modelName,
  });

  final DppApiClient apiClient;
  final String gs1Path;
  final String modelName;

  @override
  State<_RepairChatSheet> createState() => _RepairChatSheetState();
}

class _RepairChatSheetState extends State<_RepairChatSheet> {
  final _msgCtrl = TextEditingController();
  final List<({bool user, String text})> _messages = [
    (
      user: false,
      text: 'Ask about safe dismantling, recycling, extinguishing agents, or BMS health for this battery.',
    ),
  ];
  bool _sending = false;

  @override
  void dispose() {
    _msgCtrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _msgCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    _msgCtrl.clear();
    setState(() {
      _messages.add((user: true, text: text));
      _sending = true;
    });
    try {
      final res = await widget.apiClient.sendRepairChat(
        gs1Path: widget.gs1Path,
        message: text,
      );
      if (mounted) {
        setState(() => _messages.add((user: false, text: res.reply)));
      }
    } catch (err) {
      if (mounted) {
        setState(() => _messages.add((user: false, text: 'Error: $err')));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return SizedBox(
      height: MediaQuery.of(context).size.height * 0.72,
      child: Padding(
        padding: EdgeInsets.only(bottom: bottomInset),
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              decoration: const BoxDecoration(
                color: AvizaaColors.petrolDark,
                borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.smart_toy_rounded, color: AvizaaColors.emeraldBright),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Repair & Disposal AI',
                          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                        ),
                        Text(
                          widget.modelName,
                          style: const TextStyle(color: Colors.white70, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, color: Colors.white),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView.builder(
                padding: const EdgeInsets.all(14),
                itemCount: _messages.length,
                itemBuilder: (_, idx) {
                  final m = _messages[idx];
                  return Align(
                    alignment: m.user ? Alignment.centerRight : Alignment.centerLeft,
                    child: Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      constraints: const BoxConstraints(maxWidth: 300),
                      decoration: BoxDecoration(
                        color: m.user ? AvizaaColors.petrolDark : AvizaaColors.surfaceAlt,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        m.text,
                        style: TextStyle(
                          color: m.user ? Colors.white : AvizaaColors.textPrimary,
                          fontSize: 13.5,
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _msgCtrl,
                      decoration: const InputDecoration(
                        hintText: 'How do I safely disconnect & recycle?',
                      ),
                      onSubmitted: (_) => _send(),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _sending ? null : _send,
                    child: const Icon(Icons.send_rounded, size: 18),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
