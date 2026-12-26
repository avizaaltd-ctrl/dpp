import 'package:avizaa_dpp_mobile/core/models/passport_models.dart';
import 'package:avizaa_dpp_mobile/core/storage/offline_passport_cache.dart';
import 'package:flutter_test/flutter_test.dart';

ResolvedPassport _makePassport({
  required AccessTier tier,
  required String value,
}) {
  return ResolvedPassport(
    passportId: 'p-1',
    passportUid: 'uid-1',
    gs1DigitalLink: '/01/04012345678901/10/BATCH2027A/21/SN000142',
    batteryCategory: 'EV',
    modelName: 'Avizaa EV-75',
    capacityKwh: 75.0,
    hasBms: true,
    batteryStatus: 'original',
    accessTierGranted: tier,
    restrictedNotice: null,
    dataPoints: [
      PassportDataPoint(
        dataPointNumber: 62,
        fieldKey: 'state_of_health',
        label: 'State of Health',
        section: 'Performance',
        accessTier: tier,
        isDormantFeb2027: false,
        value: value,
        unit: '%',
      ),
    ],
  );
}

void main() {
  group('OfflinePassportCache (Art. 77(2) RBAC isolation)', () {
    test('never leaks LEGITIMATE_INTEREST cached entry to PUBLIC tier requests', () async {
      final cache = InMemoryOfflinePassportCache();
      await cache.savePassport(
        _makePassport(tier: AccessTier.legitimateInterest, value: '94.5'),
      );

      // PUBLIC request must NOT see Tier 2 cached data
      final publicRead = await cache.loadPassport(
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
        allowedTier: AccessTier.publicTier,
      );
      expect(publicRead, isNull);

      // LEGITIMATE_INTEREST request receives it cleanly
      final liRead = await cache.loadPassport(
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
        allowedTier: AccessTier.legitimateInterest,
      );
      expect(liRead, isNotNull);
      expect(liRead!.passport.accessTierGranted, AccessTier.legitimateInterest);
    });

    test('clearRestrictedEntries purges Tier 2/3 snapshots while keeping PUBLIC cache', () async {
      final cache = InMemoryOfflinePassportCache();
      await cache.savePassport(_makePassport(tier: AccessTier.publicTier, value: 'public'));
      await cache.savePassport(_makePassport(tier: AccessTier.authorities, value: 'auth-secret'));

      await cache.clearRestrictedEntries();

      final authRead = await cache.loadPassport(
        '/01/04012345678901/10/BATCH2027A/21/SN000142',
        allowedTier: AccessTier.authorities,
      );
      expect(authRead, isNotNull);
      expect(authRead!.passport.accessTierGranted, AccessTier.publicTier);
    });
  });
}
