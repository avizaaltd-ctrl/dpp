import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'core/api/dpp_api_client.dart';
import 'core/storage/offline_passport_cache.dart';
import 'core/storage/session_storage.dart';
import 'core/theme/avizaa_theme.dart';
import 'features/home/home_shell.dart';
import 'scanners/nfc_scanner_service.dart';
import 'scanners/scanner_contracts.dart';

/// Optional build-time override:
/// `flutter run --dart-define=AVIZAA_API_URL=https://dpp.avizaa.com`
const String _envApiBaseUrl = String.fromEnvironment('AVIZAA_API_URL');

/// Production live backend used automatically for Play Store & App Store release builds.
const String kProductionApiBaseUrl = 'https://dpp.avizaa.com';

/// Picks the right default backend URL:
/// - Explicit `--dart-define=AVIZAA_API_URL=...` always wins
/// - Release builds (Play Store / App Store / TestFlight) always default to `https://dpp.avizaa.com`
/// - Debug builds default to local dev (`10.0.2.2:3000` on Android, `localhost:3000` on iOS/macOS)
String resolveDefaultApiBaseUrl() {
  if (_envApiBaseUrl.isNotEmpty) return _envApiBaseUrl;
  if (kReleaseMode) return kProductionApiBaseUrl;
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.0.2.2:3000';
  }
  return 'http://localhost:3000';
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SecureSessionStorage();
  final offlineCache = FileOfflinePassportCache();
  final apiClient = DppApiClient(
    baseUrl: resolveDefaultApiBaseUrl(),
    getToken: () async => (await storage.loadSession())?.token,
  );
  final nfcService = NativeNfcScannerService();

  runApp(
    AvizaaDppApp(
      apiClient: apiClient,
      storage: storage,
      offlineCache: offlineCache,
      nfcService: nfcService,
    ),
  );
}

class AvizaaDppApp extends StatelessWidget {
  AvizaaDppApp({
    super.key,
    required this.apiClient,
    required this.storage,
    required this.nfcService,
    OfflinePassportCache? offlineCache,
  }) : offlineCache = offlineCache ?? InMemoryOfflinePassportCache();

  final DppApiClient apiClient;
  final SessionStorage storage;
  final OfflinePassportCache offlineCache;
  final NfcScannerService nfcService;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Avizaa DPP',
      debugShowCheckedModeBanner: false,
      theme: buildAvizaaTheme(),
      home: HomeShell(
        apiClient: apiClient,
        storage: storage,
        offlineCache: offlineCache,
        nfcService: nfcService,
      ),
    );
  }
}
