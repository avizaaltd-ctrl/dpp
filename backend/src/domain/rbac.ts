import type { AccessTier } from './catalog.js';

export type UserRole =
  | 'PLATFORM_ADMIN'
  | 'TENANT_ADMIN'
  | 'TENANT_EDITOR'
  | 'LEGITIMATE_INTEREST'
  | 'AUTHORITIES';

export interface AuthContext {
  authenticated: boolean;
  userId: string | null;
  tenantId: string | null;
  role: UserRole | null;
  accessTier: AccessTier;
  email: string | null;
  organizationName: string | null;
  isPlatformAdmin?: boolean;
  authMethod?: 'JWT' | 'API_KEY';
}

export const PUBLIC_AUTH_CONTEXT: AuthContext = {
  authenticated: false,
  userId: null,
  tenantId: null,
  role: null,
  accessTier: 'PUBLIC',
  email: null,
  organizationName: null,
  isPlatformAdmin: false,
};

export function isPlatformAdminEmail(email: string | null | undefined, configuredList: string): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const allowed = configuredList
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(normalized);
}

/**
 * Returns the exact set of access_tier values visible to a caller.
 * Unauthenticated callers are ALWAYS restricted strictly to ['PUBLIC'].
 */
export function allowedTiersForCaller(auth: AuthContext): AccessTier[] {
  if (!auth.authenticated) {
    return ['PUBLIC'];
  }
  switch (auth.accessTier) {
    case 'AUTHORITIES':
      return ['PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITIES'];
    case 'LEGITIMATE_INTEREST':
      return ['PUBLIC', 'LEGITIMATE_INTEREST'];
    case 'PUBLIC':
    default:
      return ['PUBLIC'];
  }
}

export function isTierAllowed(fieldTier: AccessTier, auth: AuthContext): boolean {
  return allowedTiersForCaller(auth).includes(fieldTier);
}

/**
 * Second-layer defense-in-depth serializer guard:
 * Guarantees LEGITIMATE_INTEREST and AUTHORITIES fields can NEVER appear
 * in unauthenticated or under-privileged HTTP/LLM payloads.
 */
export function filterFieldsByAccessTier<T extends { accessTier: AccessTier }>(
  fields: readonly T[],
  auth: AuthContext,
): T[] {
  const allowed = new Set(allowedTiersForCaller(auth));
  return fields.filter((field) => {
    if (!auth.authenticated && field.accessTier !== 'PUBLIC') {
      return false;
    }
    return allowed.has(field.accessTier);
  });
}

export function canManageTenantResources(auth: AuthContext): boolean {
  return (
    auth.authenticated &&
    auth.tenantId !== null &&
    (auth.role === 'TENANT_ADMIN' || auth.role === 'TENANT_EDITOR')
  );
}
