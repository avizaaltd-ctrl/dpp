import 'package:material_ui/material_ui.dart';
import 'core/api/dpp_api_client.dart';
import 'core/storage/session_storage.dart';
import 'core/theme/avizaa_theme.dart';
import 'features/home/home_shell.dart';
import 'scanners/nfc_scanner_service.dart';
import 'scanners/scanner_contracts.dart';

/// Default backend URL; override at build time via:
/// `flutter run --dart-define=AVIZAA_API_URL=https://dpp.avizaa.com`
const String kDefaultApiBaseUrl = String.fromEnvironment(
  'AVIZAA_API_URL',
  defaultValue: 'http://localhost:3001',
);

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final storage = SecureSessionStorage();
  final apiClient = DppApiClient(
    baseUrl: kDefaultApiBaseUrl,
    getToken: () async => (await storage.loadSession())?.token,
  );
  final nfcService = NativeNfcScannerService();

  runApp(
    AvizaaDppApp(
      apiClient: apiClient,
      storage: storage,
      nfcService: nfcService,
    ),
  );
}

class AvizaaDppApp extends StatelessWidget {
  const AvizaaDppApp({
    super.key,
    required this.apiClient,
    required this.storage,
    required this.nfcService,
  });

  final DppApiClient apiClient;
  final SessionStorage storage;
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
        nfcService: nfcService,
      ),
    );
  }
}
