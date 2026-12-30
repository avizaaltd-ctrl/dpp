import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { loadEnv } from '../src/config/env.js';
import { createDbConnection, initializeDatabase, type DbClient } from '../src/db/connection.js';
import { seedDemoData } from '../src/db/seedDemo.js';
import { createApp } from '../src/app.js';
import type {
  ExternalLlmClient,
  LlmCompletionRequest,
  LlmCompletionResult,
} from '../src/services/llmClient.js';
import { generateComplianceGapReport } from '../src/domain/gapReport.js';
import { DATA_POINT_CATALOG } from '../src/domain/catalog.js';

class MockExternalLlmClient implements ExternalLlmClient {
  public readonly model = 'mock-external-llm-v1';
  public lastRequest: LlmCompletionRequest | null = null;
  public nextResponseContent = JSON.stringify({
    fields: [
      { pointNumber: 3, value: 'VoltCraft Mobility AG', confidence: 0.96 },
      { pointNumber: 10, value: 3.8, unit: 'kg', confidence: 0.95 },
      { pointNumber: 12, value: 'Li-ion LFP', confidence: 0.98 },
      { pointNumber: 14, value: 'Class D dry powder / water mist', confidence: 0.91 },
    ],
    unmappedNotes: ['Datasheet rev 2.1 parsed'],
  });

  isConfigured(): boolean {
    return true;
  }

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResult> {
    this.lastRequest = req;
    return {
      content: this.nextResponseContent,
      model: this.model,
    };
  }
}

