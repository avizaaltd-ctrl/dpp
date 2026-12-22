import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import { validateBatteryScope } from '../domain/catalog.js';
import { authenticateRequired } from '../middleware/auth.js';
import { requireRoles, requireTenantIsolation } from '../middleware/rbac.js';
import { LlmNotConfiguredError, type ExternalLlmClient } from '../services/llmClient.js';
import { extractPassportFromPdf } from '../services/pdfExtractor.js';

const ExtractMetaSchema = z.object({
  batteryCategory: z.string().default('LMT'),
  capacityKwh: z.coerce.number().default(1.0),
  hasBms: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(true),
  isRechargeable: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(true),
  isStationaryBess: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true' || v === '1')
    .default(false),
  passportId: z.string().uuid().optional(),
  datasheetText: z.string().max(30000).optional(),
});

export function createExtractionRouter(
  passportRepo: PassportRepository,
  llmClient: ExternalLlmClient,
  env: AppEnv,
): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.MAX_PDF_UPLOAD_MB * 1024 * 1024 },
  });

  router.post(
    '/extract/pdf',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    upload.single('file'),
    async (req, res, next) => {
      try {
        const meta = ExtractMetaSchema.parse(req.body ?? {});
        const scope = validateBatteryScope(meta.batteryCategory, meta.capacityKwh);
        if (!scope.valid) {
          res.status(422).json({
            error: 'OUT_OF_REGULATORY_SCOPE',
            message: scope.reason,
          });
          return;
        }

        if (meta.passportId) {
          const owned = await passportRepo.findByIdForTenant(req.auth.tenantId!, meta.passportId);
          if (!owned) {
            res.status(404).json({
              error: 'NOT_FOUND',
              message: 'Target battery passport not found for this tenant.',
            });
            return;
          }
        }

        if (!req.file && !meta.datasheetText) {
          res.status(400).json({
            error: 'MISSING_DOCUMENT',
            message: 'Upload a PDF datasheet under multipart field "file" (or provide "datasheetText").',
          });
          return;
        }

        const originalFilename = req.file?.originalname ?? 'inline-datasheet.txt';

        if (!llmClient.isConfigured()) {
          const notConfigured = new LlmNotConfiguredError();
          await passportRepo.recordExtractionJob({
            tenantId: req.auth.tenantId!,
            passportId: meta.passportId ?? null,
            originalFilename,
            llmModel: llmClient.model,
            status: 'FAILED',
            errorMessage: notConfigured.message,
            createdBy: req.auth.userId,
          });
          res.status(503).json({
            error: notConfigured.code,
            message: notConfigured.message,
          });
          return;
        }

        try {
          const result = await extractPassportFromPdf({
            pdfBuffer: req.file?.buffer,
            rawTextOverride: req.file ? undefined : meta.datasheetText,
            batteryCategory: scope.category,
            hasBms: meta.hasBms,
            isRechargeable: meta.isRechargeable,
            isStationaryBess: meta.isStationaryBess,
            llmClient,
          });

          const jobId = await passportRepo.recordExtractionJob({
            tenantId: req.auth.tenantId!,
            passportId: meta.passportId ?? null,
            originalFilename,
            llmModel: result.llmModel,
            status: 'COMPLETED',
            extractedPayload: result.extractedFields,
            gapReport: result.gapReport,
            createdBy: req.auth.userId,
          });

          res.json({
            jobId,
            ...result,
          });
        } catch (extractErr) {
          const errMsg = extractErr instanceof Error ? extractErr.message : 'Extraction failed';
          await passportRepo.recordExtractionJob({
            tenantId: req.auth.tenantId!,
            passportId: meta.passportId ?? null,
            originalFilename,
            llmModel: llmClient.model,
            status: 'FAILED',
            errorMessage: errMsg,
            createdBy: req.auth.userId,
          });
          if (extractErr instanceof LlmNotConfiguredError) {
            res.status(503).json({
              error: extractErr.code,
              message: extractErr.message,
            });
            return;
          }
          res.status(502).json({
            error: 'EXTRACTION_FAILED',
            message: errMsg,
          });
        }
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
