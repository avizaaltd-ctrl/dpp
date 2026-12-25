import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import { DATA_POINT_CATALOG, validateBatteryScope } from '../domain/catalog.js';
import {
  generateComplianceGapReport,
  type ComplianceGapReport,
} from '../domain/gapReport.js';
import { authenticateRequired } from '../middleware/auth.js';
import { requireRoles, requireTenantIsolation } from '../middleware/rbac.js';
import {
  renderGapReportCsv,
  renderGapReportPdf,
} from '../services/gapReportExport.js';
import { validateGs1Segments } from '../services/qrService.js';

const FieldInputSchema = z.object({
  pointNumber: z.number().int().min(1).max(72),
  fieldKey: z.string().min(1).max(100).optional(),
  value: z.unknown(),
  unit: z.string().max(32).nullable().optional(),
  documentUrl: z.string().url().max(1024).nullable().optional(),
  integritySha256: z.string().max(64).nullable().optional(),
  accessTier: z.enum(['PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES']).optional(),
  source: z.enum(['MANUAL', 'LLM_EXTRACTED', 'BMS_SYNC']).optional(),
});

const CreatePassportSchema = z.object({
  gtin: z.string().min(8).max(14),
  modelCode: z.string().min(1).max(120),
  modelName: z.string().min(1).max(255),
  batteryCategory: z.string().min(1),
  capacityKwh: z.number(),
  isRechargeable: z.boolean().default(true),
  isStationaryBess: z.boolean().default(false),
  hasBms: z.boolean().default(true),
  batchLot: z.string().min(1).max(64),
  serialNumber: z.string().min(1).max(64),
  batteryStatus: z
    .enum(['original', 'repurposed', 'reused', 'remanufactured', 'waste'])
    .default('original'),
  isPublished: z.boolean().default(true),
  fields: z.array(FieldInputSchema).default([]),
});

const UpsertFieldsSchema = z.object({
  fields: z.array(FieldInputSchema).min(1),
});

