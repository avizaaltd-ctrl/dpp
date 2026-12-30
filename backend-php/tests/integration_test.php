#!/usr/bin/env php
<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] $label\n";
    } else {
        $failed++;
        echo "  [FAIL] $label\n";
    }
}

echo "=== Avizaa DPP PHP 8 Backend Integration Test Suite ===\n";

$app = \AvizaaDpp\bootstrapApp(
    null,
    [
        'APP_ENV' => 'test',
        'APP_BASE_URL' => 'https://dpp.avizaa.com',
        'DB_DIALECT' => 'sqlite',
        'DATABASE_URL' => 'sqlite::memory:',
        'JWT_SECRET' => 'test-secret-key-for-ionos-php-suite-2027',
        'PLATFORM_ADMIN_EMAILS' => 'admin@nordicvolt.eu',
        'LLM_API_KEY' => '',
    ],
    true
);
$router = $app['router'];
$repo = $app['repo'];

// 1. Catalog count = 72
$catRes = $router->handle('GET', '/api/v1/catalog');
$catBody = json_decode($catRes['body'], true);
assertTrue($catRes['status'] === 200 && ($catBody['totalCount'] ?? 0) === 72, 'Catalog loads all 72 EU Battery Passport points');

// 2. Health endpoint
$healthRes = $router->handle('GET', '/api/v1/health');
$healthBody = json_decode($healthRes['body'], true);
assertTrue($healthRes['status'] === 200 && ($healthBody['db'] ?? '') === 'connected', 'Health endpoint reports DB connected');

// 3. Tenant A Registration & Auth
$regA = $router->handle('POST', '/api/v1/auth/register-tenant', [], [], [
    'tenantName' => 'NordicVolt GmbH',
    'tenantSlug' => 'nordicvolt',
    'eoriNumber' => 'DE123456789',
    'adminEmail' => 'admin@nordicvolt.eu',
    'password' => 'StrongPass!2027',
]);
$regABody = json_decode($regA['body'], true);
$tokenA = (string) ($regABody['token'] ?? '');
assertTrue($regA['status'] === 201 && $tokenA !== '', 'Registers Tenant A and issues HS256 JWT');

// 4. Tenant B Registration (for isolation check)
$regB = $router->handle('POST', '/api/v1/auth/register-tenant', [], [], [
    'tenantName' => 'OtherBattery SAS',
    'tenantSlug' => 'otherbattery',
    'adminEmail' => 'admin@otherbattery.fr',
    'password' => 'StrongPass!2027',
]);
$tokenB = (string) (json_decode($regB['body'], true)['token'] ?? '');
assertTrue($regB['status'] === 201 && $tokenB !== '', 'Registers Tenant B');

// Seed Tier 2 Repairer & Tier 3 Authority users
$repo->createUser([
    'tenantId' => null,
    'email' => 'repairer@test.eu',
    'password' => 'RepairPass!2027',
    'role' => 'LEGITIMATE_INTEREST',
    'accessTier' => 'LEGITIMATE_INTEREST',
    'organizationName' => 'Test Repairer',
]);
$repo->createUser([
    'tenantId' => null,
    'email' => 'authority@test.eu',
    'password' => 'AuthPass!2027',
    'role' => 'AUTHORITIES',
    'accessTier' => 'AUTHORITIES',
    'organizationName' => 'EU MSA',
]);
$loginRep = json_decode($router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'repairer@test.eu',
    'password' => 'RepairPass!2027',
])['body'], true);
$tokenRep = (string) ($loginRep['token'] ?? '');

$loginAuth = json_decode($router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'authority@test.eu',
    'password' => 'AuthPass!2027',
])['body'], true);
$tokenAuth = (string) ($loginAuth['token'] ?? '');
assertTrue($tokenRep !== '' && $tokenAuth !== '', 'Repairer (Tier 2) and Authority (Tier 3) login succeed');

