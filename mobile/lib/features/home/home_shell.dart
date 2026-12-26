import 'package:material_ui/material_ui.dart';
import '../../core/api/dpp_api_client.dart';
import '../../core/models/passport_models.dart';
import '../../core/storage/session_storage.dart';
import '../../core/theme/avizaa_theme.dart';
import '../../scanners/qr_scanner_screen.dart';
import '../../scanners/scanner_contracts.dart';
import '../auth/login_sheet.dart';
import '../nfc/nfc_scanner_tab.dart';
import '../passport/passport_screen.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.apiClient,
    required this.storage,
    required this.nfcService,
  });

  final DppApiClient apiClient;
  final SessionStorage storage;
  final NfcScannerService nfcService;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tabIndex = 0;
  AuthSession? _session;
  List<PassportSummary> _passports = const [];
  bool _loadingDirectory = true;
  String? _directoryError;
  late final TextEditingController _serverUrlCtrl;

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
    await _loadDirectory();
  }

  Future<void> _loadDirectory() async {
    setState(() {
      _loadingDirectory = true;
      _directoryError = null;
    });
    try {
      final list = await widget.apiClient.listPublicPassports();
      if (mounted) setState(() => _passports = list);
    } catch (err) {
      if (mounted) setState(() => _directoryError = err.toString());
    } finally {
      if (mounted) setState(() => _loadingDirectory = false);
    }
  }

  void _openPassport(String gs1Path) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PassportScreen(
          apiClient: widget.apiClient,
          gs1Path: gs1Path,
          onRequestLogin: _openLoginSheet,
        ),
      ),
    );
  }

  void _openLoginSheet() {
    showModalBottomSheet<void>(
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
        },
      ),
    );
  }

  Future<void> _signOut() async {
    await widget.storage.clearSession();
    if (mounted) setState(() => _session = null);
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
                    onPressed: () => setState(() => _tabIndex = 3),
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
          Text(
            'Published Passports (${_passports.length})',
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          ..._passports.map(
            (p) => Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                title: Text(p.modelName, style: const TextStyle(fontWeight: FontWeight.w700)),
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
            ),
          ),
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
          child: ListTile(
            leading: const Icon(Icons.shield_outlined, color: AvizaaColors.emerald),
            title: const Text('Compliance Standard'),
            subtitle: const Text(
              'Regulation (EU) 2023/1542 • Guidance v5 (Dec 2026) • 3-Tier RBAC enforced server-side',
            ),
          ),
        ),
      ],
    );
  }
}