export function createPassportsRouter(passportRepo: PassportRepository, env: AppEnv): Router {
  const router = Router();

  // Public regulatory catalog reference (71 regulated + 1 voluntary data points)
  router.get('/catalog', (_req, res) => {
    res.json({
      baseline: 'Regulation (EU) 2023/1542 — Guidance Document v5 (23 Dec 2026)',
      totalCount: DATA_POINT_CATALOG.length,
      dataPoints: DATA_POINT_CATALOG,
    });
  });

  // Public published demo index for landing page navigation (metadata only — zero restricted fields)
  router.get('/public/passports', async (_req, res, next) => {
    try {
      const demos = await passportRepo.listPublishedDemos(12);
      res.json({
        passports: demos.map((p) => ({
          gtin: p.gtin,
          batchLot: p.batchLot,
          serialNumber: p.serialNumber,
          modelName: p.modelName,
          modelCode: p.modelCode,
          batteryCategory: p.batteryCategory,
          capacityKwh: p.capacityKwh,
          hasBms: p.hasBms,
          batteryStatus: p.batteryStatus,
          gs1Path: `/01/${p.gtin}/10/${p.batchLot}/21/${p.serialNumber}`,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // Tenant-scoped passport list
  router.get(
    '/passports',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const passports = await passportRepo.listByTenant(req.auth.tenantId!);
        res.json({ passports });
      } catch (err) {
        next(err);
      }
    },
  );

  // Create tenant-scoped passport (enforces EU regulatory scope)
  router.post(
    '/passports',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = CreatePassportSchema.parse(req.body);
        const scopeCheck = validateBatteryScope(body.batteryCategory, body.capacityKwh);
        if (!scopeCheck.valid) {
          res.status(422).json({
            error: 'OUT_OF_REGULATORY_SCOPE',
            message: scopeCheck.reason,
          });
          return;
        }

        const gs1Check = validateGs1Segments(body.gtin, body.batchLot, body.serialNumber);
        if (!gs1Check.valid) {
          res.status(400).json({ error: 'INVALID_GS1_SEGMENTS', message: gs1Check.message });
          return;
        }

        const created = await passportRepo.createPassportWithFields({
          tenantId: req.auth.tenantId!,
          actorUserId: req.auth.userId,
          gtin: body.gtin,
          modelCode: body.modelCode,
          modelName: body.modelName,
          batteryCategory: scopeCheck.category,
          capacityKwh: body.capacityKwh,
          isRechargeable: body.isRechargeable,
          isStationaryBess: body.isStationaryBess,
          hasBms: body.hasBms,
          batchLot: body.batchLot,
          serialNumber: body.serialNumber,
          batteryStatus: body.batteryStatus,
          isPublished: body.isPublished,
          fields: body.fields,
        });

        await passportRepo.recordAuditLog({
          tenantId: req.auth.tenantId!,
          passportId: created.id,
          actorUserId: req.auth.userId,
          actorTier: req.auth.accessTier,
          action: 'PASSPORT_CREATED',
          metadata: { gtin: created.gtin, batchLot: created.batchLot, serialNumber: created.serialNumber },
        });

        res.status(201).json({ passport: created });
      } catch (err) {
        next(err);
      }
    },
  );

  // Get tenant-scoped passport detail
  router.get(
    '/passports/:id',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const passportId = String(req.params.id);
        const passport = await passportRepo.findByIdForTenant(req.auth.tenantId!, passportId);
        if (!passport) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Battery passport not found.' });
          return;
        }
        const fields = await passportRepo.getAllFieldsForTenant(req.auth.tenantId!, passport.id);
        res.json({ passport, fields });
      } catch (err) {
        next(err);
      }
    },
  );

  // Upsert data point values for tenant-scoped passport
  router.put(
    '/passports/:id/fields',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const passportId = String(req.params.id);
        const body = UpsertFieldsSchema.parse(req.body);
        await passportRepo.upsertFieldsForTenant(
          req.auth.tenantId!,
          passportId,
          req.auth.userId,
          body.fields,
        );

        await passportRepo.recordAuditLog({
          tenantId: req.auth.tenantId!,
          passportId,
          actorUserId: req.auth.userId,
          actorTier: req.auth.accessTier,
          action: 'PASSPORT_FIELDS_UPDATED',
          metadata: { pointsUpdated: body.fields.map((f) => f.pointNumber) },
        });

        const fields = await passportRepo.getAllFieldsForTenant(req.auth.tenantId!, passportId);
        res.json({ passportId, fields });
      } catch (err) {
        next(err);
      }
    },
  );

  // Compliance Gap Report for a persisted passport
  router.get(
    '/passports/:id/gap-report',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES'),
    async (req, res, next) => {
      try {
        const passportId = String(req.params.id);
        const passport =
          req.auth.role === 'AUTHORITIES'
            ? await passportRepo.findPublishedById(passportId)
            : await passportRepo.findByIdForTenant(req.auth.tenantId!, passportId);

        if (!passport) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Battery passport not found.' });
          return;
        }

        const fields = await passportRepo.getAllFieldsForTenant(passport.tenantId, passport.id);
        const gapReport = generateComplianceGapReport({
          batteryCategory: passport.batteryCategory,
          hasBms: passport.hasBms,
          isRechargeable: passport.isRechargeable,
          isStationaryBess: passport.isStationaryBess,
          fields,
        });

        res.json({
          passportId: passport.id,
          uniqueIdentifier: passport.uniqueIdentifier,
          gapReport,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // Export branded Compliance Gap Report (PDF or CSV) for a persisted passport
  router.get(
    '/passports/:id/gap-report/export',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES'),
    async (req, res, next) => {
      try {
        const passportId = String(req.params.id);
        const passport =
          req.auth.role === 'AUTHORITIES'
            ? await passportRepo.findPublishedById(passportId)
            : await passportRepo.findByIdForTenant(req.auth.tenantId!, passportId);

        if (!passport) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Battery passport not found.' });
          return;
        }

        const fields = await passportRepo.getAllFieldsForTenant(passport.tenantId, passport.id);
        const gapReport = generateComplianceGapReport({
          batteryCategory: passport.batteryCategory,
          hasBms: passport.hasBms,
          isRechargeable: passport.isRechargeable,
          isStationaryBess: passport.isStationaryBess,
          fields,
        });

        const format = String(req.query.format ?? 'pdf').toLowerCase();
        const safeSlug = passport.modelCode.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 48);
        const meta = {
          reportTitle: `EU Battery Readiness Audit — ${passport.modelName}`,
          organizationName: req.auth.organizationName ?? 'Avizaa DPP Operator',
          modelName: passport.modelName,
          uniqueIdentifier: passport.uniqueIdentifier,
          gs1Path: `/01/${passport.gtin}/10/${passport.batchLot}/21/${passport.serialNumber}`,
        };

        if (format === 'csv') {
          const csv = renderGapReportCsv(gapReport, meta);
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="avizaa-gap-report-${safeSlug}.csv"`,
          );
          res.send(csv);
          return;
        }

        const pdfBuffer = await renderGapReportPdf(gapReport, meta);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="avizaa-gap-report-${safeSlug}.pdf"`,
        );
        res.send(pdfBuffer);
      } catch (err) {
        next(err);
      }
    },
  );

  // Export branded Compliance Gap Report (PDF or CSV) from a preliminary/extracted report payload
  const ExportDraftReportSchema = z.object({
    title: z.string().min(1).max(160).default('EU Battery Readiness Audit (Preliminary)'),
    gapReport: z.record(z.string(), z.unknown()),
  });

  router.post(
    '/gap-report/export',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR', 'AUTHORITIES'),
    async (req, res, next) => {
      try {
        const body = ExportDraftReportSchema.parse(req.body);
        const gapReport = body.gapReport as unknown as ComplianceGapReport;
        if (!gapReport?.summary || !Array.isArray(gapReport.missingMandatory)) {
          res.status(400).json({
            error: 'INVALID_GAP_REPORT',
            message: 'Request body must include a valid ComplianceGapReport payload.',
          });
          return;
        }

        const format = String(req.query.format ?? 'pdf').toLowerCase();
        const meta = {
          reportTitle: body.title,
          organizationName: req.auth.organizationName ?? 'Avizaa DPP Operator',
        };

        if (format === 'csv') {
          const csv = renderGapReportCsv(gapReport, meta);
          res.setHeader('Content-Type', 'text/csv; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            'attachment; filename="avizaa-gap-report-preliminary.csv"',
          );
          res.send(csv);
          return;
        }

        const pdfBuffer = await renderGapReportPdf(gapReport, meta);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="avizaa-gap-report-preliminary.pdf"',
        );
        res.send(pdfBuffer);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