// 5. Regulatory scope rejection (Portable, SLI, Industrial <= 2 kWh)
$rejPortable = $router->handle('POST', '/api/v1/passports', ['authorization' => "Bearer $tokenA"], [], [
    'gtin' => '04012345678901',
    'modelCode' => 'PORT-1',
    'modelName' => 'AA Portable',
    'batteryCategory' => 'PORTABLE',
    'capacityKwh' => 0.01,
    'batchLot' => 'B1',
    'serialNumber' => 'S1',
]);
$rejSmallInd = $router->handle('POST', '/api/v1/passports', ['authorization' => "Bearer $tokenA"], [], [
    'gtin' => '04012345678901',
    'modelCode' => 'IND-1',
    'modelName' => 'Small Industrial 1.5 kWh',
    'batteryCategory' => 'INDUSTRIAL_GT_2KWH',
    'capacityKwh' => 1.5,
    'batchLot' => 'B1',
    'serialNumber' => 'S2',
]);
assertTrue($rejPortable['status'] === 422 && $rejSmallInd['status'] === 422, 'Rejects out-of-scope Portable and Industrial <= 2 kWh batteries (HTTP 422)');

// 6. Create EV Passport with PUBLIC, LEGITIMATE_INTEREST, and AUTHORITIES fields
$createEv = $router->handle('POST', '/api/v1/passports', ['authorization' => "Bearer $tokenA"], [], [
    'gtin' => '04012345678901',
    'modelCode' => 'NV-EV-75',
    'modelName' => 'NordicVolt EV 75 kWh',
    'batteryCategory' => 'EV',
    'capacityKwh' => 75.0,
    'hasBms' => true,
    'batchLot' => 'BATCH2027A',
    'serialNumber' => 'SN000142',
    'isPublished' => true,
    'fields' => [
        ['pointNumber' => 12, 'value' => 'NMC 811'],
        ['pointNumber' => 14, 'value' => 'Water mist cooling'],
        ['pointNumber' => 48, 'value' => 'SECRET_DISMANTLE_MANUAL_TIER2'],
        ['pointNumber' => 50, 'value' => 'SECRET_NOTIFIED_BODY_REPORT_TIER3'],
    ],
]);
$createEvBody = json_decode($createEv['body'], true);
$passportId = (string) ($createEvBody['passport']['id'] ?? '');
assertTrue($createEv['status'] === 201 && $passportId !== '', 'Creates in-scope EV passport with multi-tier fields');

// 7. STRICT RBAC ZERO-LEAK CHECK on GS1 Digital Link
$pubRes = $router->handle('GET', '/01/04012345678901/10/BATCH2027A/21/SN000142', [], ['format' => 'json']);
$pubBody = json_decode($pubRes['body'], true);
$pubLeaked = array_filter($pubBody['fields'] ?? [], static fn (array $f): bool => $f['accessTier'] !== 'PUBLIC');
assertTrue(
    $pubRes['status'] === 200
    && ($pubBody['accessTierGranted'] ?? '') === 'PUBLIC'
    && count($pubLeaked) === 0
    && !str_contains($pubRes['body'], 'SECRET_DISMANTLE_MANUAL_TIER2')
    && !str_contains($pubRes['body'], 'SECRET_NOTIFIED_BODY_REPORT_TIER3'),
    'Unauthenticated GS1 request returns ONLY PUBLIC fields with ZERO Tier 2/3 leaks'
);

$repRes = $router->handle('GET', '/01/04012345678901/10/BATCH2027A/21/SN000142', ['authorization' => "Bearer $tokenRep"], ['format' => 'json']);
assertTrue(
    $repRes['status'] === 200
    && str_contains($repRes['body'], 'SECRET_DISMANTLE_MANUAL_TIER2')
    && !str_contains($repRes['body'], 'SECRET_NOTIFIED_BODY_REPORT_TIER3'),
    'Repairer (Tier 2) sees Tier 2 fields and NEVER sees Tier 3 Authorities fields'
);

$authRes = $router->handle('GET', '/01/04012345678901/10/BATCH2027A/21/SN000142', ['authorization' => "Bearer $tokenAuth"], ['format' => 'json']);
assertTrue(
    $authRes['status'] === 200
    && str_contains($authRes['body'], 'SECRET_DISMANTLE_MANUAL_TIER2')
    && str_contains($authRes['body'], 'SECRET_NOTIFIED_BODY_REPORT_TIER3'),
    'Authorities (Tier 3) sees all 3 access tiers'
);

// 8. Multi-tenant isolation check
$crossTenant = $router->handle('GET', "/api/v1/passports/$passportId", ['authorization' => "Bearer $tokenB"]);
assertTrue($crossTenant['status'] === 404, 'Tenant B cannot access Tenant A passport (strict tenant_id isolation)');

