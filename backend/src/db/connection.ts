import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import knex, { type Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { DATA_POINT_CATALOG } from '../domain/catalog.js';

export type DbClient = Knex;

const require = createRequire(import.meta.url);

export function createDbConnection(env: AppEnv): DbClient {
  if (env.DB_DIALECT === 'mysql2') {
    return knex({
      client: 'mysql2',
      connection: env.DATABASE_URL,
      pool: { min: 1, max: 5 },
    });
  }

  if (env.DB_DIALECT === 'pg') {
    return knex({
      client: 'pg',
      connection: env.DATABASE_URL,
      pool: { min: 1, max: 5 },
    });
  }

  // better-sqlite3 is a devDependency for local dev & tests; production IONOS uses mysql2 or pg
  try {
    require.resolve('better-sqlite3');
  } catch {
    throw new Error(
      'DB_DIALECT is set to "better-sqlite3", but "better-sqlite3" is not installed (devDependency omitted in production). Set DB_DIALECT=mysql2 or DB_DIALECT=pg with DATABASE_URL on IONOS.',
    );
  }

  const filename = env.DATABASE_URL;
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  }
  return knex({
    client: 'better-sqlite3',
    connection: { filename },
    useNullAsDefault: true,
    pool: {
      afterCreate: (conn: { pragma: (sql: string) => void }, done: (err?: Error) => void) => {
        conn.pragma('foreign_keys = ON');
        done();
      },
    },
  });
}

/**
 * Ensures schema tables exist (portable across SQLite, MySQL, and PostgreSQL)
 * and synchronizes all 72 EU Battery Passport Guidance v5 catalog entries.
 */
