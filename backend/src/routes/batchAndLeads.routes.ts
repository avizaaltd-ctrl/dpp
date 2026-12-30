import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { DbClient } from '../db/connection.js';
import type { PassportRepository, UpsertFieldInput } from '../db/repositories/passportRepository.js';
import { validateBatteryScope } from '../domain/catalog.js';
import { authenticateRequired } from '../middleware/auth.js';
import { requireRoles, requireTenantIsolation } from '../middleware/rbac.js';
import {
  buildGs1DigitalLinkUrl,
  generateQrCodeSvg,
  validateGs1Segments,
} from '../services/qrService.js';
import { buildZipArchive, type ZipEntry } from '../services/zipBuilder.js';

const BatchMintSchema = z.object({
  templatePassportId: z.string().uuid().optional(),
  gtin: z.string().min(8).max(14).optional(),
  modelCode: z.string().min(1).max(120).optional(),
  modelName: z.string().min(1).max(255).optional(),
  batteryCategory: z.string().optional(),
  capacityKwh: z.number().positive().optional(),
  isRechargeable: z.boolean().optional(),
  isStationaryBess: z.boolean().optional(),
  hasBms: z.boolean().optional(),
  batteryStatus: z
    .enum(['original', 'repurposed', 'reused', 'remanufactured', 'waste'])
    .default('original'),
  isPublished: z.boolean().default(true),
  // Mode A: CSV text ("batchLot,serialNumber" or one serial per line with defaultBatchLot)
  serialsCsv: z.string().max(100000).optional(),
  defaultBatchLot: z.string().min(1).max(64).optional(),
  // Mode B: Sequential range generator (e.g. prefix="SN2027-", startNumber=1001, count=50)
  batchLot: z.string().min(1).max(64).optional(),
  serialPrefix: z.string().max(48).optional(),
  startNumber: z.number().int().min(0).optional(),
  padWidth: z.number().int().min(1).max(12).default(6),
  count: z.number().int().min(1).max(500).optional(),
});

const BatchQrZipSchema = z.object({
  passportIds: z.array(z.string().uuid()).min(1).max(500).optional(),
  batchLot: z.string().min(1).max(64).optional(),
});

const PublicLeadSchema = z.object({
  fullName: z.string().min(2).max(160),
  companyName: z.string().min(2).max(200),
  workEmail: z.string().email().max(255),
  batteryCategory: z.string().min(2).max(64).default('LMT'),
  annualVolume: z.string().min(1).max(64).default('1,000 - 10,000'),
  planInterest: z.string().min(1).max(64).default('Pro (£499/mo)'),
  notes: z.string().max(2000).optional().default(''),
});