// 9. QR SVG generator check
$qrRes = $router->handle('GET', '/01/04012345678901/10/BATCH2027A/21/SN000142/qr', [], ['format' => 'svg']);
assertTrue(
    $qrRes['status'] === 200
    && str_contains($qrRes['headers']['Content-Type'] ?? '', 'image/svg+xml')
    && str_contains($qrRes['body'], '<svg')
    && str_contains($qrRes['body'], '<path'),
    'Pure-PHP QR generator produces valid SVG for GS1 Digital Link'
);

// 10. Live BMS Telemetry Ingestion
$bmsRes = $router->handle('POST', '/api/v1/bms/telemetry', ['authorization' => "Bearer $tokenA"], [], [
    'passportId' => $passportId,
    'socePct' => 94.5,
    'remainingCapacityAh' => 188.0,
    'remainingPowerW' => 145000,
    'remainingRoundTripEfficiencyPct' => 93.2,
    'selfDischargeRatePctPerMonth' => 1.1,
    'ohmicResistanceOhm' => 0.021,
    'chargeDischargeCycles' => 280,
]);
$bmsBody = json_decode($bmsRes['body'], true);
assertTrue(
    $bmsRes['status'] === 200
    && in_array(62, $bmsBody['updatedPoints'] ?? [], true)
    && in_array(68, $bmsBody['updatedPoints'] ?? [], true),
    'BMS Telemetry ingestion updates Points 61–68 with BMS_SYNC'
);

// Tenant B cannot push BMS telemetry to Tenant A
$bmsCross = $router->handle('POST', '/api/v1/bms/telemetry', ['authorization' => "Bearer $tokenB"], [], [
    'passportId' => $passportId,
    'socePct' => 10.0,
]);
assertTrue($bmsCross['status'] === 404, 'Tenant B cannot push BMS telemetry into Tenant A passport');

// 11. Compliance Gap Report + PDF & CSV export
$gapRes = $router->handle('GET', "/api/v1/passports/$passportId/gap-report", ['authorization' => "Bearer $tokenA"]);
$gapBody = json_decode($gapRes['body'], true);
assertTrue(
    $gapRes['status'] === 200
    && isset($gapBody['gapReport']['readinessScorePercent'])
    && ($gapBody['gapReport']['summary']['missingBmsCount'] ?? -1) === 0,
    'Gap Report confirms 0 missing BMS fields after BMS telemetry push'
);

$pdfRes = $router->handle('GET', "/api/v1/passports/$passportId/gap-report/export", ['authorization' => "Bearer $tokenA"], ['format' => 'pdf']);
assertTrue(
    $pdfRes['status'] === 200
    && str_starts_with($pdfRes['body'], '%PDF-1.4')
    && str_contains($pdfRes['body'], '%%EOF'),
    'Pure-PHP Gap Report PDF exporter generates valid %PDF-1.4 binary'
);

$csvRes = $router->handle('GET', "/api/v1/passports/$passportId/gap-report/export", ['authorization' => "Bearer $tokenA"], ['format' => 'csv']);
assertTrue(
    $csvRes['status'] === 200
    && str_contains($csvRes['headers']['Content-Type'] ?? '', 'text/csv')
    && str_contains($csvRes['body'], 'Avizaa DPP'),
    'Gap Report CSV exporter generates valid RFC-4180 CSV'
);

// 12. Missing LLM_API_KEY -> 503 LLM_NOT_CONFIGURED on PDF extract, graceful fallback on Chat
$extRes = $router->handle('POST', '/api/v1/extract/pdf', ['authorization' => "Bearer $tokenA"], [], [
    'batteryCategory' => 'EV',
    'capacityKwh' => 75,
    'datasheetText' => 'Sample EV battery 75 kWh NMC 811',
]);
$extBody = json_decode($extRes['body'], true);
assertTrue(
    $extRes['status'] === 503 && ($extBody['error'] ?? '') === 'LLM_NOT_CONFIGURED',
    'PDF extractor returns HTTP 503 LLM_NOT_CONFIGURED when LLM_API_KEY is missing'
);

