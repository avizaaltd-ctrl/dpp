import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '../domain/rbac.js';

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth?.authenticated || !req.auth.role) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
      return;
    }

    if (!roles.includes(req.auth.role)) {
      res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: `Role '${req.auth.role}' is not permitted to access this endpoint.`,
      });
      return;
    }

    next();
  };
}

/**
 * Enforces strict multi-tenant isolation: caller must be authenticated AND bound to a tenant_id.
 * Also blocks any attempt to spoof tenant_id via request body or query params.
 */
export function requireTenantIsolation(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth?.authenticated || !req.auth.tenantId) {
    res.status(403).json({
      error: 'TENANT_SCOPE_REQUIRED',
      message: 'A tenant-scoped organization account is required for this operation.',
    });
    return;
  }

  const queryTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : null;
  const bodyTenant =
    req.body && typeof req.body === 'object' && typeof req.body.tenantId === 'string'
      ? req.body.tenantId
      : null;

  if ((queryTenant && queryTenant !== req.auth.tenantId) || (bodyTenant && bodyTenant !== req.auth.tenantId)) {
    res.status(403).json({
      error: 'CROSS_TENANT_FORBIDDEN',
      message: 'Cross-tenant access is strictly prohibited.',
    });
    return;
  }

  next();
}