function parseBatchPairs(body: z.infer<typeof BatchMintSchema>): Array<{ batchLot: string; serialNumber: string }> {
  const pairs: Array<{ batchLot: string; serialNumber: string }> = [];

  if (body.serialsCsv && body.serialsCsv.trim().length > 0) {
    const fallbackBatch = (body.defaultBatchLot ?? body.batchLot ?? 'BATCH2027').trim();
    const lines = body.serialsCsv.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const lower = line.toLowerCase();
      if (lower.startsWith('serial') || lower.startsWith('batch')) continue;

      const cols = line.split(/[,;\t]+/).map((s) => s.trim().replace(/^["']|["']$/g, ''));
      if (cols.length >= 2 && cols[0] && cols[1]) {
        pairs.push({ batchLot: cols[0], serialNumber: cols[1] });
      } else if (cols[0]) {
        pairs.push({ batchLot: fallbackBatch, serialNumber: cols[0] });
      }
      if (pairs.length >= 500) break;
    }
  } else if (body.count && body.count > 0) {
    const batch = (body.batchLot ?? body.defaultBatchLot ?? 'BATCH2027').trim();
    const prefix = body.serialPrefix ?? 'SN';
    const start = body.startNumber ?? 1;
    const width = body.padWidth ?? 6;
    for (let i = 0; i < body.count; i++) {
      const num = String(start + i).padStart(width, '0');
      pairs.push({ batchLot: batch, serialNumber: `${prefix}${num}` });
    }
  }

  return pairs;
}

function escapeCsvCell(v: string): string {
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function createBatchAndLeadsRouter(
  db: DbClient,
  passportRepo: PassportRepository,
  env: AppEnv,
): Router {
  const router = Router();

  // 1. Bulk CSV / Sequential Serial Batch Minting
  router.post(
    '/passports/batch-mint',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = BatchMintSchema.parse(req.body);
        const tenantId = req.auth.tenantId!;

        let gtin = body.gtin;
        let modelCode = body.modelCode;
        let modelName = body.modelName;
        let batteryCategory = body.batteryCategory;
        let capacityKwh = body.capacityKwh;
        let isRechargeable = body.isRechargeable ?? true;
        let isStationaryBess = body.isStationaryBess ?? false;
        let hasBms = body.hasBms ?? true;
        let templateFields: UpsertFieldInput[] = [];

        if (body.templatePassportId) {
          const tpl = await passportRepo.findByIdForTenant(tenantId, body.templatePassportId);
          if (!tpl) {
            res.status(404).json({
              error: 'NOT_FOUND',
              message: 'Template passport not found for this tenant.',
            });
            return;
          }
          gtin = gtin ?? tpl.gtin;
          modelCode = modelCode ?? tpl.modelCode;
          modelName = modelName ?? tpl.modelName;
          batteryCategory = batteryCategory ?? tpl.batteryCategory;
          capacityKwh = capacityKwh ?? tpl.capacityKwh;
          isRechargeable = body.isRechargeable ?? tpl.isRechargeable;
          isStationaryBess = body.isStationaryBess ?? tpl.isStationaryBess;
          hasBms = body.hasBms ?? tpl.hasBms;

          const existingFields = await passportRepo.getAllFieldsForTenant(tenantId, tpl.id);
          templateFields = existingFields
            .filter((f) => ![1, 6, 7, 67].includes(f.pointNumber))
            .map((f) => ({
              pointNumber: f.pointNumber,
              fieldKey: f.fieldKey,
              value: f.value,
              unit: f.unit,
              documentUrl: f.documentUrl,
              integritySha256: f.integritySha256,
              accessTier: f.accessTier,
              source: 'MANUAL' as const,
            }));
        }

        if (!gtin || !modelCode || !modelName || !batteryCategory || !capacityKwh) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'Select a templatePassportId or provide gtin, modelCode, modelName, batteryCategory, and capacityKwh.',
          });
          return;
        }

        const scopeCheck = validateBatteryScope(batteryCategory, capacityKwh);
        if (!scopeCheck.valid) {
          res.status(422).json({
            error: 'OUT_OF_REGULATORY_SCOPE',
            message: scopeCheck.reason,
          });
          return;
        }

        const pairs = parseBatchPairs(body);
        if (pairs.length === 0) {
          res.status(400).json({
            error: 'EMPTY_BATCH',
            message: 'Provide serialsCsv lines or a sequential range (batchLot, serialPrefix, startNumber, count).',
          });
          return;
        }

        const minted: Array<{
          id: string;
          gtin: string;
          batchLot: string;
          serialNumber: string;
          gs1Path: string;
          gs1Url: string;
        }> = [];
        const skippedDuplicates: string[] = [];
        const invalidRows: Array<{ row: string; reason: string }> = [];

        for (const pair of pairs) {
          const check = validateGs1Segments(gtin, pair.batchLot, pair.serialNumber);
          if (!check.valid) {
            invalidRows.push({
              row: `${pair.batchLot},${pair.serialNumber}`,
              reason: check.message,
            });
            continue;
          }

          const existing = await passportRepo.findByGs1ForTenant(
            tenantId,
            gtin,
            pair.batchLot,
            pair.serialNumber,
          );
          if (existing) {
            skippedDuplicates.push(`${pair.batchLot}/${pair.serialNumber}`);
            continue;
          }

          const created = await passportRepo.createPassportWithFields({
            tenantId,
            actorUserId: req.auth.userId,
            gtin,
            modelCode,
            modelName,
            batteryCategory: scopeCheck.category,
            capacityKwh,
            isRechargeable,
            isStationaryBess,
            hasBms,
            batchLot: pair.batchLot,
            serialNumber: pair.serialNumber,
            batteryStatus: body.batteryStatus,
            isPublished: body.isPublished,
            fields: templateFields,
          });

          const gs1Path = `/01/${created.gtin}/10/${created.batchLot}/21/${created.serialNumber}`;
          minted.push({
            id: created.id,
            gtin: created.gtin,
            batchLot: created.batchLot,
            serialNumber: created.serialNumber,
            gs1Path,
            gs1Url: buildGs1DigitalLinkUrl(env.APP_BASE_URL, created.gtin, created.batchLot, created.serialNumber),
          });
        }

        await passportRepo.recordAuditLog({
          tenantId,
          passportId: minted[0]?.id ?? null,
          actorUserId: req.auth.userId,
          actorTier: req.auth.accessTier,
          action: 'BATCH_MINTED',
          metadata: {
            gtin,
            createdCount: minted.length,
            skippedCount: skippedDuplicates.length,
            invalidCount: invalidRows.length,
          },
        });

        res.status(201).json({
          modelName,
          gtin,
          createdCount: minted.length,
          skippedCount: skippedDuplicates.length,
          invalidCount: invalidRows.length,
          skippedDuplicates,
          invalidRows,
          passports: minted,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // 2. Download Print-Ready QR Code ZIP + Label Printer Manifest CSV
  router.post(
    '/passports/batch-qr-zip',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = BatchQrZipSchema.parse(req.body);
        const tenantId = req.auth.tenantId!;

        const allTenant = await passportRepo.listByTenant(tenantId);
        const selected = body.passportIds
          ? allTenant.filter((p) => body.passportIds!.includes(p.id))
          : body.batchLot
            ? allTenant.filter((p) => p.batchLot === body.batchLot)
            : allTenant.slice(0, 100);

        if (selected.length === 0) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'No matching tenant passports found for QR ZIP export.',
          });
          return;
        }

        const entries: ZipEntry[] = [];
        const manifestLines = ['modelName,gtin,batchLot,serialNumber,gs1DigitalLink,qrFile'];

        for (const p of selected) {
          const gs1Url = buildGs1DigitalLinkUrl(env.APP_BASE_URL, p.gtin, p.batchLot, p.serialNumber);
          const svg = await generateQrCodeSvg(gs1Url);
          const fileName = `qr/${p.gtin}_${p.batchLot}_${p.serialNumber}.svg`;
          entries.push({ name: fileName, data: svg });
          manifestLines.push(
            [
              escapeCsvCell(p.modelName),
              escapeCsvCell(p.gtin),
              escapeCsvCell(p.batchLot),
              escapeCsvCell(p.serialNumber),
              escapeCsvCell(gs1Url),
              escapeCsvCell(fileName),
            ].join(','),
          );
        }

        entries.unshift({
          name: 'manifest.csv',
          data: `${manifestLines.join('\r\n')}\r\n`,
        });

        const zipBuffer = buildZipArchive(entries);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="avizaa-qr-batch-${selected.length}.zip"`,
        );
        res.send(zipBuffer);
      } catch (err) {
        next(err);
      }
    },
  );

  // 3. Public Commercial Lead Capture (Free Feb 2027 Compliance Gap Audit / Onboarding Request)
  router.post('/public/leads', async (req, res, next) => {
    try {
      const body = PublicLeadSchema.parse(req.body);
      const id = crypto.randomUUID();
      await db('compliance_leads').insert({
        id,
        full_name: body.fullName.trim(),
        company_name: body.companyName.trim(),
        work_email: body.workEmail.trim().toLowerCase(),
        battery_category: body.batteryCategory.trim(),
        annual_volume: body.annualVolume.trim(),
        plan_interest: body.planInterest.trim(),
        notes: body.notes?.trim() || null,
        status: 'NEW',
      });

      res.status(201).json({
        leadId: id,
        status: 'RECEIVED',
        message: 'Thank you! Avizaa compliance onboarding has received your request and will send your EU Feb 2027 Gap Audit within 24 hours.',
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Platform Admin Leads Inbox (STRICTLY Avizaa LTD PLATFORM_ADMIN only — closes multi-tenant GDPR gap)
  router.get(
    '/leads',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'Only Avizaa platform administrators can access compliance audit leads.',
          });
          return;
        }
        const rows = await db('compliance_leads').orderBy('created_at', 'desc').limit(100);
        res.json({
          leads: rows.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            fullName: String(r.full_name),
            companyName: String(r.company_name),
            workEmail: String(r.work_email),
            batteryCategory: String(r.battery_category),
            annualVolume: String(r.annual_volume),
            planInterest: String(r.plan_interest),
            notes: r.notes ? String(r.notes) : '',
            status: String(r.status),
            createdAt: String(r.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