$chatRes = $router->handle('POST', '/api/v1/passports/04012345678901/BATCH2027A/SN000142/chat', [], [], [
    'message' => 'What extinguishing agent should I use?',
]);
$chatBody = json_decode($chatRes['body'], true);
assertTrue(
    $chatRes['status'] === 200
    && ($chatBody['fallbackMode'] ?? false) === true
    && str_contains((string) ($chatBody['reply'] ?? ''), 'Water mist cooling')
    && !str_contains((string) ($chatBody['reply'] ?? ''), 'SECRET_DISMANTLE_MANUAL_TIER2'),
    'Repair & Disposal AI Chat responds gracefully in fallback mode without leaking Tier 2 fields'
);

// 13. Bulk Factory Batch Minting (Range + CSV + Duplicate skip) & Print-Ready QR ZIP
$crossBatch = $router->handle('POST', '/api/v1/passports/batch-mint', ['authorization' => "Bearer $tokenB"], [], [
    'templatePassportId' => $passportId,
    'batchLot' => 'HACKLOT',
    'serialPrefix' => 'X',
    'startNumber' => 1,
    'count' => 2,
]);
assertTrue($crossBatch['status'] === 404, 'Tenant B cannot batch-mint from Tenant A template passport');

$rangeRes = $router->handle('POST', '/api/v1/passports/batch-mint', ['authorization' => "Bearer $tokenA"], [], [
    'templatePassportId' => $passportId,
    'batchLot' => 'LOT2027Z',
    'serialPrefix' => 'FAC',
    'startNumber' => 10,
    'padWidth' => 4,
    'count' => 3,
]);
$rangeBody = json_decode($rangeRes['body'], true);
assertTrue(
    $rangeRes['status'] === 201
    && ($rangeBody['createdCount'] ?? 0) === 3
    && ($rangeBody['passports'][0]['serialNumber'] ?? '') === 'FAC0010'
    && ($rangeBody['passports'][2]['serialNumber'] ?? '') === 'FAC0012',
    'Batch mint sequential range creates 3 GS1 passports cloning template fields'
);

$csvBatchRes = $router->handle('POST', '/api/v1/passports/batch-mint', ['authorization' => "Bearer $tokenA"], [], [
    'templatePassportId' => $passportId,
    'serialsCsv' => "batchLot,serialNumber\nLOT2027Z,FAC0010\nLOT2027Z,CSV9001\n",
]);
$csvBatchBody = json_decode($csvBatchRes['body'], true);
assertTrue(
    $csvBatchRes['status'] === 201
    && ($csvBatchBody['createdCount'] ?? 0) === 1
    && ($csvBatchBody['skippedCount'] ?? 0) === 1
    && ($csvBatchBody['passports'][0]['serialNumber'] ?? '') === 'CSV9001',
    'Batch mint CSV skips existing duplicate and mints new serial cleanly'
);

$mintedIds = array_map(static fn (array $p): string => (string) $p['id'], $rangeBody['passports'] ?? []);
$mintedIds[] = (string) ($csvBatchBody['passports'][0]['id'] ?? '');
$zipRes = $router->handle('POST', '/api/v1/passports/batch-qr-zip', ['authorization' => "Bearer $tokenA"], [], [
    'passportIds' => $mintedIds,
]);
assertTrue(
    $zipRes['status'] === 200
    && str_contains($zipRes['headers']['Content-Type'] ?? '', 'application/zip')
    && str_starts_with($zipRes['body'], "PK\x03\x04")
    && str_contains($zipRes['body'], 'manifest.csv')
    && str_contains($zipRes['body'], 'FAC0010')
    && str_contains($zipRes['body'], '<svg'),
    'Pure-PHP QR ZIP exporter produces valid PKZIP archive with manifest.csv and SVG QR labels'
);

$crossZip = $router->handle('POST', '/api/v1/passports/batch-qr-zip', ['authorization' => "Bearer $tokenB"], [], [
    'passportIds' => $mintedIds,
]);
assertTrue($crossZip['status'] === 404, 'Tenant B cannot export QR ZIP for Tenant A passports');

// 14. Public Compliance Audit Lead Capture & TENANT_ADMIN Inbox RBAC
$leadRes = $router->handle('POST', '/api/v1/public/leads', [], [], [
    'fullName' => 'Elena Lindholm',
    'companyName' => 'Nordic E-Bike GmbH',
    'workEmail' => 'elena@nordicebike.de',
    'batteryCategory' => 'LMT',
    'annualVolume' => '1,000 - 10,000',
    'planInterest' => 'Pro (£499/mo)',
    'notes' => 'Need 48h onboarding for 4 e-bike battery packs.',
]);
$leadBody = json_decode($leadRes['body'], true);
assertTrue(
    $leadRes['status'] === 201 && ($leadBody['status'] ?? '') === 'RECEIVED' && !empty($leadBody['leadId']),
    'Public compliance audit lead capture accepts unauthenticated requests and persists lead'
);

