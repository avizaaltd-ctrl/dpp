import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import type { DbClient } from '../db/connection.js';
import type { PassportRepository } from '../db/repositories/passportRepository.js';
import type { UserRepository } from '../db/repositories/userRepository.js';
import { authenticateRequired } from '../middleware/auth.js';
import { requireRoles, requireTenantIsolation } from '../middleware/rbac.js';
import { buildGs1DigitalLinkUrl } from '../services/qrService.js';

const TenantSettingsPatchSchema = z.object({
  name: z.string().min(2).max(200).optional(),
  eoriNumber: z.string().max(64).nullable().optional(),
  brandLogoUrl: z.string().url().max(512).or(z.literal('')).nullable().optional(),
  brandAccentHex: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Accent color must be a 6-digit hex code like #0066FF')
    .or(z.literal(''))
    .nullable()
    .optional(),
  supportEmail: z.string().email().max(255).or(z.literal('')).nullable().optional(),
  websiteUrl: z.string().url().max(512).or(z.literal('')).nullable().optional(),
});

const CreateApiKeySchema = z.object({
  label: z.string().min(2).max(120),
});

const CreateTeamMemberSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  role: z.enum(['TENANT_ADMIN', 'TENANT_EDITOR']).default('TENANT_EDITOR'),
});

const PatchPassportSchema = z.object({
  isPublished: z.boolean().optional(),
  batteryStatus: z.enum(['original', 'repurposed', 'reused', 'remanufactured', 'waste']).optional(),
  modelName: z.string().min(1).max(255).optional(),
});

const PatchLeadSchema = z.object({
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'ARCHIVED']),
});

