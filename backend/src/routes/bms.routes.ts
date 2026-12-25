import { Router } from 'express';
import type { AppEnv } from '../config/env.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import { generateComplianceGapReport } from '../domain/gapReport.js';
import { authenticateRequired } from '../middleware/auth.js';
import { requireRoles, requireTenantIsolation } from '../middleware/rbac.js';
import {
  BmsTelemetryPayloadSchema,
  mapBmsTelemetryToFields,
} from '../services/bmsTelemetryService.js';

export function createBmsRouter(passportRepo: PassportRepository, env: AppEnv): Router {
  const router = Router();

  /**
   * Authenticated BMS Telemetry Ingestion Webhook / API.
   * Pushes live State of Health (Points 61–66), battery status (67), and in-use telemetry (68–71)
   * strictly within the authenticated tenant's isolation boundary.
   */
  router.post(
    '/bms/telemetry',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const payload = BmsTelemetryPayloadSchema.parse(req.body);
        const fields = mapBmsTelemetryToFields(payload);

        if (fields.length === 0) {
          res.status(400).json({
            error: 'EMPTY_TELEMETRY',
            message: 'Provide at least one BMS State of Health or usage telemetry parameter (Points 51–71).',
          });
          return;
        }

        const tenantId = req.auth.tenantId!;
        const passport = payload.passportId
          ? await passportRepo.findByIdForTenant(tenantId, payload.passportId)
          : await passportRepo.findByGs1ForTenant(
              tenantId,
              payload.gtin!,
              payload.batchLot!,
              payload.serialNumber!,
            );

        if (!passport) {
          res.status(404).json({
            error: 'NOT_FOUND',
            message: 'Battery passport not found for this tenant.',
          });
          return;
        }

        await passportRepo.upsertFieldsForTenant(tenantId, passport.id, req.auth.userId, fields);

        if (payload.batteryStatus) {
          await passportRepo.updateBatteryStatusForTenant(
            tenantId,
            passport.id,
            payload.batteryStatus,
          );
        }

        const updatedPoints = fields.map((f) => f.pointNumber).sort((a, b) => a - b);
        const recordedAt = new Date().toISOString();

        await passportRepo.recordAuditLog({
          tenantId,
          passportId: passport.id,
          actorUserId: req.auth.userId,
          actorTier: req.auth.accessTier,
          action: 'BMS_TELEMETRY_INGESTED',
          metadata: {
            updatedPoints,
            batteryStatus: payload.batteryStatus ?? passport.batteryStatus,
            recordedAt,
          },
        });

        const allFields = await passportRepo.getAllFieldsForTenant(tenantId, passport.id);
        const gapReport = generateComplianceGapReport({
          batteryCategory: passport.batteryCategory,
          hasBms: passport.hasBms,
          isRechargeable: passport.isRechargeable,
          isStationaryBess: passport.isStationaryBess,
          fields: allFields,
        });

        res.json({
          passportId: passport.id,
          uniqueIdentifier: passport.uniqueIdentifier,
          gs1Path: `/01/${passport.gtin}/10/${passport.batchLot}/21/${passport.serialNumber}`,
          source: 'BMS_SYNC',
          accessTierEnforced: 'LEGITIMATE_INTEREST',
          updatedPoints,
          recordedAt,
          gapReport,
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