$repairerLeads = $router->handle('GET', '/api/v1/leads', ['authorization' => "Bearer $tokenRep"]);
assertTrue($repairerLeads['status'] === 403, 'Non-admin (REPAIRER) is blocked with 403 from GET /api/v1/leads');

$tenantBLeads = $router->handle('GET', '/api/v1/leads', ['authorization' => "Bearer $tokenB"]);
assertTrue($tenantBLeads['status'] === 403, 'Regular customer TENANT_ADMIN (Tenant B) is blocked with 403 from GET /api/v1/leads');

$tenantBPlatform = $router->handle('GET', '/api/v1/platform/tenants', ['authorization' => "Bearer $tokenB"]);
assertTrue($tenantBPlatform['status'] === 403, 'Regular customer TENANT_ADMIN (Tenant B) is blocked with 403 from GET /api/v1/platform/tenants');

$adminLeads = $router->handle('GET', '/api/v1/leads', ['authorization' => "Bearer $tokenA"]);
$adminLeadsBody = json_decode($adminLeads['body'], true);
$leadId = (string) ($leadBody['leadId'] ?? '');
assertTrue(
    $adminLeads['status'] === 200
    && count($adminLeadsBody['leads'] ?? []) >= 1
    && ($adminLeadsBody['leads'][0]['workEmail'] ?? '') === 'elena@nordicebike.de',
    'PLATFORM_ADMIN retrieves captured compliance audit leads from GET /api/v1/leads'
);

$patchLead = $router->handle('PATCH', "/api/v1/leads/$leadId", ['authorization' => "Bearer $tokenA"], [], [
    'status' => 'CONTACTED',
]);
assertTrue(
    $patchLead['status'] === 200 && (json_decode($patchLead['body'], true)['status'] ?? '') === 'CONTACTED',
    'PLATFORM_ADMIN updates compliance lead status via PATCH /api/v1/leads/:id'
);

$platformTenants = $router->handle('GET', '/api/v1/platform/tenants', ['authorization' => "Bearer $tokenA"]);
$platformTenantsBody = json_decode($platformTenants['body'], true);
$tenantBId = '';
foreach ($platformTenantsBody['tenants'] ?? [] as $t) {
    if (($t['slug'] ?? '') === 'otherbattery') {
        $tenantBId = (string) $t['id'];
    }
}
assertTrue($platformTenants['status'] === 200 && $tenantBId !== '', 'PLATFORM_ADMIN lists all customer tenants');

$upgradeTenant = $router->handle('PATCH', "/api/v1/platform/tenants/$tenantBId", ['authorization' => "Bearer $tokenA"], [], [
    'planTier' => 'STARTER',
    'passportQuota' => 250,
]);
$upgradeTenantBody = json_decode($upgradeTenant['body'], true);
assertTrue(
    $upgradeTenant['status'] === 200
    && ($upgradeTenantBody['tenant']['planTier'] ?? '') === 'STARTER'
    && (int) ($upgradeTenantBody['tenant']['passportQuota'] ?? 0) === 250,
    'PLATFORM_ADMIN upgrades customer tenant planTier & passportQuota'
);

$delLead = $router->handle('DELETE', "/api/v1/leads/$leadId", ['authorization' => "Bearer $tokenA"]);
assertTrue($delLead['status'] === 200, 'PLATFORM_ADMIN deletes compliance lead via DELETE /api/v1/leads/:id');

// 15. White-Label Tenant Branding & Public GS1 Brand Attribution
$patchBrand = $router->handle('PATCH', '/api/v1/tenant/settings', ['authorization' => "Bearer $tokenA"], [], [
    'name' => 'NordicVolt Energy AG',
    'brandAccentHex' => '#00AA88',
    'brandLogoUrl' => 'https://dpp.avizaa.com/favicon.png',
    'supportEmail' => 'compliance@nordicvolt.eu',
    'websiteUrl' => 'https://nordicvolt.eu',
]);
assertTrue(
    $patchBrand['status'] === 200
    && (json_decode($patchBrand['body'], true)['tenant']['brandAccentHex'] ?? '') === '#00AA88',
    'Tenant updates white-label brand settings via PATCH /api/v1/tenant/settings'
);

