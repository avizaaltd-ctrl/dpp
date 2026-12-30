import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { AppEnv } from '../config/env.js';
import type { DbClient } from '../db/connection.js';
import type { AccessTier } from '../domain/catalog.js';
import {
  isPlatformAdminEmail,
  PUBLIC_AUTH_CONTEXT,
  type AuthContext,
  type UserRole,
} from '../domain/rbac.js';

declare global {
  namespace Express {
    interface Request {
      auth: AuthContext;
    }
  }
}

export interface JwtClaims {
  sub: string;
  tenantId: string | null;
  role: UserRole;
  accessTier: AccessTier;
  email: string;
  organizationName: string;
}

export function signAccessToken(claims: JwtClaims, env: AppEnv): string {
  return jwt.sign(claims, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function parseBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function parseApiKey(req: Request): string | null {
  const xKey = req.headers['x-api-key'];
  if (typeof xKey === 'string' && xKey.trim().startsWith('avz_live_')) {
    return xKey.trim();
  }
  const bearer = parseBearerToken(req);
  if (bearer && bearer.startsWith('avz_live_')) {
    return bearer;
  }
  return null;
}

/**
 * Resolves permanent Tenant API Keys (`X-API-Key: avz_live_...` or `Authorization: Bearer avz_live_...`)
 * for headless ERP / MES / BMS integrations scoped strictly to the key's owning tenant.
 */
export function attachApiKeyAuth(db: DbClient) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawKey = parseApiKey(req);
    if (!rawKey) {
      next();
      return;
    }

    try {
      const hash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const row = await db('tenant_api_keys as k')
        .join('tenants as t', 't.id', 'k.tenant_id')
        .where('k.key_hash', hash)
        .whereNull('k.revoked_at')
        .first(
          'k.id as key_id',
          'k.tenant_id',
          'k.label',
          't.name as tenant_name',
          't.contact_email',
          't.status as tenant_status',
        );

      if (!row || row.tenant_status !== 'ACTIVE') {
        res.status(401).json({
          error: 'INVALID_API_KEY',
          message: 'API key is invalid, revoked, or belongs to an inactive workspace.',
        });
        return;
      }

      await db('tenant_api_keys')
        .where({ id: row.key_id })
        .update({ last_used_at: db.fn.now() });

      req.auth = {
        authenticated: true,
        userId: null,
        tenantId: String(row.tenant_id),
        role: 'TENANT_EDITOR',
        accessTier: 'LEGITIMATE_INTEREST',
        email: String(row.contact_email),
        organizationName: String(row.tenant_name),
        isPlatformAdmin: false,
        authMethod: 'API_KEY',
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Optional authentication middleware (used on public GS1 Digital Link & Repair Chat routes).
 * Never throws on missing token; ALWAYS defaults unauthenticated callers to PUBLIC tier.
 */
export function authenticateOptional(env: AppEnv) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.auth?.authenticated && req.auth.authMethod === 'API_KEY') {
      next();
      return;
    }

    const token = parseBearerToken(req);
    if (!token) {
      req.auth = { ...PUBLIC_AUTH_CONTEXT };
      next();
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as JwtClaims;
      const isPlatformAdmin =
        decoded.role === 'PLATFORM_ADMIN' ||
        isPlatformAdminEmail(decoded.email, env.PLATFORM_ADMIN_EMAILS);
      req.auth = {
        authenticated: true,
        userId: decoded.sub,
        tenantId: decoded.tenantId ?? null,
        role: decoded.role,
        accessTier: decoded.accessTier,
        email: decoded.email,
        organizationName: decoded.organizationName,
        isPlatformAdmin,
        authMethod: 'JWT',
      };
      next();
    } catch {
      res.status(401).json({
        error: 'INVALID_TOKEN',
        message: 'Invalid or expired Bearer token.',
      });
    }
  };
}

/**
 * Mandatory authentication middleware for protected REST endpoints.
 */
export function authenticateRequired(env: AppEnv) {
  const optional = authenticateOptional(env);
  return (req: Request, res: Response, next: NextFunction): void => {
    optional(req, res, () => {
      if (!req.auth?.authenticated) {
        res.status(401).json({
          error: 'UNAUTHORIZED',
          message: 'Authentication required for this resource.',
        });
        return;
      }
      next();
    });
  };
}
