import crypto from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { createDbConnection, initializeDatabase } from './connection.js';
import { PassportRepository, type UpsertFieldInput } from './repositories/passportRepository.js';
import { UserRepository } from './repositories/userRepository.js';

function fakeSha256(seed: string): string {
  return crypto.createHash('sha256').update(seed).digest('hex');
}

export async function seedDemoData(db: ReturnType<typeof createDbConnection>): Promise<void> {
  const userRepo = new UserRepository(db);
  const passportRepo = new PassportRepository(db);

  const existingAdmin = await userRepo.findByEmail('admin@avizaa.com');
  if (existingAdmin) {
    return;
  }

  const { tenant, user: admin } = await userRepo.createTenantWithAdmin({
    tenantName: 'Avizaa Energy Systems GmbH',
    tenantSlug: 'avizaa-energy',
    eoriNumber: 'DE8472910482910',
    adminEmail: 'admin@avizaa.com',
    password: 'AvizaaAdmin!2027',
  });

  // Accredited Legitimate Interest operator (repairer / recycler)
  await userRepo.createUser({
    tenantId: null,
    email: 'repairer@eurofix.eu',
    password: 'RepairUser!2027',
    role: 'LEGITIMATE_INTEREST',
    accessTier: 'LEGITIMATE_INTEREST',
    organizationName: 'EuroFix Certified Battery Repair & Recycling',
  });

  // Market Surveillance Authority / Notified Body
  await userRepo.createUser({
    tenantId: null,
    email: 'inspector@msa.europa.eu',
    password: 'Authority!2027',
    role: 'AUTHORITIES',
    accessTier: 'AUTHORITIES',
    organizationName: 'EU Market Surveillance Authority (Demo)',
  });

  const lmtFields: UpsertFieldInput[] = [
    { pointNumber: 2, value: 'Avizaa Energy Systems GmbH (EORI DE8472910482910)' },
    { pointNumber: 3, value: 'Avizaa Energy Systems GmbH' },
    { pointNumber: 4, value: 'Industriestraße 42, 80939 Munich, Germany' },
    { pointNumber: 5, value: { website: 'https://avizaa.com', email: 'compliance@avizaa.com' } },
    { pointNumber: 8, value: { locality: 'Munich', region: 'Bavaria', country: 'DE' } },
    { pointNumber: 9, value: '2026-11' },
    { pointNumber: 10, value: 4.15, unit: 'kg' },
    { pointNumber: 11, value: 20.0, unit: 'Ah' },
    { pointNumber: 12, value: 'Lithium-ion NMC 811 (LiNi0.8Mn0.1Co0.1O2)' },
    { pointNumber: 13, value: ['Lithium hexafluorophosphate (LiPF6)', 'Ethylene carbonate', 'Dimethyl carbonate'] },
    { pointNumber: 14, value: 'Water mist (copious cooling), Class D dry powder, or F-500 encapsulator agent' },
    { pointNumber: 15, value: ['Cobalt', 'Lithium', 'Natural Graphite', 'Nickel'] },
    // Dormant Feb 2027 fields intentionally omitted from active display (still supported in schema)
    { pointNumber: 24, value: 4.5, unit: '%' },
    { pointNumber: 26, value: 27.5, unit: 'V' },
    { pointNumber: 27, value: 36.0, unit: 'V' },
    { pointNumber: 28, value: 42.0, unit: 'V' },
    { pointNumber: 29, value: 720, unit: 'W' },
    { pointNumber: 30, value: { maxDischargeW: 900, maxChargeW: 250, tempRangeC: '0 to 45' } },
    { pointNumber: 31, value: 1200 },
    { pointNumber: 32, value: 'EN 50604-1:2016 + A1:2021 Cycle Life Protocol at 25°C' },
    { pointNumber: 34, value: { minC: -20, maxC: 55, referenceTest: 'IEC 62133-2' } },
    { pointNumber: 35, value: '36 months / 1,000 cycles (whichever occurs first)' },
    { pointNumber: 36, value: 94.2, unit: '%' },
    { pointNumber: 37, value: 91.5, unit: '%' },
    { pointNumber: 38, value: { cellMilliOhm: 14.5, packMilliOhm: 48.0 } },
    { pointNumber: 39, value: 0.5 },
    { pointNumber: 40, value: 1.0 },
    { pointNumber: 41, value: 'Crossed-out wheeled bin symbol (Art 13(4)) & CE marking applied' },
    { pointNumber: 42, value: 'Not applicable (Cd < 0.002%, Pb < 0.004%)' },
    {
      pointNumber: 43,
      value: 'EU Declaration of Conformity No. AVZ-DoC-2026-LMT720',
      documentUrl: 'https://dpp.avizaa.com/samples/sample-eu-doc.pdf',
      integritySha256: fakeSha256('AVZ-LMT-720-DoC.pdf'),
    },
    {
      pointNumber: 44,
      value: {
        endOfLifeGuidance: 'Never place in household waste. Return to any certified EU e-bike dealer or municipal LMT collection point free of charge.',
        safetyPrecautions: 'Tape terminals prior to transport. Do not puncture, crush, or expose above 60°C.',
        collectionScheme: 'GRS Batterien / EU Extended Producer Responsibility Network',
      },
    },
    // LEGITIMATE_INTEREST — Points 46–49
    {
      pointNumber: 46,
      value: {
        cathode: 'LiNi0.8Mn0.1Co0.1O2 (811)',
        anode: 'Artificial & Natural Graphite + 3% SiOx',
        electrolyte: '1.1M LiPF6 in EC/EMC/DMC (3:4:3)',
      },
    },
    {
      pointNumber: 47,
      value: 'BMS PCB (AVZ-BMS-36V-R4), Thermal Fuse (AVZ-TF-85), Charge Port Harness (AVZ-CP-XT60)',
      documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
      integritySha256: fakeSha256('AVZ-LMT-720-spares'),
    },
    {
      pointNumber: 48,
      value: '10S4P 21700 cell layout (40 cells). Remove 8x Torx T15 perimeter screws; disconnect main XT60 & 11-pin BMS balance harness before lifting carrier.',
      documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
      integritySha256: fakeSha256('AVZ-LMT-720-dismantling'),
    },
    {
      pointNumber: 49,
      value: 'Wear Class 0 insulated gloves & face shield. Verify pack voltage < 42V and discharge to < 30% SoC prior to cell-module separation.',
      documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
      integritySha256: fakeSha256('AVZ-LMT-720-safety'),
    },
    // AUTHORITIES ONLY — Point 50
    {
      pointNumber: 50,
      value: 'UN 38.3, IEC 62133-2, and EN 50604-1 Accredited Lab Compliance Test Dossier #TUV-2026-99412',
      documentUrl: 'https://dpp.avizaa.com/samples/sample-compliance-test-report.pdf',
      integritySha256: fakeSha256('TUV-2026-99412.pdf'),
    },
    // LEGITIMATE_INTEREST — Dynamic Performance & BMS SoH (Points 51–71)
    { pointNumber: 51, value: 20.0, unit: 'Ah', source: 'BMS_SYNC' },
    { pointNumber: 52, value: 2.4, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 53, value: 710, unit: 'W', source: 'BMS_SYNC' },
    { pointNumber: 54, value: 1.4, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 55, value: 0.049, unit: 'Ohm', source: 'BMS_SYNC' },
    { pointNumber: 56, value: 2.1, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 57, value: 93.8, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 58, value: 0.4, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 59, value: 1200, source: 'BMS_SYNC' },
    { pointNumber: 60, value: 6, source: 'BMS_SYNC' },
    { pointNumber: 62, value: 19.52, unit: 'Ah', source: 'BMS_SYNC' },
    { pointNumber: 63, value: 710, unit: 'W', source: 'BMS_SYNC' },
    { pointNumber: 64, value: 93.8, unit: '%', source: 'BMS_SYNC' },
    { pointNumber: 65, value: 1.8, unit: '%/month', source: 'BMS_SYNC' },
    { pointNumber: 66, value: 0.049, unit: 'Ohm', source: 'BMS_SYNC' },
    { pointNumber: 68, value: 42, source: 'BMS_SYNC' },
    { pointNumber: 69, value: [], source: 'BMS_SYNC' },
    { pointNumber: 70, value: { avgTempC: 19.4, minRecordedC: 4.1, maxRecordedC: 34.8 }, source: 'BMS_SYNC' },
    { pointNumber: 71, value: { currentSocPct: 78, deepDischargeEvents: 0 }, source: 'BMS_SYNC' },
    // Voluntary Point 72
    {
      pointNumber: 72,
      fieldKey: 'repairability_score',
      accessTier: 'PUBLIC',
      value: { score: '8.9 / 10', modularBmsReplacement: true },
    },
  ];

  await passportRepo.createPassportWithFields({
    tenantId: tenant.id,
    actorUserId: admin.id,
    gtin: '04012345678901',
    modelCode: 'AVZ-LMT-720',
    modelName: 'Avizaa UrbanFlow E-Bike Battery 720Wh',
    batteryCategory: 'LMT',
    capacityKwh: 0.72,
    isRechargeable: true,
    isStationaryBess: false,
    hasBms: true,
    batchLot: 'BATCH2027A',
    serialNumber: 'SN000142',
    batteryStatus: 'original',
    isPublished: true,
    fields: lmtFields,
  });

  // Also seed a Stationary Industrial > 2 kWh BESS passport
  await passportRepo.createPassportWithFields({
    tenantId: tenant.id,
    actorUserId: admin.id,
    gtin: '04012345678994',
    modelCode: 'AVZ-IND-15K',
    modelName: 'Avizaa GridVault Stationary BESS 15.3 kWh',
    batteryCategory: 'INDUSTRIAL_GT_2KWH',
    capacityKwh: 15.36,
    isRechargeable: true,
    isStationaryBess: true,
    hasBms: true,
    batchLot: 'BESS2027Q1',
    serialNumber: 'IND88001',
    batteryStatus: 'original',
    isPublished: true,
    fields: [
      { pointNumber: 2, value: 'Avizaa Energy Systems GmbH (EORI DE8472910482910)' },
      { pointNumber: 3, value: 'Avizaa Energy Systems GmbH' },
      { pointNumber: 4, value: 'Industriestraße 42, 80939 Munich, Germany' },
      { pointNumber: 8, value: { locality: 'Munich', region: 'Bavaria', country: 'DE' } },
      { pointNumber: 9, value: '2026-12' },
      { pointNumber: 10, value: 138.0, unit: 'kg' },
      { pointNumber: 11, value: 300.0, unit: 'Ah' },
      { pointNumber: 12, value: 'Lithium Iron Phosphate (LFP / LiFePO4)' },
      { pointNumber: 13, value: ['Lithium hexafluorophosphate (LiPF6)'] },
      { pointNumber: 14, value: 'Water spray cooling / Novec 1230 clean agent' },
      { pointNumber: 15, value: ['Lithium', 'Natural Graphite', 'Phosphorus'] },
      { pointNumber: 24, value: 6.0, unit: '%' },
      { pointNumber: 26, value: 44.8, unit: 'V' },
      { pointNumber: 27, value: 51.2, unit: 'V' },
      { pointNumber: 28, value: 57.6, unit: 'V' },
      { pointNumber: 29, value: 7680, unit: 'W' },
      { pointNumber: 30, value: { continuousW: 7680, peak10sW: 10000, tempRangeC: '0 to 50' } },
      { pointNumber: 34, value: { minC: -10, maxC: 50, referenceTest: 'IEC 62619' } },
      { pointNumber: 38, value: { cellMilliOhm: 0.45, packMilliOhm: 12.0 } },
      { pointNumber: 41, value: 'Crossed-out wheeled bin (Art 13(4)) & CE marking' },
      {
        pointNumber: 43,
        value: 'EU Declaration of Conformity No. AVZ-DoC-2026-IND15K',
        documentUrl: 'https://dpp.avizaa.com/samples/sample-eu-doc.pdf',
        integritySha256: fakeSha256('AVZ-IND-15K-DoC.pdf'),
      },
      {
        pointNumber: 44,
        value: {
          endOfLifeGuidance: 'Contact Avizaa Industrial Take-Back Desk for ADR-compliant pallet pickup and second-life screening.',
        },
      },
      {
        pointNumber: 46,
        value: { cathode: 'LiFePO4 (LFP)', anode: 'Graphite', electrolyte: 'LiPF6 organic carbonate' },
      },
      {
        pointNumber: 47,
        value: 'Master BMS (AVZ-MBMS-51V), 200A Contactor (AVZ-CNT-200)',
        documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
        integritySha256: fakeSha256('AVZ-IND-15K-spares'),
      },
      {
        pointNumber: 48,
        value: '16S1P 300Ah prismatic aluminum-case modules. Isolate DC breaker before removing top busbar shroud.',
        documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
        integritySha256: fakeSha256('AVZ-IND-15K-dismantling'),
      },
      {
        pointNumber: 49,
        value: 'Arc-flash PPE Category 1 and insulated torque wrench required for 51.2V high-current busbars.',
        documentUrl: 'https://dpp.avizaa.com/samples/sample-disassembly-guide.pdf',
        integritySha256: fakeSha256('AVZ-IND-15K-safety'),
      },
      {
        pointNumber: 50,
        value: 'IEC 62619 & UN 38.3 Stationary Energy Storage Compliance Report #VDE-2026-4410',
        documentUrl: 'https://dpp.avizaa.com/samples/sample-compliance-test-report.pdf',
        integritySha256: fakeSha256('VDE-2026-4410.pdf'),
      },
      { pointNumber: 62, value: 298.4, unit: 'Ah', source: 'BMS_SYNC' },
      { pointNumber: 63, value: 7650, unit: 'W', source: 'BMS_SYNC' },
      { pointNumber: 64, value: 95.1, unit: '%', source: 'BMS_SYNC' },
      { pointNumber: 65, value: 1.2, unit: '%/month', source: 'BMS_SYNC' },
      { pointNumber: 66, value: 0.012, unit: 'Ohm', source: 'BMS_SYNC' },
    ],
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = loadEnv();
  const db = createDbConnection(env);
  initializeDatabase(db)
    .then(() => seedDemoData(db))
    .then(() => {
      console.log('[avizaa-dpp] Demo data seeded successfully.');
      return db.destroy();
    })
    .catch((err) => {
      console.error('[avizaa-dpp] Seed failed:', err);
      process.exit(1);
    });
}