$pubBrandCheck = $router->handle('GET', '/01/04012345678901/10/BATCH2027A/21/SN000142', [], ['format' => 'json']);
$pubBrandBody = json_decode($pubBrandCheck['body'], true);
assertTrue(
    $pubBrandCheck['status'] === 200
    && ($pubBrandBody['brand']['name'] ?? '') === 'NordicVolt Energy AG'
    && ($pubBrandBody['brand']['accentColor'] ?? '') === '#00AA88',
    'Public GS1 passport response includes customer white-label brand metadata'
);

// 16. Battery Models Summary
$modelsRes = $router->handle('GET', '/api/v1/tenant/models', ['authorization' => "Bearer $tokenA"]);
$modelsBody = json_decode($modelsRes['body'], true);
assertTrue(
    $modelsRes['status'] === 200 && count($modelsBody['models'] ?? []) >= 1,
    'GET /api/v1/tenant/models lists tenant battery models with serialized counts'
);

// 17. Permanent Tenant API Keys (X-API-Key) & Revocation
$createKey = $router->handle('POST', '/api/v1/tenant/api-keys', ['authorization' => "Bearer $tokenA"], [], [
    'label' => 'Factory MES Key',
]);
$createKeyBody = json_decode($createKey['body'], true);
$rawKey = (string) ($createKeyBody['apiKey']['plainTextKey'] ?? '');
$keyId = (string) ($createKeyBody['apiKey']['id'] ?? '');
assertTrue($createKey['status'] === 201 && str_starts_with($rawKey, 'avz_live_'), 'Creates permanent tenant API key (avz_live_...)');

$apiKeyAuthCall = $router->handle('GET', '/api/v1/passports', ['x-api-key' => $rawKey]);
assertTrue($apiKeyAuthCall['status'] === 200, 'Authenticates GET /api/v1/passports using X-API-Key header');

$revokeKey = $router->handle('DELETE', "/api/v1/tenant/api-keys/$keyId", ['authorization' => "Bearer $tokenA"]);
assertTrue($revokeKey['status'] === 200, 'Revokes tenant API key');

$revokedCall = $router->handle('GET', '/api/v1/passports', ['x-api-key' => $rawKey]);
assertTrue($revokedCall['status'] === 401, 'Revoked X-API-Key is rejected with 401');

// 18. EU Central Registry Export (CSV + JSON-LD)
$regCsv = $router->handle('GET', '/api/v1/passports/registry-export', ['authorization' => "Bearer $tokenA"], ['format' => 'csv']);
assertTrue(
    $regCsv['status'] === 200
    && str_contains($regCsv['headers']['Content-Type'] ?? '', 'text/csv')
    && str_contains($regCsv['body'], 'uniqueIdentifier,gs1DigitalLink,gtin,batchLot,serialNumber'),
    'Exports EU DPP Central Registry CSV payload'
);

$regJsonLd = $router->handle('GET', '/api/v1/passports/registry-export', ['authorization' => "Bearer $tokenA"], ['format' => 'jsonld']);
$regJsonLdBody = json_decode($regJsonLd['body'], true);
assertTrue(
    $regJsonLd['status'] === 200
    && str_contains($regJsonLd['headers']['Content-Type'] ?? '', 'application/ld+json')
    && (int) ($regJsonLdBody['totalPassports'] ?? 0) >= 1,
    'Exports EU DPP Central Registry JSON-LD payload'
);

// 19. Team Member Creation & Password Rotation
$addTeam = $router->handle('POST', '/api/v1/tenant/team', ['authorization' => "Bearer $tokenB"], [], [
    'email' => 'eng@otherbattery.fr',
    'password' => 'TempPass!2027',
    'role' => 'TENANT_EDITOR',
]);
assertTrue($addTeam['status'] === 201, 'TENANT_ADMIN adds TENANT_EDITOR teammate');

$engLogin = json_decode($router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'eng@otherbattery.fr',
    'password' => 'TempPass!2027',
])['body'], true);
$engToken = (string) ($engLogin['token'] ?? '');

