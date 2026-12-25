import 'dart:convert';
import 'package:avizaa_dpp_mobile/core/api/dpp_api_client.dart';
import 'package:avizaa_dpp_mobile/core/storage/session_storage.dart';
import 'package:avizaa_dpp_mobile/main.dart';
import 'package:avizaa_dpp_mobile/scanners/scanner_contracts.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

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
  testWidgets('AvizaaDppApp renders branded shell, directory, and NFC tab', (tester) async {
    final mockHttp = MockClient((request) async {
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
      return http.Response('{}', 404);
    });

    final apiClient = DppApiClient(
      baseUrl: 'https://dpp.avizaa.com',
      httpClient: mockHttp,
    );

    await tester.pumpWidget(
      AvizaaDppApp(
        apiClient: apiClient,
        storage: InMemorySessionStorage(),
        nfcService: _FakeNfcService(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Avizaa DPP'), findsOneWidget);
    expect(find.text('NordicVolt E-Bike 720'), findsOneWidget);

    // Switch to NFC Tag tab
    await tester.tap(find.text('NFC Tag'));
    await tester.pumpAndSettle();

    expect(find.text('Tap Battery NFC Tag'), findsOneWidget);
    expect(find.text('Hardware NFC Ready'), findsOneWidget);
  });
}
