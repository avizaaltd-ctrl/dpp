import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { AppEnv } from '../config/env.js';
import type { DbClient } from '../db/connection.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import { authenticateOptional } from '../middleware/auth.js';
import {
  buildGs1DigitalLinkUrl,
  generateQrCodePng,
  generateQrCodeSvg,
  validateGs1Segments,
} from '../services/qrService.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createGs1Router(passportRepo: PassportRepository, env: AppEnv, db?: DbClient): Router {
  const router = Router();

  // QR Code Export for GS1 Digital Link: /01/:gtin/10/:batch/21/:serial/qr
  router.get('/01/:gtin/10/:batch/21/:serial/qr', async (req, res, next) => {
    try {
      const { gtin, batch, serial } = req.params;
      const check = validateGs1Segments(gtin, batch, serial);
      if (!check.valid) {
        res.status(400).json({ error: 'INVALID_GS1_LINK', message: check.message });
        return;
      }

      const gs1Url = buildGs1DigitalLinkUrl(env.APP_BASE_URL, gtin, batch, serial);
      const format = String(req.query.format ?? 'svg').toLowerCase();

      if (format === 'png') {
        const size = Number(req.query.size ?? 320);
        const pngBuffer = await generateQrCodePng(gs1Url, Number.isFinite(size) ? size : 320);
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', `inline; filename="dpp-${gtin}-${serial}.png"`);
        res.send(pngBuffer);
        return;
      }

      const svg = await generateQrCodeSvg(gs1Url);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="dpp-${gtin}-${serial}.svg"`);
      res.send(svg);
    } catch (err) {
      next(err);
    }
  });

  // Canonical GS1 Digital Link Resolver: /01/:gtin/10/:batch/21/:serial
  router.get('/01/:gtin/10/:batch/21/:serial', authenticateOptional(env), async (req, res, next) => {
    try {
      const gtin = String(req.params.gtin);
      const batch = String(req.params.batch);
      const serial = String(req.params.serial);
      const check = validateGs1Segments(gtin, batch, serial);
      if (!check.valid) {
        res.status(400).json({ error: 'INVALID_GS1_LINK', message: check.message });
        return;
      }

      const forceJson = String(req.query.format ?? '').toLowerCase() === 'json';
      const acceptsHtml = !forceJson && Boolean(req.accepts(['html', 'json']) === 'html');

      // If a browser requests HTML and the compiled mobile-first frontend SPA exists, serve it
      if (acceptsHtml) {
        const spaIndex = path.resolve(env.FRONTEND_DIST_PATH, 'index.html');
        if (fs.existsSync(spaIndex)) {
          res.sendFile(spaIndex);
          return;
        }
      }

      const passport = await passportRepo.findPublishedByGs1(gtin, batch, serial);
      if (!passport) {
        res.status(404).json({
          error: 'PASSPORT_NOT_FOUND',
          message: 'No published EU Battery Passport found for this GS1 Digital Link.',
        });
        return;
      }

      const includeDormant = String(req.query.includeDormant ?? 'false').toLowerCase() === 'true';
      const fields = await passportRepo.getFieldsForCaller(passport.tenantId, passport.id, req.auth, {
        includeDormant,
      });

      // Record audit entry when elevated tiers inspect restricted passport data
      if (req.auth.authenticated && req.auth.accessTier !== 'PUBLIC') {
        await passportRepo.recordAuditLog({
          tenantId: passport.tenantId,
          passportId: passport.id,
          actorUserId: req.auth.userId,
          actorTier: req.auth.accessTier,
          action: 'GS1_RESTRICTED_READ',
          metadata: { gtin, batch, serial, fieldCount: fields.length },
        });
      }

      const gs1DigitalLink = buildGs1DigitalLinkUrl(env.APP_BASE_URL, gtin, batch, serial);

      // Lightweight HTML fallback when frontend/dist is not yet built
      if (acceptsHtml) {
        const rowsHtml = fields
          .map(
            (f) =>
              `<tr><td>#${f.pointNumber}</td><td>${escapeHtml(f.label)}</td><td>${escapeHtml(
                typeof f.value === 'string' ? f.value : JSON.stringify(f.value),
              )}${f.unit ? ` ${escapeHtml(f.unit)}` : ''}</td><td>${escapeHtml(f.accessTier)}</td></tr>`,
          )
          .join('');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(passport.modelName)} — EU Battery Passport</title>
</head>
<body>
  <main style="font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;">
    <h1>${escapeHtml(passport.modelName)}</h1>
    <p><strong>GS1 Digital Link:</strong> ${escapeHtml(gs1DigitalLink)}</p>
    <p><strong>Category:</strong> ${escapeHtml(passport.batteryCategory)} | <strong>Access Tier:</strong> ${escapeHtml(req.auth.accessTier)}</p>
    <p><a href="${escapeHtml(gs1DigitalLink)}/qr?format=svg">Download QR Code (SVG)</a></p>
    <table border="1" cellpadding="6" cellspacing="0" style="width:100%;border-collapse:collapse;">
      <thead><tr><th>Point</th><th>Attribute</th><th>Value</th><th>Tier</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </main>
</body>
</html>`);
        return;
      }

      let brand: {
        name: string;
        eoriNumber: string | null;
        logoUrl: string | null;
        accentColor: string | null;
        supportEmail: string | null;
        websiteUrl: string | null;
      } | null = null;
      if (db) {
        const tenantRow = await db('tenants').where({ id: passport.tenantId }).first();
        if (tenantRow) {
          brand = {
            name: String(tenantRow.name),
            eoriNumber: tenantRow.eori_number ? String(tenantRow.eori_number) : null,
            logoUrl: tenantRow.brand_logo_url ? String(tenantRow.brand_logo_url) : null,
            accentColor: tenantRow.brand_accent_hex ? String(tenantRow.brand_accent_hex) : null,
            supportEmail: tenantRow.support_email ? String(tenantRow.support_email) : null,
            websiteUrl: tenantRow.website_url ? String(tenantRow.website_url) : null,
          };
        }
      }

      res.json({
        gs1DigitalLink,
        qrCodeUrls: {
          svg: `${gs1DigitalLink}/qr?format=svg`,
          png: `${gs1DigitalLink}/qr?format=png`,
        },
        accessTierGranted: req.auth.accessTier,
        brand,
        passport: {
          id: passport.id,
          uniqueIdentifier: passport.uniqueIdentifier,
          gtin: passport.gtin,
          batchLot: passport.batchLot,
          serialNumber: passport.serialNumber,
          modelCode: passport.modelCode,
          modelName: passport.modelName,
          batteryCategory: passport.batteryCategory,
          capacityKwh: passport.capacityKwh,
          isRechargeable: passport.isRechargeable,
          isStationaryBess: passport.isStationaryBess,
          hasBms: passport.hasBms,
          batteryStatus: passport.batteryStatus,
          publishedAt: passport.publishedAt,
        },
        fields,
        restrictedTiersAvailable: ['LEGITIMATE_INTEREST', 'AUTHORITIES'],
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