describe('Avizaa DPP — EU Battery Passport Backend API', () => {
  let db: DbClient;
  let app: Express;
  let mockLlm: MockExternalLlmClient;

  let adminToken: string;
  let repairerToken: string;
  let authorityToken: string;
  let tenantBToken: string;

  const DEMO_GS1 = '/01/04012345678901/10/BATCH2027A/21/SN000142';

  beforeAll(async () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      DB_DIALECT: 'better-sqlite3',
      DATABASE_URL: ':memory:',
      APP_BASE_URL: 'https://dpp.avizaa.com',
      JWT_SECRET: 'test-jwt-secret-minimum-32-characters-long',
      FRONTEND_DIST_PATH: '/nonexistent-dist-for-api-tests',
    });

    db = createDbConnection(env);
    await initializeDatabase(db);
    await seedDemoData(db);

    mockLlm = new MockExternalLlmClient();
    app = createApp({ db, env, llmClient: mockLlm });

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@avizaa.com', password: 'AvizaaAdmin!2027' });
    adminToken = adminLogin.body.token;

    const repairerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'repairer@eurofix.eu', password: 'RepairUser!2027' });
    repairerToken = repairerLogin.body.token;

    const authorityLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'inspector@msa.europa.eu', password: 'Authority!2027' });
    authorityToken = authorityLogin.body.token;

    const tenantBReg = await request(app).post('/api/v1/auth/register-tenant').send({
      tenantName: 'RivalCell SAS',
      tenantSlug: 'rivalcell',
      adminEmail: 'ops@rivalcell.fr',
      password: 'RivalPassword!2027',
    });
    tenantBToken = tenantBReg.body.token;
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('loads all 71 regulated + 1 voluntary (72 total) EU Battery Passport data points', async () => {
    expect(DATA_POINT_CATALOG.length).toBe(72);
    const res = await request(app).get('/api/v1/catalog');
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(72);
  });

  it('NEVER exposes LEGITIMATE_INTEREST or AUTHORITIES fields on unauthenticated GS1 requests', async () => {
    const res = await request(app).get(`${DEMO_GS1}?format=json`);
    expect(res.status).toBe(200);
    expect(res.body.accessTierGranted).toBe('PUBLIC');
    expect(res.body.fields.length).toBeGreaterThan(15);

    const nonPublic = res.body.fields.filter(
      (f: { accessTier: string }) => f.accessTier !== 'PUBLIC',
    );
    expect(nonPublic).toHaveLength(0);

    const pointNumbers = res.body.fields.map((f: { pointNumber: number }) => f.pointNumber);
    expect(pointNumbers).not.toContain(46);
    expect(pointNumbers).not.toContain(48);
    expect(pointNumbers).not.toContain(50);
    expect(pointNumbers).not.toContain(62);
  });

  it('grants LEGITIMATE_INTEREST access to points 46–49 & 62–66 while still blocking point 50 (AUTHORITIES)', async () => {
    const res = await request(app)
      .get(`${DEMO_GS1}?format=json`)
      .set('Authorization', `Bearer ${repairerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.accessTierGranted).toBe('LEGITIMATE_INTEREST');

    const pointNumbers = res.body.fields.map((f: { pointNumber: number }) => f.pointNumber);
    expect(pointNumbers).toContain(46);
    expect(pointNumbers).toContain(48);
    expect(pointNumbers).toContain(62);
    expect(pointNumbers).toContain(66);
    // Point 50 MUST remain blocked for LEGITIMATE_INTEREST
    expect(pointNumbers).not.toContain(50);
  });

  it('grants AUTHORITIES access to compliance test reports (point 50) as well as dismantling & SoH', async () => {
    const res = await request(app)
      .get(`${DEMO_GS1}?format=json`)
      .set('Authorization', `Bearer ${authorityToken}`);

    expect(res.status).toBe(200);
    expect(res.body.accessTierGranted).toBe('AUTHORITIES');

    const pointNumbers = res.body.fields.map((f: { pointNumber: number }) => f.pointNumber);
    expect(pointNumbers).toContain(48);
    expect(pointNumbers).toContain(50);
    expect(pointNumbers).toContain(62);
  });

  it('exports scannable SVG and PNG QR codes for GS1 Digital Link URLs', async () => {
    const svgRes = await request(app).get(`${DEMO_GS1}/qr?format=svg`);
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers['content-type']).toContain('image/svg+xml');
    const svgContent = svgRes.text ?? Buffer.from(svgRes.body).toString('utf8');
    expect(svgContent).toContain('<svg');

    const pngRes = await request(app).get(`${DEMO_GS1}/qr?format=png&size=256`);
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect(Buffer.isBuffer(pngRes.body)).toBe(true);
    expect(pngRes.body.length).toBeGreaterThan(200);
  });

  it('enforces strict multi-tenant isolation between Tenant A and Tenant B', async () => {
    const listA = await request(app)
      .get('/api/v1/passports')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listA.status).toBe(200);
    expect(listA.body.passports.length).toBeGreaterThanOrEqual(2);
    const tenantAPassportId = listA.body.passports[0].id;

    // Tenant B sees zero of Tenant A's passports
    const listB = await request(app)
      .get('/api/v1/passports')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body.passports).toHaveLength(0);

    // Tenant B cannot read Tenant A's passport by ID
    const getCrossTenant = await request(app)
      .get(`/api/v1/passports/${tenantAPassportId}`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(getCrossTenant.status).toBe(404);

    // Tenant B cannot mutate Tenant A's fields
    const putCrossTenant = await request(app)
      .put(`/api/v1/passports/${tenantAPassportId}/fields`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ fields: [{ pointNumber: 12, value: 'Tampered' }] });
    expect(putCrossTenant.status).toBe(404);

    // Tenant B cannot spoof Tenant A's tenantId in query params
    const spoofRes = await request(app)
      .get('/api/v1/passports?tenantId=00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(spoofRes.status).toBe(403);
  });

  it('rejects exempt battery categories (PORTABLE, SLI, Industrial <= 2 kWh)', async () => {
    const portableRes = await request(app)
      .post('/api/v1/passports')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        gtin: '04099999999911',
        modelCode: 'AA-PORT-01',
        modelName: 'Portable AA Pack',
        batteryCategory: 'PORTABLE',
        capacityKwh: 0.01,
        batchLot: 'B1',
        serialNumber: 'S1',
      });
    expect(portableRes.status).toBe(422);
    expect(portableRes.body.error).toBe('OUT_OF_REGULATORY_SCOPE');

    const sliRes = await request(app)
      .post('/api/v1/passports')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        gtin: '04099999999912',
        modelCode: 'SLI-12V',
        modelName: 'Conventional 12V Starter Battery',
        batteryCategory: 'SLI',
        capacityKwh: 0.9,
        batchLot: 'B1',
        serialNumber: 'S2',
      });
    expect(sliRes.status).toBe(422);

    const smallIndRes = await request(app)
      .post('/api/v1/passports')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        gtin: '04099999999913',
        modelCode: 'IND-1.5K',
        modelName: 'Small Industrial 1.5 kWh',
        batteryCategory: 'INDUSTRIAL_GT_2KWH',
        capacityKwh: 1.5,
        batchLot: 'B1',
        serialNumber: 'S3',
      });
    expect(smallIndRes.status).toBe(422);
  });

  it('enforces BMS SoH points 62–66 and keeps dormant fields 17–23 & 45 optional in Gap Report', () => {
    const report = generateComplianceGapReport({
      batteryCategory: 'LMT',
      hasBms: true,
      fields: [
        { pointNumber: 1, value: 'urn:test:1' },
        {
          pointNumber: 43,
          value: 'EU DoC',
          documentUrl: 'https://example.com/doc.pdf',
          integritySha256: null, // missing hash -> must be flagged
        },
      ],
    });

    const missingBmsNums = report.missingBmsFields.map((i) => i.pointNumber);
    expect(missingBmsNums).toEqual([62, 63, 64, 65, 66]);

    const dormantNums = report.dormantFeb2027.map((d) => d.pointNumber);
    expect(dormantNums).toEqual([17, 18, 19, 20, 21, 22, 23, 45]);

    // Dormant fields must NOT appear in missingMandatory
    const mandatoryMissingNums = report.missingMandatory.map((i) => i.pointNumber);
    for (const dormant of [17, 18, 19, 20, 21, 22, 23, 45]) {
      expect(mandatoryMissingNums).not.toContain(dormant);
    }

    // Missing integrity hash on Point 43 must be flagged
    expect(report.missingDocumentIntegrityHashes.map((h) => h.pointNumber)).toContain(43);
  });

  it('extracts structured fields via external LLM API and returns a Feb 2027 Compliance Gap Report', async () => {
    const res = await request(app)
      .post('/api/v1/extract/pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('batteryCategory', 'LMT')
      .field('capacityKwh', '0.72')
      .field('hasBms', 'true')
      .field('datasheetText', 'VoltCraft Mobility AG e-bike battery 3.8 kg Li-ion LFP Class D extinguisher');

    expect(res.status).toBe(200);
    expect(res.body.llmModel).toBe('mock-external-llm-v1');
    expect(res.body.extractedFields.length).toBe(4);
    expect(res.body.gapReport.deadline).toBe('2027-02-18');
    expect(res.body.gapReport.missingBmsFields.length).toBe(5);
  });

  it('strictly scopes Repair/Disposal AI Chat prompt context to caller access_tier', async () => {
    mockLlm.nextResponseContent = 'Use water mist or Class D dry powder (Point 14).';

    // 1. Unauthenticated PUBLIC chat — dismantling/test-report strings MUST NOT be sent to LLM
    const publicChat = await request(app)
      .post('/api/v1/passports/04012345678901/BATCH2027A/SN000142/chat')
      .send({ message: 'How do I dismantle this pack and what is the test report number?' });

    expect(publicChat.status).toBe(200);
    expect(publicChat.body.accessTierUsed).toBe('PUBLIC');
    const publicSystemPrompt = mockLlm.lastRequest?.messages[0]?.content ?? '';
    expect(publicSystemPrompt).toContain('Point 14');
    expect(publicSystemPrompt).not.toContain('Torx T15');
    expect(publicSystemPrompt).not.toContain('TUV-2026-99412');

    // 2. Authenticated LEGITIMATE_INTEREST chat — dismantling IS sent, Point 50 STILL excluded
    const repairChat = await request(app)
      .post('/api/v1/passports/04012345678901/BATCH2027A/SN000142/chat')
      .set('Authorization', `Bearer ${repairerToken}`)
      .send({ message: 'What tools are required to open the pack?' });

    expect(repairChat.status).toBe(200);
    expect(repairChat.body.accessTierUsed).toBe('LEGITIMATE_INTEREST');
    const repairSystemPrompt = mockLlm.lastRequest?.messages[0]?.content ?? '';
    expect(repairSystemPrompt).toContain('Torx T15');
    expect(repairSystemPrompt).not.toContain('TUV-2026-99412');
  });

  it('returns 503 Service Unavailable with LLM_NOT_CONFIGURED when LLM_API_KEY is missing on /api/v1/extract/pdf', async () => {
    const unconfiguredEnv = loadEnv({
      NODE_ENV: 'test',
      DB_DIALECT: 'better-sqlite3',
      DATABASE_URL: ':memory:',
      APP_BASE_URL: 'https://dpp.avizaa.com',
      JWT_SECRET: 'test-jwt-secret-minimum-32-characters-long',
      LLM_API_KEY: '',
      FRONTEND_DIST_PATH: '/nonexistent-dist-for-api-tests',
    });
    const appWithoutLlm = createApp({ db, env: unconfiguredEnv });

    const res = await request(appWithoutLlm)
      .post('/api/v1/extract/pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('batteryCategory', 'LMT')
      .field('capacityKwh', '0.72')
      .field('hasBms', 'true')
      .field('datasheetText', 'Sample datasheet without configured LLM key');

    expect(res.status).toBe(503);
    expect(res.body.error).toBe('LLM_NOT_CONFIGURED');
    expect(res.body.message).toContain('LLM_API_KEY');
  });

  it('salvages complete fields cleanly when external LLM JSON is truncated mid-string', async () => {
    const previousMock = mockLlm.nextResponseContent;
    mockLlm.nextResponseContent =
      '{"fields":[{"pointNumber":3,"value":"Avizaa Energy Systems GmbH","confidence":0.95},{"pointNumber":10,"value":4.6,"unit":"kg","confidence":0.92},{"pointNumber":14,"value":"Water mist (copious coo';

    try {
      const res = await request(app)
        .post('/api/v1/extract/pdf')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('batteryCategory', 'LMT')
        .field('capacityKwh', '0.90')
        .field('hasBms', 'true')
        .field('datasheetText', 'Sample truncated datasheet output test');

      expect(res.status).toBe(200);
      expect(res.body.extractedFields).toHaveLength(2);
      expect(res.body.extractedFields.map((f: { pointNumber: number }) => f.pointNumber)).toEqual([3, 10]);
      expect(res.body.unmappedNotes[0]).toContain('truncated');
    } finally {
      mockLlm.nextResponseContent = previousMock;
    }
  });

  it('exports branded Compliance Gap Reports as valid PDF and RFC-4180 CSV with strict tenant isolation', async () => {
    const listA = await request(app)
      .get('/api/v1/passports')
      .set('Authorization', `Bearer ${adminToken}`);
    const passportId = listA.body.passports[0].id;

    // 1. Export persisted passport Gap Report as PDF
    const pdfRes = await request(app)
      .get(`/api/v1/passports/${passportId}/gap-report/export?format=pdf`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.isBuffer(pdfRes.body)).toBe(true);
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 2. Export persisted passport Gap Report as CSV
    const csvRes = await request(app)
      .get(`/api/v1/passports/${passportId}/gap-report/export?format=csv`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Feb 2027 Readiness (%)');
    expect(csvRes.text).toContain('DORMANT_FEB_2027');

    // 3. Cross-tenant export blocked (404)
    const crossTenantExport = await request(app)
      .get(`/api/v1/passports/${passportId}/gap-report/export?format=pdf`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(crossTenantExport.status).toBe(404);

    // 4. Export preliminary report via POST /api/v1/gap-report/export
    const prelimReport = generateComplianceGapReport({
      batteryCategory: 'LMT',
      hasBms: true,
      fields: [{ pointNumber: 1, value: 'urn:prelim:1' }],
    });
    const prelimPdf = await request(app)
      .post('/api/v1/gap-report/export?format=pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Preliminary Audit Test', gapReport: prelimReport });
    expect(prelimPdf.status).toBe(200);
    expect(prelimPdf.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('ingests BMS State of Health (62–66) & usage telemetry (68–71) strictly within tenant boundary without leaking to PUBLIC', async () => {
    // Create a fresh LMT BMS passport with zero BMS SoH fields initially
    const createRes = await request(app)
      .post('/api/v1/passports')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gtin: '04012345679885',
        modelCode: 'AVZ-BMS-TEST',
        modelName: 'Avizaa BMS Telemetry Test Pack',
        batteryCategory: 'LMT',
        capacityKwh: 0.72,
        hasBms: true,
        batchLot: 'BMSTEST1',
        serialNumber: 'SNBMS001',
        batteryStatus: 'original',
        isPublished: true,
        fields: [{ pointNumber: 12, value: 'Li-ion NMC' }],
      });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.passport.id;

    // Cross-tenant BMS push from Tenant B MUST fail with 404
    const crossTenantBms = await request(app)
      .post('/api/v1/bms/telemetry')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        gtin: '04012345679885',
        batchLot: 'BMSTEST1',
        serialNumber: 'SNBMS001',
        remainingCapacityAh: 18.5,
      });
    expect(crossTenantBms.status).toBe(404);

    // Owning tenant pushes live BMS SoH (62–66) + status (67) + telemetry (68–71)
    const bmsRes = await request(app)
      .post('/api/v1/bms/telemetry')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        gtin: '04012345679885',
        batchLot: 'BMSTEST1',
        serialNumber: 'SNBMS001',
        remainingCapacityAh: 19.1,
        remainingPowerW: 702,
        remainingRoundTripEfficiencyPct: 93.4,
        selfDischargeRatePctPerMonth: 1.8,
        ohmicResistanceOhm: 0.052,
        batteryStatus: 'repurposed',
        chargeDischargeCycles: 120,
        operatingEnvironment: { avgTempC: 21.5, minRecordedC: 3.0, maxRecordedC: 39.2 },
        stateOfCharge: { currentSocPct: 79, deepDischargeEvents: 1 },
      });

    expect(bmsRes.status).toBe(200);
    expect(bmsRes.body.passportId).toBe(createdId);
    expect(bmsRes.body.source).toBe('BMS_SYNC');
    expect(bmsRes.body.accessTierEnforced).toBe('LEGITIMATE_INTEREST');
    expect(bmsRes.body.updatedPoints).toEqual([62, 63, 64, 65, 66, 67, 68, 70, 71]);
    // All 5 BMS SoH gaps (62–66) are now cleared in the recalculated Gap Report!
    expect(bmsRes.body.gapReport.summary.missingBmsCount).toBe(0);

    // Verify unauthenticated PUBLIC GS1 call STILL sees ZERO BMS telemetry fields
    const pubRes = await request(app).get('/01/04012345679885/10/BMSTEST1/21/SNBMS001?format=json');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.passport.batteryStatus).toBe('repurposed');
    const pubPts = pubRes.body.fields.map((f: { pointNumber: number }) => f.pointNumber);
    for (const restrictedPt of [62, 63, 64, 65, 66, 68, 70, 71]) {
      expect(pubPts).not.toContain(restrictedPt);
    }

    // Verify authenticated LEGITIMATE_INTEREST repairer DOES see the new BMS telemetry
    const liRes = await request(app)
      .get('/01/04012345679885/10/BMSTEST1/21/SNBMS001?format=json')
      .set('Authorization', `Bearer ${repairerToken}`);
    expect(liRes.status).toBe(200);
    const pt62 = liRes.body.fields.find((f: { pointNumber: number }) => f.pointNumber === 62);
    const pt68 = liRes.body.fields.find((f: { pointNumber: number }) => f.pointNumber === 68);
    expect(pt62?.value).toBe(19.1);
    expect(pt62?.source).toBe('BMS_SYNC');
    expect(pt68?.value).toBe(120);
  });

  it('mints bulk factory serial batches (range + CSV), skips duplicates, enforces tenant isolation, and exports print-ready QR ZIP', async () => {
    const listA = await request(app)
      .get('/api/v1/passports')
      .set('Authorization', `Bearer ${adminToken}`);
    const templateId = listA.body.passports[0].id;

    // Cross-tenant template clone must be blocked (404)
    const crossClone = await request(app)
      .post('/api/v1/passports/batch-mint')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        templatePassportId: templateId,
        batchLot: 'HACKLOT',
        serialPrefix: 'X',
        startNumber: 1,
        count: 2,
      });
    expect(crossClone.status).toBe(404);

    // 1. Sequential range batch mint (3 units)
    const rangeRes = await request(app)
      .post('/api/v1/passports/batch-mint')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        templatePassportId: templateId,
        batchLot: 'LOT2027Z',
        serialPrefix: 'FAC',
        startNumber: 10,
        padWidth: 4,
        count: 3,
      });
    expect(rangeRes.status).toBe(201);
    expect(rangeRes.body.createdCount).toBe(3);
    expect(rangeRes.body.skippedCount).toBe(0);
    expect(rangeRes.body.passports.map((p: { serialNumber: string }) => p.serialNumber)).toEqual([
      'FAC0010',
      'FAC0011',
      'FAC0012',
    ]);

    // 2. CSV batch mint with 1 duplicate (FAC0010) and 1 new unit (CSV9001)
    const csvRes = await request(app)
      .post('/api/v1/passports/batch-mint')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        templatePassportId: templateId,
        serialsCsv: 'batchLot,serialNumber\nLOT2027Z,FAC0010\nLOT2027Z,CSV9001\n',
      });
    expect(csvRes.status).toBe(201);
    expect(csvRes.body.createdCount).toBe(1);
    expect(csvRes.body.skippedCount).toBe(1);
    expect(csvRes.body.passports[0].serialNumber).toBe('CSV9001');

    // 3. Export Print-Ready QR ZIP for the minted IDs
    const mintedIds = [
      ...rangeRes.body.passports.map((p: { id: string }) => p.id),
      csvRes.body.passports[0].id,
    ];
    const zipRes = await request(app)
      .post('/api/v1/passports/batch-qr-zip')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .send({ passportIds: mintedIds });

    expect(zipRes.status).toBe(200);
    expect(zipRes.headers['content-type']).toContain('application/zip');
    expect(Buffer.isBuffer(zipRes.body)).toBe(true);
    // PKZIP local file header magic bytes: PK\x03\x04
    expect(zipRes.body.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');
    const zipText = zipRes.body.toString('utf8');
    expect(zipText).toContain('manifest.csv');
    expect(zipText).toContain('FAC0010');
    expect(zipText).toContain('CSV9001');
    expect(zipText).toContain('<svg');

    // Cross-tenant QR ZIP export must return 404
    const crossZip = await request(app)
      .post('/api/v1/passports/batch-qr-zip')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ passportIds: mintedIds });
    expect(crossZip.status).toBe(404);
  });

  it('captures public compliance audit leads and strictly isolates leads & platform tenants to PLATFORM_ADMIN (blocking customer TENANT_ADMINs)', async () => {
    const submitRes = await request(app)
      .post('/api/v1/public/leads')
      .send({
        fullName: 'Elena Lindholm',
        companyName: 'Nordic E-Bike GmbH',
        workEmail: 'elena@nordicebike.de',
        batteryCategory: 'LMT',
        annualVolume: '1,000 - 10,000',
        planInterest: 'Pro (£499/mo)',
        notes: 'Need 48h onboarding for 4 e-bike battery packs.',
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.status).toBe('RECEIVED');
    expect(submitRes.body.leadId).toBeTruthy();
    const leadId = submitRes.body.leadId as string;

    // Unauthenticated, REPAIRER, AND regular customer TENANT_ADMIN (Tenant B) must ALL be blocked from leads & platform tenants
    const unauthLeads = await request(app).get('/api/v1/leads');
    expect(unauthLeads.status).toBe(401);

    const repairerLeads = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${repairerToken}`);
    expect(repairerLeads.status).toBe(403);

    const customerTenantLeads = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(customerTenantLeads.status).toBe(403);
    expect(customerTenantLeads.body.error).toBe('PLATFORM_ADMIN_REQUIRED');

    const customerPlatformTenants = await request(app)
      .get('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(customerPlatformTenants.status).toBe(403);

    // Platform Admin (admin@avizaa.com) reads, updates status, manages customer plans, and deletes lead
    const adminLeads = await request(app)
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminLeads.status).toBe(200);
    const matched = adminLeads.body.leads.find(
      (l: { workEmail: string }) => l.workEmail === 'elena@nordicebike.de',
    );
    expect(matched).toBeDefined();
    expect(matched.companyName).toBe('Nordic E-Bike GmbH');

    const patchLead = await request(app)
      .patch(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONTACTED' });
    expect(patchLead.status).toBe(200);
    expect(patchLead.body.status).toBe('CONTACTED');

    const tenantsRes = await request(app)
      .get('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tenantsRes.status).toBe(200);
    const rivalTenant = tenantsRes.body.tenants.find(
      (t: { slug: string }) => t.slug === 'rivalcell',
    );
    expect(rivalTenant).toBeDefined();

    const upgradeRes = await request(app)
      .patch(`/api/v1/platform/tenants/${rivalTenant.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ planTier: 'STARTER', passportQuota: 250 });
    expect(upgradeRes.status).toBe(200);
    expect(upgradeRes.body.tenant.planTier).toBe('STARTER');
    expect(upgradeRes.body.tenant.passportQuota).toBe(250);

    const delLead = await request(app)
      .delete(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delLead.status).toBe(200);
    expect(delLead.body.deleted).toBe(true);
  });

  it('supports white-label tenant branding, permanent X-API-Key auth, models summary, EU Registry CSV/JSON-LD exports, team/password management, and passport PATCH/DELETE', async () => {
    // 1. Update Tenant A white-label brand settings & confirm returned on public GS1 passport
    const patchBrand = await request(app)
      .patch('/api/v1/tenant/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Nordic Mobility Labs GmbH',
        brandAccentHex: '#00AA88',
        brandLogoUrl: 'https://dpp.avizaa.com/favicon.png',
        supportEmail: 'compliance@nordiclabs.eu',
        websiteUrl: 'https://nordiclabs.eu',
      });
    expect(patchBrand.status).toBe(200);
    expect(patchBrand.body.tenant.brandAccentHex).toBe('#00AA88');

    const publicGs1 = await request(app).get(`${DEMO_GS1}?format=json`);
    expect(publicGs1.status).toBe(200);
    expect(publicGs1.body.brand?.name).toBe('Nordic Mobility Labs GmbH');
    expect(publicGs1.body.brand?.accentColor).toBe('#00AA88');
    expect(publicGs1.body.brand?.supportEmail).toBe('compliance@nordiclabs.eu');

    // 2. Models overview
    const modelsRes = await request(app)
      .get('/api/v1/tenant/models')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(modelsRes.status).toBe(200);
    expect(modelsRes.body.models.length).toBeGreaterThanOrEqual(2);

    // 3. Permanent API Key creation, authentication via X-API-Key, and revocation
    const createKey = await request(app)
      .post('/api/v1/tenant/api-keys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'Factory MES CI Key' });
    expect(createKey.status).toBe(201);
    const rawApiKey = createKey.body.apiKey.plainTextKey as string;
    const keyId = createKey.body.apiKey.id as string;
    expect(rawApiKey.startsWith('avz_live_')).toBe(true);

    const apiKeyPassports = await request(app)
      .get('/api/v1/passports')
      .set('X-API-Key', rawApiKey);
    expect(apiKeyPassports.status).toBe(200);
    expect(apiKeyPassports.body.passports.length).toBeGreaterThan(0);

    const revokeKey = await request(app)
      .delete(`/api/v1/tenant/api-keys/${keyId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokeKey.status).toBe(200);

    const revokedCall = await request(app)
      .get('/api/v1/passports')
      .set('X-API-Key', rawApiKey);
    expect(revokedCall.status).toBe(401);

    // 4. EU Central Registry Export (CSV + JSON-LD)
    const csvExport = await request(app)
      .get('/api/v1/passports/registry-export?format=csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvExport.status).toBe(200);
    expect(csvExport.headers['content-type']).toContain('text/csv');
    expect(csvExport.text).toContain('uniqueIdentifier,gs1DigitalLink,gtin,batchLot,serialNumber');
    expect(csvExport.text).toContain('04012345678901');

    const jsonLdExport = await request(app)
      .get('/api/v1/passports/registry-export?format=jsonld')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(jsonLdExport.status).toBe(200);
    expect(jsonLdExport.headers['content-type']).toContain('application/ld+json');
    const jsonLd = JSON.parse(jsonLdExport.text);
    expect(jsonLd.standard).toContain('2023/1542');
    expect(jsonLd.totalPassports).toBeGreaterThan(0);

    // 5. Team member creation & Password rotation (on Tenant B so adminToken stays untouched)
    const addTeam = await request(app)
      .post('/api/v1/tenant/team')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        email: 'engineer@rivalcell.fr',
        password: 'TempPassword!2027',
        role: 'TENANT_EDITOR',
      });
    expect(addTeam.status).toBe(201);

    const listTeam = await request(app)
      .get('/api/v1/tenant/team')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(listTeam.status).toBe(200);
    expect(listTeam.body.members.some((m: { email: string }) => m.email === 'engineer@rivalcell.fr')).toBe(true);

    const engLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'engineer@rivalcell.fr', password: 'TempPassword!2027' });
    expect(engLogin.status).toBe(200);

    const changePw = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${engLogin.body.token}`)
      .send({ currentPassword: 'TempPassword!2027', newPassword: 'RotatedPassword!2027' });
    expect(changePw.status).toBe(200);

    const relogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'engineer@rivalcell.fr', password: 'RotatedPassword!2027' });
    expect(relogin.status).toBe(200);

    // 6. Passport lifecycle PATCH (Draft toggle) & DELETE + cross-tenant block
    const tempCreate = await request(app)
      .post('/api/v1/passports')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        gtin: '04012345679922',
        modelCode: 'RC-DEL-1',
        modelName: 'RivalCell Lifecycle Test',
        batteryCategory: 'LMT',
        capacityKwh: 0.65,
        hasBms: false,
        batchLot: 'LIFECYCLE',
        serialNumber: 'SNLC001',
        isPublished: true,
        fields: [],
      });
    expect(tempCreate.status).toBe(201);
    const tempId = tempCreate.body.passport.id as string;

    // Cross-tenant PATCH blocked
    const crossPatch = await request(app)
      .patch(`/api/v1/passports/${tempId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isPublished: false });
    expect(crossPatch.status).toBe(404);

    // Owner unpublishes -> public lookup returns 404
    const unpub = await request(app)
      .patch(`/api/v1/passports/${tempId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ isPublished: false });
    expect(unpub.status).toBe(200);
    expect(unpub.body.passport.isPublished).toBe(false);

    const hiddenCheck = await request(app).get('/01/04012345679922/10/LIFECYCLE/21/SNLC001?format=json');
    expect(hiddenCheck.status).toBe(404);

    // Owner deletes cleanly
    const delPass = await request(app)
      .delete(`/api/v1/passports/${tempId}`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(delPass.status).toBe(200);
    expect(delPass.body.deleted).toBe(true);
  });

  it('handles technician/authority accreditation requests (pending block, platform admin 1-click approve & reject, immediate Tier 2 login)', async () => {
    // 1. Individual technician applies via public endpoint
    const applyRes = await request(app)
      .post('/api/v1/public/access-requests')
      .send({
        applicantType: 'INDIVIDUAL',
        fullName: 'Lukas Meyer',
        organizationName: 'Independent EV & LMT Repair',
        email: 'lukas.tech@example.de',
        password: 'TechPassword!2027',
        requestedRole: 'LEGITIMATE_INTEREST',
        countryCode: 'DE',
        accreditationRef: 'DE-HWK-99102',
        notes: 'Certified HV Level 3 technician',
      });
    expect(applyRes.status).toBe(201);
    expect(applyRes.body.status).toBe('PENDING');
    const reqId = applyRes.body.requestId as string;

    // 2. Applicant CANNOT log in before Platform Admin approval
    const preLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lukas.tech@example.de', password: 'TechPassword!2027' });
    expect(preLogin.status).toBe(401);

    // 3. Regular customer TENANT_ADMIN (Tenant B) is blocked with 403 from reviewing access requests
    const tenantBList = await request(app)
      .get('/api/v1/platform/access-requests')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(tenantBList.status).toBe(403);

    // 4. Platform Admin lists & approves in 1 click
    const adminList = await request(app)
      .get('/api/v1/platform/access-requests')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.requests.some((r: { id: string }) => r.id === reqId)).toBe(true);

    const approveRes = await request(app)
      .post(`/api/v1/platform/access-requests/${reqId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('APPROVED');
    expect(approveRes.body.userCreated).toBe(true);

    // 5. Approved technician logs in immediately with chosen password & unlocks Tier 2 fields on GS1 passport
    const postLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lukas.tech@example.de', password: 'TechPassword!2027' });
    expect(postLogin.status).toBe(200);
    expect(postLogin.body.user.accessTier).toBe('LEGITIMATE_INTEREST');

    const tier2Gs1 = await request(app)
      .get(`${DEMO_GS1}?format=json`)
      .set('Authorization', `Bearer ${postLogin.body.token}`);
    expect(tier2Gs1.status).toBe(200);
    expect(tier2Gs1.body.accessTierGranted).toBe('LEGITIMATE_INTEREST');
  });
});