export async function initializeDatabase(db: DbClient): Promise<void> {
  if (!(await db.schema.hasTable('tenants'))) {
    await db.schema.createTable('tenants', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.string('slug', 100).notNullable().unique();
      t.string('name', 255).notNullable();
      t.string('eori_number', 64).nullable();
      t.string('contact_email', 255).notNullable();
      t.string('status', 32).notNullable().defaultTo('ACTIVE');
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
    });
  }

  if (!(await db.schema.hasTable('users'))) {
    await db.schema.createTable('users', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.string('email', 255).notNullable().unique();
      t.string('password_hash', 255).notNullable();
      t.string('role', 32).notNullable();
      t.string('access_tier', 32).notNullable();
      t.string('organization_name', 255).notNullable();
      t.smallint('is_verified').notNullable().defaultTo(1);
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      t.index(['tenant_id'], 'idx_users_tenant');
    });
  }

  if (!(await db.schema.hasTable('data_point_catalog'))) {
    await db.schema.createTable('data_point_catalog', (t) => {
      t.integer('point_number').primary();
      t.string('code', 80).notNullable().unique();
      t.string('label', 255).notNullable();
      t.string('section', 64).notNullable();
      t.string('annex_reference', 64).notNullable();
      t.string('access_tier', 32).notNullable();
      t.string('value_type', 32).notNullable();
      t.string('ev_rule', 32).notNullable();
      t.string('lmt_rule', 32).notNullable();
      t.string('industrial_rule', 32).notNullable();
      t.smallint('requires_bms').notNullable().defaultTo(0);
      t.smallint('dormant_feb_2027').notNullable().defaultTo(0);
      t.smallint('is_repetition').notNullable().defaultTo(0);
      t.smallint('requires_doc_hash').notNullable().defaultTo(0);
      t.index(['access_tier'], 'idx_catalog_tier');
    });
  }

  if (!(await db.schema.hasTable('battery_models'))) {
    await db.schema.createTable('battery_models', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.string('gtin', 14).notNullable();
      t.string('model_code', 120).notNullable();
      t.string('model_name', 255).notNullable();
      t.string('battery_category', 32).notNullable();
      t.decimal('capacity_kwh', 10, 3).notNullable();
      t.smallint('is_rechargeable').notNullable().defaultTo(1);
      t.smallint('is_stationary_bess').notNullable().defaultTo(0);
      t.smallint('has_bms').notNullable().defaultTo(1);
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      t.unique(['tenant_id', 'gtin'], { indexName: 'uq_models_tenant_gtin' });
      t.index(['tenant_id', 'battery_category'], 'idx_models_tenant_cat');
    });
  }

  if (!(await db.schema.hasTable('battery_passports'))) {
    await db.schema.createTable('battery_passports', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.specificType('model_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('battery_models')
        .onDelete('RESTRICT');
      t.string('unique_identifier', 180).notNullable().unique();
      t.string('gtin', 14).notNullable();
      t.string('batch_lot', 64).notNullable();
      t.string('serial_number', 64).notNullable();
      t.string('battery_status', 32).notNullable().defaultTo('original');
      t.smallint('is_published').notNullable().defaultTo(0);
      t.timestamp('published_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      t.unique(['gtin', 'batch_lot', 'serial_number'], { indexName: 'uq_passports_gs1' });
      t.index(['tenant_id', 'created_at'], 'idx_passports_tenant');
    });
  }

  if (!(await db.schema.hasTable('passport_field_values'))) {
    await db.schema.createTable('passport_field_values', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.specificType('passport_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('battery_passports')
        .onDelete('CASCADE');
      t.integer('point_number')
        .notNullable()
        .references('point_number')
        .inTable('data_point_catalog')
        .onDelete('RESTRICT');
      t.string('field_key', 100).notNullable().defaultTo('default');
      t.string('access_tier', 32).notNullable();
      t.json('value_json').notNullable();
      t.string('unit', 32).nullable();
      t.string('document_url', 1024).nullable();
      t.string('integrity_sha256', 64).nullable();
      t.string('source', 32).notNullable().defaultTo('MANUAL');
      t.specificType('updated_by', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL');
      t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      t.unique(['passport_id', 'point_number', 'field_key'], {
        indexName: 'uq_field_passport_point_key',
      });
      t.index(['tenant_id', 'passport_id'], 'idx_values_tenant_passport');
      t.index(['passport_id', 'access_tier'], 'idx_values_passport_tier');
    });
  }

  if (!(await db.schema.hasTable('extraction_jobs'))) {
    await db.schema.createTable('extraction_jobs', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.specificType('passport_id', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('battery_passports')
        .onDelete('SET NULL');
      t.string('original_filename', 255).notNullable();
      t.string('llm_model', 120).notNullable();
      t.string('status', 32).notNullable();
      t.json('extracted_payload_json').nullable();
      t.json('gap_report_json').nullable();
      t.text('error_message').nullable();
      t.specificType('created_by', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL');
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['tenant_id', 'created_at'], 'idx_jobs_tenant');
    });
  }

  if (!(await db.schema.hasTable('audit_logs'))) {
    await db.schema.createTable('audit_logs', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.specificType('passport_id', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('battery_passports')
        .onDelete('SET NULL');
      t.specificType('actor_user_id', 'CHAR(36)')
        .nullable()
        .references('id')
        .inTable('users')
        .onDelete('SET NULL');
      t.string('actor_tier', 32).notNullable();
      t.string('action', 64).notNullable();
      t.json('metadata_json').nullable();
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['tenant_id', 'created_at'], 'idx_audit_tenant_time');
    });
  }

  if (!(await db.schema.hasTable('compliance_leads'))) {
    await db.schema.createTable('compliance_leads', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.string('full_name', 160).notNullable();
      t.string('company_name', 200).notNullable();
      t.string('work_email', 255).notNullable();
      t.string('battery_category', 64).notNullable();
      t.string('annual_volume', 64).notNullable();
      t.string('plan_interest', 64).notNullable();
      t.text('notes').nullable();
      t.string('status', 32).notNullable().defaultTo('NEW');
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['created_at'], 'idx_leads_created');
    });
  }

  // Idempotent SaaS Platform columns on tenants (white-label branding + plan quota)
  const tenantExtraCols: Array<{
    name: string;
    add: (t: Knex.AlterTableBuilder) => void;
  }> = [
    { name: 'plan_tier', add: (t) => t.string('plan_tier', 32).notNullable().defaultTo('PILOT') },
    { name: 'passport_quota', add: (t) => t.integer('passport_quota').notNullable().defaultTo(10) },
    { name: 'brand_logo_url', add: (t) => t.string('brand_logo_url', 512).nullable() },
    { name: 'brand_accent_hex', add: (t) => t.string('brand_accent_hex', 16).nullable() },
    { name: 'support_email', add: (t) => t.string('support_email', 255).nullable() },
    { name: 'website_url', add: (t) => t.string('website_url', 512).nullable() },
  ];
  for (const col of tenantExtraCols) {
    if (!(await db.schema.hasColumn('tenants', col.name))) {
      await db.schema.alterTable('tenants', col.add);
    }
  }

  if (!(await db.schema.hasTable('tenant_api_keys'))) {
    await db.schema.createTable('tenant_api_keys', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.specificType('tenant_id', 'CHAR(36)')
        .notNullable()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      t.string('label', 120).notNullable();
      t.string('key_prefix', 32).notNullable();
      t.string('key_hash', 64).notNullable().unique();
      t.string('scopes', 255).notNullable().defaultTo('bms:write,passports:write,passports:read');
      t.timestamp('last_used_at').nullable();
      t.timestamp('revoked_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['tenant_id'], 'idx_api_keys_tenant');
    });
  }

  if (!(await db.schema.hasTable('access_requests'))) {
    await db.schema.createTable('access_requests', (t) => {
      t.specificType('id', 'CHAR(36)').primary();
      t.string('applicant_type', 32).notNullable();
      t.string('full_name', 160).notNullable();
      t.string('organization_name', 200).notNullable();
      t.string('email', 255).notNullable().unique();
      t.string('password_hash', 255).notNullable();
      t.string('requested_role', 32).notNullable();
      t.string('country_code', 8).nullable();
      t.string('accreditation_ref', 255).nullable();
      t.text('notes').nullable();
      t.string('status', 32).notNullable().defaultTo('PENDING');
      t.specificType('reviewed_by', 'CHAR(36)').nullable();
      t.timestamp('reviewed_at').nullable();
      t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      t.index(['status', 'created_at'], 'idx_access_req_status');
    });
  }

  // Upsert all 72 catalog rows idempotently
  const existingRows = await db('data_point_catalog').select('point_number');
  const existingSet = new Set(existingRows.map((r: { point_number: number }) => r.point_number));
  const missing = DATA_POINT_CATALOG.filter((p) => !existingSet.has(p.pointNumber)).map((p) => ({
    point_number: p.pointNumber,
    code: p.code,
    label: p.label,
    section: p.section,
    annex_reference: p.annexReference,
    access_tier: p.accessTier,
    value_type: p.valueType,
    ev_rule: p.evRule,
    lmt_rule: p.lmtRule,
    industrial_rule: p.industrialRule,
    requires_bms: p.requiresBms ? 1 : 0,
    dormant_feb_2027: p.dormantFeb2027 ? 1 : 0,
    is_repetition: p.isRepetition ? 1 : 0,
    requires_doc_hash: p.requiresDocHash ? 1 : 0,
  }));

  if (missing.length > 0) {
    await db('data_point_catalog').insert(missing);
  }
}
