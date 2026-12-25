import 'dart:convert';
import 'package:avizaa_dpp_mobile/core/api/dpp_api_client.dart';
import 'package:avizaa_dpp_mobile/core/models/passport_models.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('DppApiClient', () {
    test('sends unauthenticated PUBLIC requests without Authorization header', () async {
      final mockHttp = MockClient((request) async {
        expect(request.headers.containsKey('Authorization'), isFalse);
        expect(request.url.path, '/01/04012345678901/10/BATCH2027A/21/SN000142');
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
                'dataPointNumber': 1,
                'fieldKey': 'battery_identifier',
                'label': 'Unique Battery Identifier',
                'section': 'Identifiers',
                'accessTier': 'PUBLIC',
                'isDormantFeb2027': false,
                'value': 'EU-DPP-001',
              },
            ],
          }),
          200,
        );
      });

      final client = DppApiClient(
        baseUrl: 'https://dpp.avizaa.com',
        httpClient: mockHttp,
      );

      final resolved = await client.resolveScannedPayload(
        '(01)04012345678901(10)BATCH2027A(21)SN000142',
      );
      expect(resolved.accessTierGranted, AccessTier.publicTier);
      expect(resolved.dataPoints.length, 1);
      expect(resolved.dataPoints.first.accessTier, AccessTier.publicTier);
    });

    test('attaches Bearer token for LEGITIMATE_INTEREST resolution', () async {
      final mockHttp = MockClient((request) async {
        expect(request.headers['Authorization'], 'Bearer jwt-repairer-99');
        return http.Response(
          jsonEncode({
            'passportId': 'p-1',
            'passportUid': 'uid-1',
            'gs1DigitalLink': '/01/04012345678901/10/BATCH2027A/21/SN000142',
            'batteryCategory': 'EV',
            'modelName': 'Avizaa EV-75',
            'capacityKwh': 75.0,
            'hasBms': true,
            'batteryStatus': 'original',
            'accessTierGranted': 'LEGITIMATE_INTEREST',
            'dataPoints': const [],
          }),
          200,
        );
      });

      final client = DppApiClient(
        baseUrl: 'https://dpp.avizaa.com/',
        httpClient: mockHttp,
        getToken: () async => 'jwt-repairer-99',
      );

      final resolved = await client.resolveGs1Path(
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
      );
      expect(resolved.accessTierGranted, AccessTier.legitimateInterest);
    });
  });
}