$pwChange = $router->handle('POST', '/api/v1/auth/change-password', ['authorization' => "Bearer $engToken"], [], [
    'currentPassword' => 'TempPass!2027',
    'newPassword' => 'RotatedPass!2027',
]);
$relogin = $router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'eng@otherbattery.fr',
    'password' => 'RotatedPass!2027',
]);
assertTrue($pwChange['status'] === 200 && $relogin['status'] === 200, 'POST /api/v1/auth/change-password rotates password cleanly');

// 20. Passport Lifecycle PATCH (Draft toggle) & DELETE + Cross-Tenant Block
$tempP = $router->handle('POST', '/api/v1/passports', ['authorization' => "Bearer $tokenB"], [], [
    'gtin' => '04012345679922',
    'modelCode' => 'OB-DEL-1',
    'modelName' => 'OtherBattery Lifecycle Pack',
    'batteryCategory' => 'LMT',
    'capacityKwh' => 0.65,
    'hasBms' => false,
    'batchLot' => 'LC2027',
    'serialNumber' => 'SNLC001',
    'isPublished' => true,
    'fields' => [],
]);
$tempPId = (string) (json_decode($tempP['body'], true)['passport']['id'] ?? '');
$crossPatch = $router->handle('PATCH', "/api/v1/passports/$tempPId", ['authorization' => "Bearer $tokenA"], [], ['isPublished' => false]);
$ownerPatch = $router->handle('PATCH', "/api/v1/passports/$tempPId", ['authorization' => "Bearer $tokenB"], [], ['isPublished' => false]);
$hiddenPub = $router->handle('GET', '/01/04012345679922/10/LC2027/21/SNLC001', [], ['format' => 'json']);
$ownerDel = $router->handle('DELETE', "/api/v1/passports/$tempPId", ['authorization' => "Bearer $tokenB"]);
assertTrue(
    $crossPatch['status'] === 404
    && $ownerPatch['status'] === 200
    && $hiddenPub['status'] === 404
    && $ownerDel['status'] === 200,
    'Passport PATCH (unpublish) & DELETE enforce tenant isolation and hide unpublished passports'
);

// 21. Technician / Authority Accreditation Requests (Apply -> Pending -> Platform Admin 1-click Approve -> Login)
$applyReq = $router->handle('POST', '/api/v1/public/access-requests', [], [], [
    'applicantType' => 'INDIVIDUAL',
    'fullName' => 'Lukas Meyer',
    'organizationName' => 'Independent EV & LMT Repair',
    'email' => 'lukas.tech@example.de',
    'password' => 'TechPassword!2027',
    'requestedRole' => 'LEGITIMATE_INTEREST',
    'countryCode' => 'DE',
    'accreditationRef' => 'DE-HWK-99102',
    'notes' => 'HV Level 3 certified',
]);
$applyReqBody = json_decode($applyReq['body'], true);
$reqId = (string) ($applyReqBody['requestId'] ?? '');
$preLogin = $router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'lukas.tech@example.de',
    'password' => 'TechPassword!2027',
]);
$tenantBReqList = $router->handle('GET', '/api/v1/platform/access-requests', ['authorization' => "Bearer $tokenB"]);
assertTrue(
    $applyReq['status'] === 201
    && $reqId !== ''
    && $preLogin['status'] === 401
    && $tenantBReqList['status'] === 403,
    'Access request stores PENDING application, blocks unapproved login (401), and blocks regular TENANT_ADMIN (403)'
);

$approveReq = $router->handle('POST', "/api/v1/platform/access-requests/$reqId/review", ['authorization' => "Bearer $tokenA"], [], [
    'decision' => 'APPROVED',
]);
$approveReqBody = json_decode($approveReq['body'], true);
$postLogin = $router->handle('POST', '/api/v1/auth/login', [], [], [
    'email' => 'lukas.tech@example.de',
    'password' => 'TechPassword!2027',
]);
$postLoginBody = json_decode($postLogin['body'], true);
assertTrue(
    $approveReq['status'] === 200
    && ($approveReqBody['userCreated'] ?? false) === true
    && $postLogin['status'] === 200
    && ($postLoginBody['user']['accessTier'] ?? '') === 'LEGITIMATE_INTEREST',
    'PLATFORM_ADMIN approves access request in 1 click and applicant signs in immediately with Tier 2 access'
);

echo "\nSummary: $passed passed, $failed failed.\n";
exit($failed > 0 ? 1 : 0);
