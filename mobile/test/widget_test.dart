import 'dart:convert';
import 'package:avizaa_dpp_mobile/core/api/dpp_api_client.dart';
import 'package:avizaa_dpp_mobile/core/storage/offline_passport_cache.dart';
import 'package:avizaa_dpp_mobile/core/storage/session_storage.dart';
import 'package:avizaa_dpp_mobile/main.dart';
import 'package:avizaa_dpp_mobile/scanners/scanner_contracts.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

class _FakeNfcService implements NfcScannerService {
  @override
  Future<NfcHardwareState> checkAvailability() async => NfcHardwareState.available;

  @override
  Future<BatteryScanResult> readGs1Tag({String promptMessage = ''}) {
    throw UnimplementedError();
  }

  @override
  Future<void> writeGs1Tag({required String gs1Url, String promptMessage = ''}) async {}

  @override
  Future<void> stopSession() async {}
}

void main() {
  testWidgets('AvizaaDppApp renders directory, BMS SoH gauge, QR sheet, and offline fallback', (tester) async {
    var simulateOffline = false;

    final mockHttp = MockClient((request) async {
      if (simulateOffline) {
        throw http.ClientException('Network unreachable');
      }
      if (request.url.path == '/api/v1/public/passports') {
        return http.Response(
          jsonEncode({
            'passports': [
              {
                'id': 'p-1',
                'gtin': '04012345678901',
                'batchLot': 'BATCH2027A',
                'serialNumber': 'SN000142',
                'modelName': 'NordicVolt E-Bike 720',
                'batteryCategory': 'LMT',
                'capacityKwh': 0.72,
                'hasBms': true,
                'batteryStatus': 'original',
                'gs1Path': '/01/04012345678901/10/BATCH2027A/21/SN000142',
              },
            ],
          }),
          200,
        );
      }
      if (request.url.path == '/01/04012345678901/10/BATCH2027A/21/SN000142') {
        return http.Response(
          jsonEncode({
            'passportId': 'p-1',
            'passportUid': 'uid-1',
            'gs1DigitalLink': '/01/04012345678901/10/BATCH2027A/21/SN000142',
            'batteryCategory': 'LMT',
            'modelName': 'NordicVolt E-Bike 720',
            'capacityKwh': 0.72,
            'hasBms': true,
            'batteryStatus': 'original',
            'accessTierGranted': 'PUBLIC',
            'dataPoints': [
              {
                'dataPointNumber': 62,
                'fieldKey': 'state_of_health',
                'label': 'State of Health',
                'section': 'Performance',
                'accessTier': 'PUBLIC',
                'isDormantFeb2027': false,
                'value': 94.5,
                'unit': '%',
              },
              {
                'dataPointNumber': 68,
                'fieldKey': 'full_cycles',
                'label': 'Full Charge Cycles',
                'section': 'Performance',
                'accessTier': 'PUBLIC',
                'isDormantFeb2027': false,
                'value': 310,
                'unit': 'cycles',
              },
            ],
          }),
          200,
        );
      }
      return http.Response('{}', 404);
    });

    final cache = InMemoryOfflinePassportCache();
    final apiClient = DppApiClient(
      baseUrl: 'https://dpp.avizaa.com',
      httpClient: mockHttp,
    );

    await tester.pumpWidget(
      AvizaaDppApp(
        apiClient: apiClient,
        storage: InMemorySessionStorage(),
        offlineCache: cache,
        nfcService: _FakeNfcService(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Avizaa DPP'), findsOneWidget);
    expect(find.text('NordicVolt E-Bike 720'), findsOneWidget);

    // Open passport and confirm visual BMS SoH radial gauge renders
    await tester.tap(find.text('NordicVolt E-Bike 720'));
    await tester.pumpAndSettle();

    expect(find.text('BMS State of Health & Telemetry'), findsOneWidget);
    expect(find.text('94.5%'), findsOneWidget);
    expect(find.text('Healthy'), findsOneWidget);

    // Open in-app QR & Share sheet
    await tester.tap(find.text('QR & Share'));
    await tester.pumpAndSettle();

    expect(find.text('GS1 Battery Passport QR Label'), findsOneWidget);
    expect(find.text('01 GTIN: 04012345678901'), findsOneWidget);

    // Close QR sheet, go offline, and refresh -> should render Offline Snapshot cleanly
    Navigator.of(tester.element(find.text('GS1 Battery Passport QR Label'))).pop();
    await tester.pumpAndSettle();

    simulateOffline = true;
    await tester.tap(find.byTooltip('Refresh'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Offline Snapshot'), findsOneWidget);
    expect(find.text('94.5%'), findsOneWidget);
  });
}
