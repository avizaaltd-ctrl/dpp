#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * CLI Initializer & Demo Seeder for IONOS Shared Hosting (MySQL 8 / MariaDB / SQLite).
 * Usage:
 *   php backend-php/bin/seed.php
 */

require_once dirname(__DIR__) . '/src/bootstrap.php';

$app = \AvizaaDpp\bootstrapApp(null, [], true);
$repo = $app['repo'];

echo "Database connected ({$app['db']->dialect}) and 72-point EU catalog verified.\n";

if ($repo->findUserByEmail('admin@avizaa.com') !== null) {
    echo "Demo accounts already seeded (admin@avizaa.com exists). Nothing to do.\n";
    exit(0);
}

$created = $repo->createTenantWithAdmin([
    'tenantName' => 'Avizaa Energy Systems GmbH',
    'tenantSlug' => 'avizaa-energy',
    'eoriNumber' => 'DE8472910482910',
    'adminEmail' => 'admin@avizaa.com',
    'password' => 'AvizaaAdmin!2027',
]);
$tenantId = (string) $created['tenant']['id'];
$adminId = (string) $created['user']['id'];

$repo->createUser([
    'tenantId' => null,
    'email' => 'repairer@eurofix.eu',
    'password' => 'RepairUser!2027',
    'role' => 'LEGITIMATE_INTEREST',
    'accessTier' => 'LEGITIMATE_INTEREST',
    'organizationName' => 'EuroFix Certified Battery Repair & Recycling',
]);

$repo->createUser([
    'tenantId' => null,
    'email' => 'inspector@msa.europa.eu',
    'password' => 'Authority!2027',
    'role' => 'AUTHORITIES',
    'accessTier' => 'AUTHORITIES',
    'organizationName' => 'EU Market Surveillance Authority (Demo)',
]);

$sha = static fn (string $seed): string => hash('sha256', $seed);

