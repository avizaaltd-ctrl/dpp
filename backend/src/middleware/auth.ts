import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { AppEnv } from '../config/env.js';
import type { AccessTier } from '../domain/catalog.js';
import {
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

/**
 * Optional authentication middleware (used on public GS1 Digital Link & Repair Chat routes).
 * Never throws on missing token; ALWAYS defaults unauthenticated callers to PUBLIC tier.
 */
export function authenticateOptional(env: AppEnv) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = parseBearerToken(req);
    if (!token) {
      req.auth = { ...PUBLIC_AUTH_CONTEXT };
      next();
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as JwtClaims;
      req.auth = {
        authenticated: true,
        userId: decoded.sub,
        tenantId: decoded.tenantId ?? null,
        role: decoded.role,
        accessTier: decoded.accessTier,
        email: decoded.email,
        organizationName: decoded.organizationName,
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
