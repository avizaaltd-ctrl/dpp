import 'dart:convert';
import 'package:avizaa_dpp_mobile/core/api/dpp_api_client.dart';
import 'package:avizaa_dpp_mobile/core/gs1/gs1_parser.dart';
import 'package:avizaa_dpp_mobile/core/models/passport_models.dart';
import 'package:avizaa_dpp_mobile/core/theme/avizaa_theme.dart';
import 'package:avizaa_dpp_mobile/features/technician/factory_ops_tab.dart';
import 'package:avizaa_dpp_mobile/scanners/scanner_contracts.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

class _ProgrammableFakeNfcService implements NfcScannerService {
  String? lastWrittenUrl;
  String nextReadUri = 'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142';

  @override
  Future<NfcHardwareState> checkAvailability() async => NfcHardwareState.available;

  @override
  Future<void> writeGs1Tag({required String gs1Url, String promptMessage = ''}) async {
    lastWrittenUrl = gs1Url;
  }

  @override
  Future<BatteryScanResult> readGs1Tag({String promptMessage = ''}) async {
    final parsed = Gs1Parser.parse(nextReadUri)!;
    return BatteryScanResult(
      source: ScanSource.nfc,
      rawPayload: nextReadUri,
      identifiers: parsed,
      scannedAt: DateTime.now().toUtc(),
    );
  }

  @override
  Future<void> stopSession() async {}
}

void main() {
  testWidgets('FactoryOpsTab supports Batch NFC Write/Verify, BMS Push, and Gap Report viewer', (tester) async {
    var bmsPostCount = 0;

    final mockHttp = MockClient((request) async {
      if (request.url.path == '/api/v1/passports') {
        return http.Response(
          jsonEncode({
            'passports': [
              {
                'id': '11111111-1111-1111-1111-111111111111',
                'gtin': '04012345678901',
                'batchLot': 'BATCH2027A',
                'serialNumber': 'SN000142',
                'modelName': 'Avizaa EV-75 Pack',
                'batteryCategory': 'EV',
                'capacityKwh': 75.0,
                'hasBms': true,
                'batteryStatus': 'original',
              },
            ],
          }),
          200,
        );
      }
      if (request.url.path == '/api/v1/bms/telemetry' && request.method == 'POST') {
        bmsPostCount++;
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        expect(body['passportId'], '11111111-1111-1111-1111-111111111111');
        expect(body['socePct'], 93.4);
        return http.Response(
          jsonEncode({
            'passportId': '11111111-1111-1111-1111-111111111111',
            'gs1Path': '/01/04012345678901/10/BATCH2027A/21/SN000142',
            'updatedPoints': [61, 62, 63, 64, 65, 66, 67, 68, 70, 71],
            'recordedAt': '2026-12-26T00:00:00Z',
            'gapReport': {
              'regulatoryBaseline': 'EU 2023/1542',
              'deadline': '2027-02-18',
              'readinessScorePercent': 96,
              'compliantForFeb2027': true,
              'summary': {
                'requiredCount': 50,
                'populatedRequiredCount': 48,
                'missingMandatoryCount': 2,
                'missingBmsCount': 0,
                'dormantFeb2027Count': 8,
              },
              'missingMandatory': [],
              'missingBmsFields': [],
            },
          }),
          200,
        );
      }
      if (request.url.path == '/api/v1/passports/11111111-1111-1111-1111-111111111111/gap-report') {
        return http.Response(
          jsonEncode({
            'passportId': '11111111-1111-1111-1111-111111111111',
            'gapReport': {
              'regulatoryBaseline': 'EU 2023/1542',
              'deadline': '2027-02-18',
              'readinessScorePercent': 88,
              'compliantForFeb2027': false,
              'summary': {
                'requiredCount': 50,
                'populatedRequiredCount': 44,
                'missingMandatoryCount': 4,
                'missingBmsCount': 2,
                'dormantFeb2027Count': 8,
              },
              'missingMandatory': [],
              'missingBmsFields': [
                {
                  'pointNumber': 65,
                  'code': 'SELF_DISCHARGE_RATE',
                  'label': 'Self-Discharge Rate',
                  'accessTier': 'LEGITIMATE_INTEREST',
                  'reason': 'Mandatory BMS parameter',
                },
              ],
            },
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final fakeNfc = _ProgrammableFakeNfcService();
    final apiClient = DppApiClient(
      baseUrl: 'https://dpp.avizaa.com',
      httpClient: mockHttp,
      getToken: () async => 'jwt-admin-token',
    );
    const adminSession = AuthSession(
      token: 'jwt-admin-token',
      user: AuthUser(
        id: 'u-admin',
        tenantId: 't-avizaa',
        email: 'admin@avizaa.com',
        role: 'TENANT_ADMIN',
        accessTier: AccessTier.legitimateInterest,
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAvizaaTheme(),
        home: Scaffold(
          body: FactoryOpsTab(
            apiClient: apiClient,
            nfcService: fakeNfc,
            session: adminSession,
            fallbackPublicPassports: const [],
            onRequestLogin: () async {},
            onOpenPassport: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Avizaa EV-75 Pack'), findsOneWidget);
    expect(find.text('PENDING'), findsOneWidget);

    // 1. Write NFC sticker -> status becomes WRITTEN
    await tester.tap(find.text('Write NFC'));
    await tester.pumpAndSettle();
    expect(fakeNfc.lastWrittenUrl, 'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142');
    expect(find.text('WRITTEN'), findsOneWidget);

    // 2. Verify NFC sticker -> status becomes VERIFIED ✓
    await tester.tap(find.text('Verify NFC'));
    await tester.pumpAndSettle();
    expect(find.text('VERIFIED ✓'), findsOneWidget);
    expect(find.text('Batch NFC Verification: 1 / 1 Verified'), findsOneWidget);

    // 3. Push BMS telemetry from phone
    await tester.tap(find.text('Push BMS'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Fill Sample BMS'));
    await tester.pumpAndSettle();
    await tester.drag(find.byType(ListView).last, const Offset(0, -450));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Push Live BMS Update'));
    await tester.pumpAndSettle();
    expect(bmsPostCount, 1);
    expect(find.text('BMS Telemetry Synced (BMS_SYNC)'), findsOneWidget);
    Navigator.of(tester.element(find.text('Push Live BMS Telemetry'))).pop();
    await tester.pumpAndSettle();

    // 4. Open Compliance Gap Report & confirm PDF/CSV export actions
    await tester.tap(find.text('Gap Report'));
    await tester.pumpAndSettle();
    expect(find.text('88% Ready'), findsOneWidget);
    expect(find.text('Self-Discharge Rate'), findsOneWidget);
    expect(find.text('Export PDF'), findsOneWidget);
    expect(find.text('Export CSV'), findsOneWidget);
  });
}