const PatchPlatformTenantSchema = z.object({
  planTier: z.enum(['PILOT', 'STARTER', 'PRO', 'ENTERPRISE']).optional(),
  passportQuota: z.number().int().min(1).max(1000000).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

const SubmitAccessRequestSchema = z.object({
  applicantType: z.enum(['INDIVIDUAL', 'ORGANIZATION']).default('INDIVIDUAL'),
  fullName: z.string().min(2).max(160),
  organizationName: z.string().max(200).optional().default(''),
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  requestedRole: z.enum(['LEGITIMATE_INTEREST', 'AUTHORITIES']).default('LEGITIMATE_INTEREST'),
  countryCode: z.string().max(8).optional().default(''),
  accreditationRef: z.string().min(2).max(255),
  notes: z.string().max(2000).optional().default(''),
});

const ReviewAccessRequestSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

const PLAN_DEFAULT_QUOTAS: Record<string, number> = {
  PILOT: 10,
  STARTER: 1000,
  PRO: 10000,
  ENTERPRISE: 1000000,
};

function escapeCsv(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function createPlatformAndTenantRouter(
  db: DbClient,
  userRepo: UserRepository,
  passportRepo: PassportRepository,
  env: AppEnv,
): Router {
  const router = Router();

  // =========================================================================
  // 1. Customer Tenant Workspace Settings & White-Label Branding
  // =========================================================================
  router.get(
    '/tenant/settings',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const tenantId = req.auth.tenantId!;
        const tenant = await db('tenants').where({ id: tenantId }).first();
        if (!tenant) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Workspace not found.' });
          return;
        }
        const countRow = await db('battery_passports')
          .where({ tenant_id: tenantId })
          .count<{ cnt: number }>('id as cnt')
          .first();
        const modelCountRow = await db('battery_models')
          .where({ tenant_id: tenantId })
          .count<{ cnt: number }>('id as cnt')
          .first();

        res.json({
          tenant: {
            id: String(tenant.id),
            slug: String(tenant.slug),
            name: String(tenant.name),
            eoriNumber: tenant.eori_number ? String(tenant.eori_number) : null,
            contactEmail: String(tenant.contact_email),
            status: String(tenant.status),
            planTier: String(tenant.plan_tier ?? 'PILOT'),
            passportQuota: Number(tenant.passport_quota ?? 10),
            passportCount: Number(countRow?.cnt ?? 0),
            modelCount: Number(modelCountRow?.cnt ?? 0),
            brandLogoUrl: tenant.brand_logo_url ? String(tenant.brand_logo_url) : null,
            brandAccentHex: tenant.brand_accent_hex ? String(tenant.brand_accent_hex) : null,
            supportEmail: tenant.support_email ? String(tenant.support_email) : null,
            websiteUrl: tenant.website_url ? String(tenant.website_url) : null,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/tenant/settings',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = TenantSettingsPatchSchema.parse(req.body);
        const tenantId = req.auth.tenantId!;
        const update: Record<string, unknown> = { updated_at: db.fn.now() };
        if (body.name !== undefined) update.name = body.name.trim();
        if (body.eoriNumber !== undefined) update.eori_number = body.eoriNumber?.trim() || null;
        if (body.brandLogoUrl !== undefined) update.brand_logo_url = body.brandLogoUrl?.trim() || null;
        if (body.brandAccentHex !== undefined) update.brand_accent_hex = body.brandAccentHex?.trim() || null;
        if (body.supportEmail !== undefined) update.support_email = body.supportEmail?.trim().toLowerCase() || null;
        if (body.websiteUrl !== undefined) update.website_url = body.websiteUrl?.trim() || null;

        await db('tenants').where({ id: tenantId }).update(update);
        const tenant = await db('tenants').where({ id: tenantId }).first();
        res.json({
          tenant: {
            id: String(tenant.id),
            slug: String(tenant.slug),
            name: String(tenant.name),
            eoriNumber: tenant.eori_number ? String(tenant.eori_number) : null,
            contactEmail: String(tenant.contact_email),
            status: String(tenant.status),
            planTier: String(tenant.plan_tier ?? 'PILOT'),
            passportQuota: Number(tenant.passport_quota ?? 10),
            brandLogoUrl: tenant.brand_logo_url ? String(tenant.brand_logo_url) : null,
            brandAccentHex: tenant.brand_accent_hex ? String(tenant.brand_accent_hex) : null,
            supportEmail: tenant.support_email ? String(tenant.support_email) : null,
            websiteUrl: tenant.website_url ? String(tenant.website_url) : null,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 2. Battery Models Overview (Model Master Data -> Serialized Units)
  // =========================================================================
  router.get(
    '/tenant/models',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const tenantId = req.auth.tenantId!;
        const models = await db('battery_models as m')
          .leftJoin('battery_passports as p', 'p.model_id', 'm.id')
          .where('m.tenant_id', tenantId)
          .groupBy('m.id')
          .orderBy('m.created_at', 'desc')
          .select(
            'm.id',
            'm.gtin',
            'm.model_code',
            'm.model_name',
            'm.battery_category',
            'm.capacity_kwh',
            'm.has_bms',
            'm.created_at',
            db.raw('COUNT(p.id) as unit_count'),
            db.raw('SUM(CASE WHEN p.is_published = 1 THEN 1 ELSE 0 END) as published_count'),
            db.raw('MIN(p.id) as sample_passport_id'),
          );

        res.json({
          models: models.map((m: Record<string, unknown>) => ({
            id: String(m.id),
            gtin: String(m.gtin),
            modelCode: String(m.model_code),
            modelName: String(m.model_name),
            batteryCategory: String(m.battery_category),
            capacityKwh: Number(m.capacity_kwh),
            hasBms: Boolean(Number(m.has_bms)),
            unitCount: Number(m.unit_count ?? 0),
            publishedCount: Number(m.published_count ?? 0),
            samplePassportId: m.sample_passport_id ? String(m.sample_passport_id) : null,
            createdAt: String(m.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 3. Permanent Tenant API Keys (ERP / MES / BMS Webhook Automation)
  // =========================================================================
  router.get(
    '/tenant/api-keys',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const rows = await db('tenant_api_keys')
          .where({ tenant_id: req.auth.tenantId! })
          .orderBy('created_at', 'desc');
        res.json({
          apiKeys: rows.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            label: String(r.label),
            keyPrefix: String(r.key_prefix),
            scopes: String(r.scopes),
            lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
            revokedAt: r.revoked_at ? String(r.revoked_at) : null,
            createdAt: String(r.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/tenant/api-keys',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = CreateApiKeySchema.parse(req.body);
        const tenantId = req.auth.tenantId!;
        const id = crypto.randomUUID();
        const rawSecret = `avz_live_${crypto.randomBytes(24).toString('hex')}`;
        const keyPrefix = rawSecret.slice(0, 16);
        const keyHash = crypto.createHash('sha256').update(rawSecret).digest('hex');

        await db('tenant_api_keys').insert({
          id,
          tenant_id: tenantId,
          label: body.label.trim(),
          key_prefix: keyPrefix,
          key_hash: keyHash,
          scopes: 'bms:write,passports:write,passports:read',
        });

        res.status(201).json({
          apiKey: {
            id,
            label: body.label.trim(),
            keyPrefix,
            scopes: 'bms:write,passports:write,passports:read',
            plainTextKey: rawSecret,
          },
          warning: 'Copy this API key now — for security it cannot be viewed again.',
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/tenant/api-keys/:id',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const updated = await db('tenant_api_keys')
          .where({ id: req.params.id, tenant_id: req.auth.tenantId! })
          .update({ revoked_at: db.fn.now() });
        if (!updated) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'API key not found.' });
          return;
        }
        res.json({ revoked: true, id: req.params.id });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 4. Tenant Team Management
  // =========================================================================
  router.get(
    '/tenant/team',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const rows = await db('users')
          .where({ tenant_id: req.auth.tenantId! })
          .orderBy('created_at', 'asc');
        res.json({
          members: rows.map((u: Record<string, unknown>) => ({
            id: String(u.id),
            email: String(u.email),
            role: String(u.role),
            accessTier: String(u.access_tier),
            createdAt: String(u.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/tenant/team',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = CreateTeamMemberSchema.parse(req.body);
        const existing = await userRepo.findByEmail(body.email);
        if (existing) {
          res.status(409).json({ error: 'EMAIL_EXISTS', message: 'A user with this email already exists.' });
          return;
        }
        const tenant = await db('tenants').where({ id: req.auth.tenantId! }).first();
        const created = await userRepo.createUser({
          tenantId: req.auth.tenantId!,
          email: body.email,
          password: body.password,
          role: body.role,
          accessTier: body.role === 'TENANT_ADMIN' ? 'AUTHORITIES' : 'LEGITIMATE_INTEREST',
          organizationName: tenant ? String(tenant.name) : req.auth.organizationName ?? 'Workspace',
        });
        res.status(201).json({
          member: {
            id: created.id,
            email: created.email,
            role: created.role,
            accessTier: created.accessTier,
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 5. Passport Lifecycle (Draft <-> Publish, Delete) & EU Registry Export
  // =========================================================================
  router.get(
    '/passports/registry-export',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const tenantId = req.auth.tenantId!;
        const tenant = await db('tenants').where({ id: tenantId }).first();
        const passports = await passportRepo.listByTenant(tenantId);
        const format = String(req.query.format ?? 'csv').toLowerCase();

        if (format === 'jsonld' || format === 'json') {
          const payload = {
            '@context': ['https://www.w3.org/ns/credentials/v2', 'https://dpp.avizaa.com/contexts/eu-battery-2023-1542.jsonld'],
            standard: 'Regulation (EU) 2023/1542 · EN 18223 / GS1 Digital Link',
            exportedAt: new Date().toISOString(),
            economicOperator: {
              name: tenant ? String(tenant.name) : '',
              eoriNumber: tenant?.eori_number ? String(tenant.eori_number) : null,
            },
            totalPassports: passports.length,
            passports: passports.map((p) => ({
              uniqueIdentifier: p.uniqueIdentifier,
              gs1DigitalLink: buildGs1DigitalLinkUrl(env.APP_BASE_URL, p.gtin, p.batchLot, p.serialNumber),
              gtin: p.gtin,
              batchLot: p.batchLot,
              serialNumber: p.serialNumber,
              modelCode: p.modelCode,
              modelName: p.modelName,
              batteryCategory: p.batteryCategory,
              capacityKwh: p.capacityKwh,
              batteryStatus: p.batteryStatus,
              isPublished: p.isPublished,
              publishedAt: p.publishedAt,
            })),
          };
          res.setHeader('Content-Type', 'application/ld+json; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="avizaa-eu-dpp-registry.jsonld"');
          res.send(JSON.stringify(payload, null, 2));
          return;
        }

        const header = 'uniqueIdentifier,gs1DigitalLink,gtin,batchLot,serialNumber,modelCode,modelName,batteryCategory,capacityKwh,batteryStatus,isPublished,operatorEori';
        const eori = tenant?.eori_number ? String(tenant.eori_number) : '';
        const rows = passports.map((p) =>
          [
            p.uniqueIdentifier,
            buildGs1DigitalLinkUrl(env.APP_BASE_URL, p.gtin, p.batchLot, p.serialNumber),
            p.gtin,
            p.batchLot,
            p.serialNumber,
            p.modelCode,
            p.modelName,
            p.batteryCategory,
            String(p.capacityKwh),
            p.batteryStatus,
            p.isPublished ? 'true' : 'false',
            eori,
          ]
            .map(escapeCsv)
            .join(','),
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="avizaa-eu-dpp-registry.csv"');
        res.send(`${[header, ...rows].join('\r\n')}\r\n`);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/passports/:id',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN', 'TENANT_EDITOR'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const body = PatchPassportSchema.parse(req.body);
        const tenantId = req.auth.tenantId!;
        const passport = await passportRepo.findByIdForTenant(tenantId, String(req.params.id));
        if (!passport) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Passport not found for this workspace.' });
          return;
        }

        const update: Record<string, unknown> = { updated_at: db.fn.now() };
        if (body.isPublished !== undefined) {
          update.is_published = body.isPublished ? 1 : 0;
          update.published_at = body.isPublished ? db.fn.now() : null;
        }
        if (body.batteryStatus !== undefined) {
          update.battery_status = body.batteryStatus;
        }
        await db('battery_passports').where({ id: passport.id, tenant_id: tenantId }).update(update);

        if (body.modelName !== undefined) {
          await db('battery_models')
            .where({ id: passport.modelId, tenant_id: tenantId })
            .update({ model_name: body.modelName.trim(), updated_at: db.fn.now() });
        }

        const updated = await passportRepo.findByIdForTenant(tenantId, passport.id);
        res.json({ passport: updated });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/passports/:id',
    authenticateRequired(env),
    requireRoles('TENANT_ADMIN'),
    requireTenantIsolation,
    async (req, res, next) => {
      try {
        const tenantId = req.auth.tenantId!;
        const deleted = await db('battery_passports')
          .where({ id: String(req.params.id), tenant_id: tenantId })
          .delete();
        if (!deleted) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Passport not found for this workspace.' });
          return;
        }
        res.json({ deleted: true, id: req.params.id });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 6. Platform Owner Console (STRICTLY Avizaa LTD PLATFORM_ADMIN ONLY!)
  // =========================================================================
  router.get(
    '/platform/tenants',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'This resource is restricted to Avizaa platform administrators.',
          });
          return;
        }
        const rows = await db('tenants as t')
          .leftJoin('battery_passports as p', 'p.tenant_id', 't.id')
          .groupBy('t.id')
          .orderBy('t.created_at', 'desc')
          .select(
            't.id',
            't.slug',
            't.name',
            't.eori_number',
            't.contact_email',
            't.status',
            't.plan_tier',
            't.passport_quota',
            't.created_at',
            db.raw('COUNT(p.id) as passport_count'),
          );

        res.json({
          tenants: rows.map((r: Record<string, unknown>) => ({
            id: String(r.id),
            slug: String(r.slug),
            name: String(r.name),
            eoriNumber: r.eori_number ? String(r.eori_number) : null,
            contactEmail: String(r.contact_email),
            status: String(r.status),
            planTier: String(r.plan_tier ?? 'PILOT'),
            passportQuota: Number(r.passport_quota ?? 10),
            passportCount: Number(r.passport_count ?? 0),
            createdAt: String(r.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/platform/tenants/:id',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'This resource is restricted to Avizaa platform administrators.',
          });
          return;
        }
        const body = PatchPlatformTenantSchema.parse(req.body);
        const update: Record<string, unknown> = { updated_at: db.fn.now() };
        if (body.planTier !== undefined) {
          update.plan_tier = body.planTier;
          if (body.passportQuota === undefined) {
            update.passport_quota = PLAN_DEFAULT_QUOTAS[body.planTier] ?? 10;
          }
        }
        if (body.passportQuota !== undefined) update.passport_quota = body.passportQuota;
        if (body.status !== undefined) update.status = body.status;

        const updated = await db('tenants').where({ id: String(req.params.id) }).update(update);
        if (!updated) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Tenant not found.' });
          return;
        }
        const tenant = await db('tenants').where({ id: String(req.params.id) }).first();
        res.json({
          tenant: {
            id: String(tenant.id),
            slug: String(tenant.slug),
            name: String(tenant.name),
            planTier: String(tenant.plan_tier ?? 'PILOT'),
            passportQuota: Number(tenant.passport_quota ?? 10),
            status: String(tenant.status),
          },
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/leads/:id',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'Only Avizaa platform administrators can manage compliance audit leads.',
          });
          return;
        }
        const body = PatchLeadSchema.parse(req.body);
        const updated = await db('compliance_leads')
          .where({ id: String(req.params.id) })
          .update({ status: body.status });
        if (!updated) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Lead not found.' });
          return;
        }
        res.json({ id: req.params.id, status: body.status });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/leads/:id',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'Only Avizaa platform administrators can delete compliance audit leads.',
          });
          return;
        }
        const deleted = await db('compliance_leads').where({ id: String(req.params.id) }).delete();
        if (!deleted) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Lead not found.' });
          return;
        }
        res.json({ deleted: true, id: req.params.id });
      } catch (err) {
        next(err);
      }
    },
  );

  // =========================================================================
  // 7. Technician / Recycler / Authority Tier Access Requests (Apply & Approve)
  // =========================================================================
  router.post('/public/access-requests', async (req, res, next) => {
    try {
      const body = SubmitAccessRequestSchema.parse(req.body);
      const email = body.email.trim().toLowerCase();
      const fullName = body.fullName.trim();
      const orgName =
        body.organizationName.trim() ||
        (body.applicantType === 'INDIVIDUAL'
          ? `${fullName} (Independent Technician)`
          : fullName);
      const countryCode = body.countryCode.trim().toUpperCase();

      const existingUser = await userRepo.findByEmail(email);
      if (existingUser) {
        res.status(409).json({
          error: 'EMAIL_EXISTS',
          message: 'An active account with this email already exists. Please sign in instead.',
        });
        return;
      }

      const existingReq = await db('access_requests').where({ email }).first();
      if (existingReq && String(existingReq.status) === 'PENDING') {
        res.status(409).json({
          error: 'REQUEST_PENDING',
          message: 'An access request for this email is already pending verification.',
        });
        return;
      }

      const passwordHash = await bcrypt.hash(body.password, 10);
      let reqId: string = crypto.randomUUID();
      if (existingReq) {
        reqId = String(existingReq.id);
        await db('access_requests').where({ id: reqId }).update({
          applicant_type: body.applicantType,
          full_name: fullName,
          organization_name: orgName,
          password_hash: passwordHash,
          requested_role: body.requestedRole,
          country_code: countryCode || null,
          accreditation_ref: body.accreditationRef.trim(),
          notes: body.notes.trim() || null,
          status: 'PENDING',
          reviewed_by: null,
          reviewed_at: null,
          created_at: db.fn.now(),
        });
      } else {
        await db('access_requests').insert({
          id: reqId,
          applicant_type: body.applicantType,
          full_name: fullName,
          organization_name: orgName,
          email,
          password_hash: passwordHash,
          requested_role: body.requestedRole,
          country_code: countryCode || null,
          accreditation_ref: body.accreditationRef.trim(),
          notes: body.notes.trim() || null,
          status: 'PENDING',
        });
      }

      res.status(201).json({
        requestId: reqId,
        status: 'PENDING',
        message:
          'Your accreditation request has been submitted. Once approved by Avizaa compliance review, you can sign in immediately with the email and password you chose.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/platform/access-requests',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'Only Avizaa platform administrators can review accreditation requests.',
          });
          return;
        }
        const rows = await db('access_requests')
          .select(
            'id',
            'applicant_type',
            'full_name',
            'organization_name',
            'email',
            'requested_role',
            'country_code',
            'accreditation_ref',
            'notes',
            'status',
            'reviewed_at',
            'created_at',
          )
          .orderByRaw("CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC")
          .limit(200);

        res.json({
          requests: rows.map((r) => ({
            id: String(r.id),
            applicantType: String(r.applicant_type),
            fullName: String(r.full_name),
            organizationName: String(r.organization_name),
            email: String(r.email),
            requestedRole: String(r.requested_role),
            countryCode: r.country_code ? String(r.country_code) : null,
            accreditationRef: r.accreditation_ref ? String(r.accreditation_ref) : '',
            notes: r.notes ? String(r.notes) : '',
            status: String(r.status),
            reviewedAt: r.reviewed_at ? String(r.reviewed_at) : null,
            createdAt: String(r.created_at),
          })),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/platform/access-requests/:id/review',
    authenticateRequired(env),
    async (req, res, next) => {
      try {
        if (!req.auth.isPlatformAdmin) {
          res.status(403).json({
            error: 'PLATFORM_ADMIN_REQUIRED',
            message: 'Only Avizaa platform administrators can review accreditation requests.',
          });
          return;
        }
        const body = ReviewAccessRequestSchema.parse(req.body);
        const reqRow = await db('access_requests').where({ id: String(req.params.id) }).first();
        if (!reqRow) {
          res.status(404).json({ error: 'NOT_FOUND', message: 'Access request not found.' });
          return;
        }

        let userCreated = false;
        if (body.decision === 'APPROVED') {
          const existingUser = await userRepo.findByEmail(String(reqRow.email));
          if (!existingUser) {
            await db('users').insert({
              id: crypto.randomUUID(),
              tenant_id: null,
              email: String(reqRow.email),
              password_hash: String(reqRow.password_hash),
              role: String(reqRow.requested_role),
              access_tier: String(reqRow.requested_role),
              organization_name: String(reqRow.organization_name),
              is_verified: 1,
            });
            userCreated = true;
          }
        }

        await db('access_requests')
          .where({ id: String(req.params.id) })
          .update({
            status: body.decision,
            reviewed_by: req.auth.userId ?? null,
            reviewed_at: db.fn.now(),
          });

        res.json({
          id: String(req.params.id),
          status: body.decision,
          userCreated,
          email: String(reqRow.email),
          requestedRole: String(reqRow.requested_role),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
