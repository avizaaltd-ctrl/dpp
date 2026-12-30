import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { DbClient } from '../connection.js';
import type { AccessTier } from '../../domain/catalog.js';
import type { UserRole } from '../../domain/rbac.js';

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  eoriNumber: string | null;
  contactEmail: string;
  status: string;
}

export interface UserRecord {
  id: string;
  tenantId: string | null;
  email: string;
  passwordHash: string;
  role: UserRole;
  accessTier: AccessTier;
  organizationName: string;
  isVerified: boolean;
}

export class UserRepository {
  constructor(private readonly db: DbClient) {}

  async createTenantWithAdmin(params: {
    tenantName: string;
    tenantSlug: string;
    eoriNumber?: string | null;
    adminEmail: string;
    password: string;
  }): Promise<{ tenant: TenantRecord; user: UserRecord }> {
    const tenantId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(params.password, 10);
    const email = params.adminEmail.trim().toLowerCase();
    const slug = params.tenantSlug.trim().toLowerCase();

    await this.db.transaction(async (trx) => {
      await trx('tenants').insert({
        id: tenantId,
        slug,
        name: params.tenantName.trim(),
        eori_number: params.eoriNumber ?? null,
        contact_email: email,
        status: 'ACTIVE',
      });

      await trx('users').insert({
        id: userId,
        tenant_id: tenantId,
        email,
        password_hash: passwordHash,
        role: 'TENANT_ADMIN',
        access_tier: 'AUTHORITIES',
        organization_name: params.tenantName.trim(),
        is_verified: 1,
      });
    });

    return {
      tenant: {
        id: tenantId,
        slug,
        name: params.tenantName.trim(),
        eoriNumber: params.eoriNumber ?? null,
        contactEmail: email,
        status: 'ACTIVE',
      },
      user: {
        id: userId,
        tenantId,
        email,
        passwordHash,
        role: 'TENANT_ADMIN',
        accessTier: 'AUTHORITIES',
        organizationName: params.tenantName.trim(),
        isVerified: true,
      },
    };
  }

  async createUser(params: {
    tenantId: string | null;
    email: string;
    password: string;
    role: UserRole;
    accessTier: AccessTier;
    organizationName: string;
  }): Promise<UserRecord> {
    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(params.password, 10);
    const email = params.email.trim().toLowerCase();

    await this.db('users').insert({
      id,
      tenant_id: params.tenantId,
      email,
      password_hash: passwordHash,
      role: params.role,
      access_tier: params.accessTier,
      organization_name: params.organizationName.trim(),
      is_verified: 1,
    });

    return {
      id,
      tenantId: params.tenantId,
      email,
      passwordHash,
      role: params.role,
      accessTier: params.accessTier,
      organizationName: params.organizationName.trim(),
      isVerified: true,
    };
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await this.db('users').where({ email: email.trim().toLowerCase() }).first();
    if (!row) return null;
    return {
      id: String(row.id),
      tenantId: row.tenant_id ? String(row.tenant_id) : null,
      email: String(row.email),
      passwordHash: String(row.password_hash),
      role: row.role as UserRole,
      accessTier: row.access_tier as AccessTier,
      organizationName: String(row.organization_name),
      isVerified: Boolean(Number(row.is_verified)),
    };
  }

  async verifyPassword(user: UserRecord, password: string): Promise<boolean> {
    return bcrypt.compare(password, user.passwordHash);
  }

  async updatePassword(userId: string, newPassword: string): Promise<void> {
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.db('users')
      .where({ id: userId })
      .update({ password_hash: passwordHash, updated_at: this.db.fn.now() });
  }
}