// Sample 1: LMT E-Bike Battery (0.72 kWh, BMS Active)
$repo->createPassportWithFields([
    'tenantId' => $tenantId,
    'actorUserId' => $adminId,
    'gtin' => '04012345678901',
    'modelCode' => 'AVZ-LMT-720',
    'modelName' => 'Avizaa VoltPack LMT 720Wh E-Bike Battery',
    'batteryCategory' => 'LMT',
    'capacityKwh' => 0.72,
    'isRechargeable' => true,
    'isStationaryBess' => false,
    'hasBms' => true,
    'batchLot' => 'BATCH2027A',
    'serialNumber' => 'SN000142',
    'batteryStatus' => 'original',
    'isPublished' => true,
    'fields' => [
        ['pointNumber' => 2, 'value' => 'Avizaa Energy Systems GmbH (EORI DE8472910482910)'],
        ['pointNumber' => 3, 'value' => 'Avizaa Energy Systems GmbH'],
        ['pointNumber' => 4, 'value' => 'Industriestrasse 42, 80939 Munich, Germany'],
        ['pointNumber' => 5, 'value' => ['website' => 'https://avizaa.com', 'email' => 'compliance@avizaa.com']],
        ['pointNumber' => 8, 'value' => ['locality' => 'Munich', 'region' => 'Bavaria', 'country' => 'DE']],
        ['pointNumber' => 9, 'value' => '2026-11'],
        ['pointNumber' => 10, 'value' => 4.15, 'unit' => 'kg'],
        ['pointNumber' => 11, 'value' => 20.0, 'unit' => 'Ah'],
        ['pointNumber' => 12, 'value' => 'Lithium-ion NMC 811 (LiNi0.8Mn0.1Co0.1O2)'],
        ['pointNumber' => 13, 'value' => ['Lithium hexafluorophosphate (LiPF6)', 'Ethylene carbonate', 'Dimethyl carbonate']],
        ['pointNumber' => 14, 'value' => 'Water mist (copious cooling), Class D dry powder, or F-500 encapsulator agent'],
        ['pointNumber' => 15, 'value' => ['Cobalt', 'Lithium', 'Natural Graphite', 'Nickel']],
        ['pointNumber' => 24, 'value' => 4.5, 'unit' => '%'],
        ['pointNumber' => 26, 'value' => 27.5, 'unit' => 'V'],
        ['pointNumber' => 27, 'value' => 36.0, 'unit' => 'V'],
        ['pointNumber' => 28, 'value' => 42.0, 'unit' => 'V'],
        ['pointNumber' => 29, 'value' => 720, 'unit' => 'W'],
        ['pointNumber' => 30, 'value' => ['maxDischargeW' => 900, 'maxChargeW' => 250, 'tempRangeC' => '0 to 45']],
        ['pointNumber' => 31, 'value' => 1200],
        ['pointNumber' => 32, 'value' => 'EN 50604-1:2016 + A1:2021 Cycle Life Protocol at 25C'],
        ['pointNumber' => 34, 'value' => ['minC' => -20, 'maxC' => 55, 'referenceTest' => 'IEC 62133-2']],
        ['pointNumber' => 35, 'value' => '36 months / 1,000 cycles'],
        ['pointNumber' => 36, 'value' => 94.2, 'unit' => '%'],
        ['pointNumber' => 37, 'value' => 91.5, 'unit' => '%'],
        ['pointNumber' => 38, 'value' => ['cellMilliOhm' => 14.5, 'packMilliOhm' => 48.0]],
        ['pointNumber' => 39, 'value' => 0.5],
        ['pointNumber' => 40, 'value' => 1.0],
        ['pointNumber' => 41, 'value' => 'Crossed-out wheeled bin symbol (Art 13(4)) & CE marking applied'],
        ['pointNumber' => 43, 'value' => 'EU Declaration of Conformity No. NV-DoC-2026-LMT720', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-eu-doc.pdf', 'integritySha256' => $sha('AVZ-LMT-720-DoC.pdf')],
        ['pointNumber' => 44, 'value' => ['endOfLifeGuidance' => 'Return to any certified EU e-bike dealer or municipal LMT collection point free of charge.', 'safetyPrecautions' => 'Tape terminals prior to transport. Do not puncture or expose above 60C.']],
        ['pointNumber' => 46, 'value' => ['cathode' => 'LiNi0.8Mn0.1Co0.1O2 (811)', 'anode' => 'Graphite + 3% SiOx', 'electrolyte' => '1.1M LiPF6 in EC/EMC/DMC']],
        ['pointNumber' => 47, 'value' => 'Authorized EU Spare Parts Portal (Sample OEM)', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf', 'integritySha256' => $sha('parts-lmt')],
        ['pointNumber' => 48, 'value' => 'Disassembly Manual Rev 2.1 (Torx T10, isolate main 30A fuse first)', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf', 'integritySha256' => $sha('dismantle-lmt')],
        ['pointNumber' => 49, 'value' => 'Insulated Class 00 gloves, safety goggles, discharge below 30% SoC before module removal.'],
        ['pointNumber' => 61, 'value' => 96.4, 'unit' => '%', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 62, 'value' => 19.3, 'unit' => 'Ah', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 63, 'value' => 705, 'unit' => 'W', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 64, 'value' => 93.8, 'unit' => '%', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 65, 'value' => 1.2, 'unit' => '%/month', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 66, 'value' => 0.049, 'unit' => 'Ohm', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 68, 'value' => 142, 'source' => 'BMS_SYNC'],
        ['pointNumber' => 70, 'value' => ['avgTempC' => 21.4, 'minRecordedC' => 2.1, 'maxRecordedC' => 36.8], 'source' => 'BMS_SYNC'],
        ['pointNumber' => 50, 'value' => 'Notified Body TUV Test Report #NB-2026-99142', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-compliance-test-report.pdf', 'integritySha256' => $sha('nb-report-lmt')],
    ],
]);

// Sample 2: Industrial BESS Battery (250 kWh > 2 kWh)
$repo->createPassportWithFields([
    'tenantId' => $tenantId,
    'actorUserId' => $adminId,
    'gtin' => '04012345678994',
    'modelCode' => 'AVZ-BESS-250',
    'modelName' => 'Avizaa GridCore 250 kWh Industrial LFP Rack',
    'batteryCategory' => 'INDUSTRIAL_GT_2KWH',
    'capacityKwh' => 250.0,
    'isRechargeable' => true,
    'isStationaryBess' => true,
    'hasBms' => true,
    'batchLot' => 'BESS2027Q1',
    'serialNumber' => 'IND88001',
    'batteryStatus' => 'original',
    'isPublished' => true,
    'fields' => [
        ['pointNumber' => 2, 'value' => 'Avizaa Energy Systems GmbH (EORI DE8472910482910)'],
        ['pointNumber' => 3, 'value' => 'Avizaa Energy Systems GmbH'],
        ['pointNumber' => 4, 'value' => 'Industriestrasse 42, 80939 Munich, Germany'],
        ['pointNumber' => 8, 'value' => ['locality' => 'Munich', 'region' => 'Bavaria', 'country' => 'DE']],
        ['pointNumber' => 9, 'value' => '2026-12'],
        ['pointNumber' => 10, 'value' => 2180, 'unit' => 'kg'],
        ['pointNumber' => 11, 'value' => 280, 'unit' => 'Ah'],
        ['pointNumber' => 12, 'value' => 'Lithium Iron Phosphate (LiFePO4 / LFP)'],
        ['pointNumber' => 13, 'value' => ['Lithium hexafluorophosphate (LiPF6)', 'Organic carbonate solvents']],
        ['pointNumber' => 14, 'value' => 'Novec 1230 clean agent or high-volume water mist cooling'],
        ['pointNumber' => 15, 'value' => ['Lithium', 'Natural Graphite', 'Phosphorus']],
        ['pointNumber' => 24, 'value' => 3.2, 'unit' => '%'],
        ['pointNumber' => 26, 'value' => 700, 'unit' => 'V'],
        ['pointNumber' => 27, 'value' => 832, 'unit' => 'V'],
        ['pointNumber' => 28, 'value' => 936, 'unit' => 'V'],
        ['pointNumber' => 29, 'value' => 125000, 'unit' => 'W'],
        ['pointNumber' => 43, 'value' => 'EU DoC AVZ-BESS-250', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-eu-doc.pdf', 'integritySha256' => $sha('bess-doc')],
        ['pointNumber' => 44, 'value' => ['endOfLifeGuidance' => 'Contact certified Industrial Battery Take-Back Service for UN3480 removal.']],
        ['pointNumber' => 61, 'value' => 98.1, 'unit' => '%', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 62, 'value' => 274.6, 'unit' => 'Ah', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 63, 'value' => 124200, 'unit' => 'W', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 64, 'value' => 95.4, 'unit' => '%', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 65, 'value' => 0.8, 'unit' => '%/month', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 66, 'value' => 0.012, 'unit' => 'Ohm', 'source' => 'BMS_SYNC'],
        ['pointNumber' => 68, 'value' => 58, 'source' => 'BMS_SYNC'],
        ['pointNumber' => 50, 'value' => 'UL 9540A / IEC 62619 Market Surveillance Dossier', 'documentUrl' => 'https://dpp.avizaa.com/samples/sample-compliance-test-report.pdf', 'integritySha256' => $sha('nb-bess')],
    ],
]);

echo "Seeded Avizaa demo tenant, 3 role accounts (admin/repairer/authority), and 2 published battery passports!\n";
