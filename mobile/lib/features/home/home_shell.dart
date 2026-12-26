import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/storage/offline_passport_cache.dart';
import '../../core/storage/session_storage.dart';
import '../../core/theme/avizaa_theme.dart';
import '../../scanners/qr_scanner_screen.dart';
import '../../scanners/scanner_contracts.dart';
import '../auth/login_sheet.dart';
import '../nfc/nfc_scanner_tab.dart';
import '../passport/passport_screen.dart';
import '../technician/factory_ops_tab.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.apiClient,
    required this.storage,
    required this.offlineCache,
    required this.nfcService,
  });

  final DppApiClient apiClient;
  final SessionStorage storage;
  final OfflinePassportCache offlineCache;
  final NfcScannerService nfcService;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tabIndex = 0;
  AuthSession? _session;
  List<PassportSummary> _passports = const [];
  Set<String> _cachedPaths = const {};
  bool _directoryOffline = false;
  bool _loadingDirectory = true;
  String? _directoryError;
  late final TextEditingController _serverUrlCtrl;

  AccessTier get _activeTier => _session?.user.accessTier ?? AccessTier.publicTier;

  @override
  void initState() {
    super.initState();
    _serverUrlCtrl = TextEditingController(text: widget.apiClient.baseUrl);
    _bootstrap();
  }

  @override
  void dispose() {
    _serverUrlCtrl.dispose();
    super.dispose();
  }

  Future<void> _bootstrap() async {
    final savedUrl = await widget.storage.loadBaseUrl();
    if (savedUrl != null && savedUrl.isNotEmpty) {
      widget.apiClient.updateBaseUrl(savedUrl);
      _serverUrlCtrl.text = savedUrl;
    }
    final savedSession = await widget.storage.loadSession();
    if (mounted) setState(() => _session = savedSession);
    await _refreshCachedIndicators();
    await _loadDirectory();
  }

  Future<void> _refreshCachedIndicators() async {
    final paths = await widget.offlineCache.cachedGs1Paths(allowedTier: _activeTier);
    if (mounted) setState(() => _cachedPaths = paths);
  }

  Future<void> _loadDirectory() async {
    setState(() {
      _loadingDirectory = true;
      _directoryError = null;
    });
    try {
      final list = await widget.apiClient.listPublicPassports();
      await widget.offlineCache.saveDirectory(list);
      if (mounted) {
        setState(() {
          _passports = list;
          _directoryOffline = false;
        });
      }
    } catch (err) {
      final cachedDir = await widget.offlineCache.loadDirectory();
      if (!mounted) return;
      if (cachedDir != null && cachedDir.passports.isNotEmpty) {
        setState(() {
          _passports = cachedDir.passports;
          _directoryOffline = true;
          _directoryError = null;
        });
      } else {
        setState(() => _directoryError = err.toString());
      }
    } finally {
      if (mounted) setState(() => _loadingDirectory = false);
      await _refreshCachedIndicators();
    }
  }

  Future<void> _openPassport(String gs1Path) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PassportScreen(
          apiClient: widget.apiClient,
          offlineCache: widget.offlineCache,
          nfcService: widget.nfcService,
          gs1Path: gs1Path,
          currentAccessTier: () => _activeTier,
          currentUser: () => _session?.user,
          onRequestLogin: _openLoginSheet,
        ),
      ),
    );
    await _refreshCachedIndicators();
  }

  Future<void> _openLoginSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AvizaaColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => LoginSheet(
        apiClient: widget.apiClient,
        onAuthenticated: (session) async {
          await widget.storage.saveSession(session);
          if (mounted) setState(() => _session = session);
          await _refreshCachedIndicators();
        },
      ),
    );
  }

  Future<void> _signOut() async {
    await widget.storage.clearSession();
    // Strictly purge cached Tier 2 & Tier 3 passports on sign-out per Art. 77(2)
    await widget.offlineCache.clearRestrictedEntries();
    if (mounted) setState(() => _session = null);
    await _refreshCachedIndicators();
  }

  Future<void> _saveServerUrl() async {
    final url = _serverUrlCtrl.text.trim();
    if (url.isEmpty) return;
    widget.apiClient.updateBaseUrl(url);
    await widget.storage.saveBaseUrl(url);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('API endpoint updated to $url')),
    );
    await _loadDirectory();
  }

  Future<void> _clearOfflineCache() async {
    await widget.offlineCache.clearAll();
    await _refreshCachedIndicators();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Offline passport cache cleared')),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            Icon(Icons.bolt_rounded, color: AvizaaColors.emeraldBright, size: 22),
            SizedBox(width: 8),
            Text('Avizaa DPP'),
          ],
        ),
        actions: [
          if (_session == null)
            TextButton.icon(
              onPressed: _openLoginSheet,
              icon: const Icon(Icons.login_rounded, color: AvizaaColors.emeraldBright, size: 18),
              label: const Text('Sign In', style: TextStyle(color: Colors.white)),
            )
          else
            TextButton.icon(
              onPressed: _signOut,
              icon: const Icon(Icons.verified_user_rounded, color: AvizaaColors.emeraldBright, size: 18),
              label: Text(
                _session!.user.accessTier.label,
                style: const TextStyle(color: Colors.white, fontSize: 12),
              ),
            ),
        ],
      ),
      body: IndexedStack(
        index: _tabIndex,
        children: [
          _buildDirectoryTab(),
          // Only mount live camera when QR tab is selected to conserve battery/camera hardware
          _tabIndex == 1
              ? QrScannerView(
                  onValidScan: (scan) => _openPassport(scan.identifiers.canonicalPath),
                )
              : const SizedBox.shrink(),
          NfcScannerTab(
            nfcService: widget.nfcService,
            apiBaseUrl: widget.apiClient.baseUrl,
            onResolvedScan: (scan) => _openPassport(scan.identifiers.canonicalPath),
          ),
          FactoryOpsTab(
            apiClient: widget.apiClient,
            nfcService: widget.nfcService,
            session: _session,
            fallbackPublicPassports: _passports,
            onRequestLogin: _openLoginSheet,
            onOpenPassport: _openPassport,
          ),
          _buildSettingsTab(),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.battery_charging_full_rounded),
            label: 'Passports',
          ),
          NavigationDestination(
            icon: Icon(Icons.qr_code_scanner_rounded),
            label: 'QR Scan',
          ),
          NavigationDestination(
            icon: Icon(Icons.nfc_rounded),
            label: 'NFC Tag',
          ),
          NavigationDestination(
            icon: Icon(Icons.precision_manufacturing_rounded),
            label: 'Ops',
          ),
          NavigationDestination(
            icon: Icon(Icons.tune_rounded),
            label: 'Server',
          ),
        ],
      ),
    );
  }

  Widget _buildDirectoryTab() {
    if (_loadingDirectory) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_directoryError != null) {
      return Padding(
        padding: const EdgeInsets.all(24),
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off_rounded, size: 46, color: AvizaaColors.textMuted),
              const SizedBox(height: 10),
              const Text(
                'Could not reach Avizaa DPP API',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              Text(
                _directoryError!,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 12.5, color: AvizaaColors.textSecondary),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                children: [
                  ElevatedButton(onPressed: _loadDirectory, child: const Text('Retry')),
                  OutlinedButton(
                    onPressed: () => setState(() => _tabIndex = 4),
                    child: const Text('Configure Server URL'),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadDirectory,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_directoryOffline)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: AvizaaColors.goldSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  const Icon(Icons.cloud_off_rounded, color: AvizaaColors.gold, size: 20),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      'Offline Mode — Showing cached battery directory',
                      style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                  ),
                  TextButton(onPressed: _loadDirectory, child: const Text('Retry')),
                ],
              ),
            ),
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
                const Text(
                  'EU Battery Passport Mobile',
                  style: TextStyle(
                    color: Colors.white,
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Regulation (EU) 2023/1542 • Scan GS1 QR labels or tap NTAG NFC tags.',
                  style: TextStyle(color: Colors.white70, fontSize: 12.5),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => setState(() => _tabIndex = 1),
                        icon: const Icon(Icons.qr_code_scanner_rounded, size: 18),
                        label: const Text('Scan QR'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.white,
                          side: const BorderSide(color: Colors.white38),
                          padding: const EdgeInsets.symmetric(vertical: 13),
                        ),
                        onPressed: () => setState(() => _tabIndex = 2),
                        icon: const Icon(Icons.nfc_rounded, size: 18),
                        label: const Text('Tap NFC'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Published Passports (${_passports.length})',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                ),
              ),
              if (_cachedPaths.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                  decoration: BoxDecoration(
                    color: AvizaaColors.emeraldSoft,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '${_cachedPaths.length} Cached Offline',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AvizaaColors.emerald,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          ..._passports.map((p) {
            final isCached = _cachedPaths.contains(p.gs1Path);
            return Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                title: Row(
                  children: [
                    Expanded(
                      child: Text(p.modelName, style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                    if (isCached)
                      const Tooltip(
                        message: 'Available Offline',
                        child: Icon(
                          Icons.offline_pin_rounded,
                          size: 18,
                          color: AvizaaColors.emerald,
                        ),
                      ),
                  ],
                ),
                subtitle: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SizedBox(height: 4),
                    Text(
                      '${p.batteryCategory.replaceAll('_', ' ')} • ${p.capacityKwh} kWh • ${p.hasBms ? 'BMS Active' : 'No BMS'}',
                      style: const TextStyle(fontSize: 12.5),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      p.gs1Path,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 11,
                        color: AvizaaColors.textMuted,
                      ),
                    ),
                  ],
                ),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _openPassport(p.gs1Path),
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildSettingsTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Avizaa DPP Backend Endpoint',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Point to your IONOS production URL (e.g. https://dpp.avizaa.com) or your Mac Mini LAN IP (e.g. http://192.168.1.50:3000) when testing on a real phone.',
                  style: TextStyle(fontSize: 12.5, color: AvizaaColors.textSecondary),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _serverUrlCtrl,
                  keyboardType: TextInputType.url,
                  decoration: const InputDecoration(labelText: 'API Base URL'),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    ActionChip(
                      avatar: const Icon(Icons.public_rounded, size: 16, color: AvizaaColors.emerald),
                      label: const Text('Live IONOS (dpp.avizaa.com)'),
                      onPressed: () {
                        _serverUrlCtrl.text = 'https://dpp.avizaa.com';
                        _saveServerUrl();
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: _saveServerUrl,
                  child: const Text('Save & Reconnect'),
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
                Row(
                  children: [
                    const Icon(Icons.offline_pin_rounded, color: AvizaaColors.emerald),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Offline Passport Cache (${_cachedPaths.length} saved)',
                        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'Viewed passports are cached locally for field & recycling-yard access with zero signal. Tier 2/3 snapshots are automatically purged on Sign Out.',
                  style: TextStyle(fontSize: 12.5, color: AvizaaColors.textSecondary),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _clearOfflineCache,
                  icon: const Icon(Icons.delete_outline_rounded, size: 18),
                  label: const Text('Clear Offline Cache'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        const Card(
          child: ListTile(
            leading: Icon(Icons.shield_outlined, color: AvizaaColors.emerald),
            title: Text('Compliance Standard'),
            subtitle: Text(
              'Regulation (EU) 2023/1542 • Guidance v5 (Dec 2026) • 3-Tier RBAC enforced server-side & offline',
            ),
          ),
        ),
      ],
    );
  }
}
