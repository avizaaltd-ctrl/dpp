import crypto from 'node:crypto';
import type { DbClient } from '../connection.js';
import type { AccessTier, BatteryCategory } from '../../domain/catalog.js';
import { CATALOG_BY_NUMBER } from '../../domain/catalog.js';
import {
  allowedTiersForCaller,
  filterFieldsByAccessTier,
  type AuthContext,
} from '../../domain/rbac.js';

export interface PassportSummaryRecord {
  id: string;
  tenantId: string;
  modelId: string;
  uniqueIdentifier: string;
  gtin: string;
  batchLot: string;
  serialNumber: string;
  modelCode: string;
  modelName: string;
  batteryCategory: BatteryCategory;
  capacityKwh: number;
  isRechargeable: boolean;
  isStationaryBess: boolean;
  hasBms: boolean;
  batteryStatus: string;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
}

export interface PassportFieldRecord {
  pointNumber: number;
  code: string;
  label: string;
  section: string;
  annexReference: string;
  fieldKey: string;
  accessTier: AccessTier;
  value: unknown;
  unit: string | null;
  documentUrl: string | null;
  integritySha256: string | null;
  source: string;
  dormantFeb2027: boolean;
  requiresBms: boolean;
  updatedAt: string;
}

export interface UpsertFieldInput {
  pointNumber: number;
  fieldKey?: string;
  value?: unknown;
  unit?: string | null;
  documentUrl?: string | null;
  integritySha256?: string | null;
  accessTier?: AccessTier; // Honored ONLY for voluntary point 72
  source?: 'MANUAL' | 'LLM_EXTRACTED' | 'BMS_SYNC';
}

function parseJsonValue(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

function mapPassportRow(row: Record<string, unknown>): PassportSummaryRecord {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    modelId: String(row.model_id),
    uniqueIdentifier: String(row.unique_identifier),
    gtin: String(row.gtin),
    batchLot: String(row.batch_lot),
    serialNumber: String(row.serial_number),
    modelCode: String(row.model_code),
    modelName: String(row.model_name),
    batteryCategory: row.battery_category as BatteryCategory,
    capacityKwh: Number(row.capacity_kwh),
    isRechargeable: Boolean(Number(row.is_rechargeable)),
    isStationaryBess: Boolean(Number(row.is_stationary_bess)),
    hasBms: Boolean(Number(row.has_bms)),
    batteryStatus: String(row.battery_status),
    isPublished: Boolean(Number(row.is_published)),
    publishedAt: row.published_at ? String(row.published_at) : null,
    createdAt: String(row.created_at),
  };
}

export class PassportRepository {
  constructor(private readonly db: DbClient) {}

  async listByTenant(tenantId: string): Promise<PassportSummaryRecord[]> {
    const rows = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where('bp.tenant_id', tenantId)
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .orderBy('bp.created_at', 'desc');

    return rows.map((r) => mapPassportRow(r as Record<string, unknown>));
  }

  async findByIdForTenant(
    tenantId: string,
    passportId: string,
  ): Promise<PassportSummaryRecord | null> {
    const row = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where({ 'bp.tenant_id': tenantId, 'bp.id': passportId })
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .first();

    return row ? mapPassportRow(row as Record<string, unknown>) : null;
  }

  async findPublishedById(passportId: string): Promise<PassportSummaryRecord | null> {
    const row = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where({ 'bp.id': passportId, 'bp.is_published': 1 })
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .first();

    return row ? mapPassportRow(row as Record<string, unknown>) : null;
  }

  async findByGs1ForTenant(
    tenantId: string,
    gtin: string,
    batchLot: string,
    serialNumber: string,
  ): Promise<PassportSummaryRecord | null> {
    const row = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where({
        'bp.tenant_id': tenantId,
        'bp.gtin': gtin,
        'bp.batch_lot': batchLot,
        'bp.serial_number': serialNumber,
      })
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .first();

    return row ? mapPassportRow(row as Record<string, unknown>) : null;
  }

  async updateBatteryStatusForTenant(
    tenantId: string,
    passportId: string,
    batteryStatus: string,
  ): Promise<void> {
    await this.db('battery_passports')
      .where({ tenant_id: tenantId, id: passportId })
      .update({
        battery_status: batteryStatus,
        updated_at: new Date().toISOString(),
      });
  }

  async findPublishedByGs1(
    gtin: string,
    batchLot: string,
    serialNumber: string,
  ): Promise<PassportSummaryRecord | null> {
    const row = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where({
        'bp.gtin': gtin,
        'bp.batch_lot': batchLot,
        'bp.serial_number': serialNumber,
        'bp.is_published': 1,
      })
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .first();

    return row ? mapPassportRow(row as Record<string, unknown>) : null;
  }

  async listPublishedDemos(limit = 10): Promise<PassportSummaryRecord[]> {
    const rows = await this.db('battery_passports as bp')
      .join('battery_models as bm', function joinModel() {
        this.on('bp.model_id', '=', 'bm.id').andOn('bp.tenant_id', '=', 'bm.tenant_id');
      })
      .where('bp.is_published', 1)
      .select(
        'bp.*',
        'bm.model_code',
        'bm.model_name',
        'bm.battery_category',
        'bm.capacity_kwh',
        'bm.is_rechargeable',
        'bm.is_stationary_bess',
        'bm.has_bms',
      )
      .orderBy('bp.created_at', 'desc')
      .limit(limit);

    return rows.map((r) => mapPassportRow(r as Record<string, unknown>));
  }

  /**
   * Loads fields strictly filtered at the SQL layer by tenant_id AND allowed access_tier,
   * followed by a second-layer RBAC guard.
   */
  async getFieldsForCaller(
    tenantId: string,
    passportId: string,
    auth: AuthContext,
    options?: { includeDormant?: boolean },
  ): Promise<PassportFieldRecord[]> {
    const allowedTiers = allowedTiersForCaller(auth);

    let query = this.db('passport_field_values as pfv')
      .join('data_point_catalog as dpc', 'pfv.point_number', '=', 'dpc.point_number')
      .where('pfv.tenant_id', tenantId)
      .andWhere('pfv.passport_id', passportId)
      .whereIn('pfv.access_tier', allowedTiers)
      .select(
        'pfv.point_number',
        'pfv.field_key',
        'pfv.access_tier',
        'pfv.value_json',
        'pfv.unit',
        'pfv.document_url',
        'pfv.integrity_sha256',
        'pfv.source',
        'pfv.updated_at',
        'dpc.code',
        'dpc.label',
        'dpc.section',
        'dpc.annex_reference',
        'dpc.dormant_feb_2027',
        'dpc.requires_bms',
      )
      .orderBy('pfv.point_number', 'asc');

    if (!options?.includeDormant) {
      query = query.andWhere('dpc.dormant_feb_2027', 0);
    }

    const rows = await query;
    const mapped: PassportFieldRecord[] = rows.map((r: Record<string, unknown>) => ({
      pointNumber: Number(r.point_number),
      code: String(r.code),
      label: String(r.label),
      section: String(r.section),
      annexReference: String(r.annex_reference),
      fieldKey: String(r.field_key),
      accessTier: r.access_tier as AccessTier,
      value: parseJsonValue(r.value_json),
      unit: r.unit ? String(r.unit) : null,
      documentUrl: r.document_url ? String(r.document_url) : null,
      integritySha256: r.integrity_sha256 ? String(r.integrity_sha256) : null,
      source: String(r.source),
      dormantFeb2027: Boolean(Number(r.dormant_feb_2027)),
      requiresBms: Boolean(Number(r.requires_bms)),
      updatedAt: String(r.updated_at),
    }));

    return filterFieldsByAccessTier(mapped, auth);
  }

  /**
   * Loads ALL fields for a tenant-owned passport (for tenant admins or Gap Report engine).
   */
  async getAllFieldsForTenant(
    tenantId: string,
    passportId: string,
  ): Promise<PassportFieldRecord[]> {
    const rows = await this.db('passport_field_values as pfv')
      .join('data_point_catalog as dpc', 'pfv.point_number', '=', 'dpc.point_number')
      .where('pfv.tenant_id', tenantId)
      .andWhere('pfv.passport_id', passportId)
      .select(
        'pfv.point_number',
        'pfv.field_key',
        'pfv.access_tier',
        'pfv.value_json',
        'pfv.unit',
        'pfv.document_url',
        'pfv.integrity_sha256',
        'pfv.source',
        'pfv.updated_at',
        'dpc.code',
        'dpc.label',
        'dpc.section',
        'dpc.annex_reference',
        'dpc.dormant_feb_2027',
        'dpc.requires_bms',
      )
      .orderBy('pfv.point_number', 'asc');

    return rows.map((r: Record<string, unknown>) => ({
      pointNumber: Number(r.point_number),
      code: String(r.code),
      label: String(r.label),
      section: String(r.section),
      annexReference: String(r.annex_reference),
      fieldKey: String(r.field_key),
      accessTier: r.access_tier as AccessTier,
      value: parseJsonValue(r.value_json),
      unit: r.unit ? String(r.unit) : null,
      documentUrl: r.document_url ? String(r.document_url) : null,
      integritySha256: r.integrity_sha256 ? String(r.integrity_sha256) : null,
      source: String(r.source),
      dormantFeb2027: Boolean(Number(r.dormant_feb_2027)),
      requiresBms: Boolean(Number(r.requires_bms)),
      updatedAt: String(r.updated_at),
    }));
  }

  async createPassportWithFields(params: {
    tenantId: string;
    actorUserId: string | null;
    gtin: string;
    modelCode: string;
    modelName: string;
    batteryCategory: BatteryCategory;
    capacityKwh: number;
    isRechargeable: boolean;
    isStationaryBess: boolean;
    hasBms: boolean;
    batchLot: string;
    serialNumber: string;
    batteryStatus: string;
    isPublished: boolean;
    fields: UpsertFieldInput[];
  }): Promise<PassportSummaryRecord> {
    const passportId = crypto.randomUUID();
    const uniqueIdentifier = `urn:avizaa:dpp:${params.gtin}:${params.batchLot}:${params.serialNumber}`;
    const nowIso = new Date().toISOString();

    await this.db.transaction(async (trx) => {
      const existingModel = await trx('battery_models')
        .where({ tenant_id: params.tenantId, gtin: params.gtin })
        .first();

      let modelId: string;
      if (existingModel) {
        modelId = String(existingModel.id);
      } else {
        modelId = crypto.randomUUID();
        await trx('battery_models').insert({
          id: modelId,
          tenant_id: params.tenantId,
          gtin: params.gtin,
          model_code: params.modelCode,
          model_name: params.modelName,
          battery_category: params.batteryCategory,
          capacity_kwh: params.capacityKwh,
          is_rechargeable: params.isRechargeable ? 1 : 0,
          is_stationary_bess: params.isStationaryBess ? 1 : 0,
          has_bms: params.hasBms ? 1 : 0,
        });
      }

      await trx('battery_passports').insert({
        id: passportId,
        tenant_id: params.tenantId,
        model_id: modelId,
        unique_identifier: uniqueIdentifier,
        gtin: params.gtin,
        batch_lot: params.batchLot,
        serial_number: params.serialNumber,
        battery_status: params.batteryStatus,
        is_published: params.isPublished ? 1 : 0,
        published_at: params.isPublished ? nowIso : null,
      });

      const mergedFields: UpsertFieldInput[] = [
        { pointNumber: 1, value: uniqueIdentifier, source: 'MANUAL' },
        { pointNumber: 6, value: params.batteryCategory, source: 'MANUAL' },
        {
          pointNumber: 7,
          value: {
            modelCode: params.modelCode,
            batchLot: params.batchLot,
            serialNumber: params.serialNumber,
          },
          source: 'MANUAL',
        },
        { pointNumber: 67, value: params.batteryStatus, source: 'MANUAL' },
        ...params.fields,
      ];

      await this.upsertFieldsInternal(trx, params.tenantId, passportId, params.actorUserId, mergedFields);
    });

    const created = await this.findByIdForTenant(params.tenantId, passportId);
    if (!created) {
      throw new Error('Failed to load newly created battery passport.');
    }
    return created;
  }

  async upsertFieldsForTenant(
    tenantId: string,
    passportId: string,
    actorUserId: string | null,
    fields: UpsertFieldInput[],
  ): Promise<void> {
    const owned = await this.findByIdForTenant(tenantId, passportId);
    if (!owned) {
      throw new Error('PASSPORT_NOT_FOUND');
    }
    await this.db.transaction(async (trx) => {
      await this.upsertFieldsInternal(trx, tenantId, passportId, actorUserId, fields);
    });
  }

  private async upsertFieldsInternal(
    trx: DbClient,
    tenantId: string,
    passportId: string,
    actorUserId: string | null,
    fields: UpsertFieldInput[],
  ): Promise<void> {
    // Deduplicate by (pointNumber, fieldKey) keeping the last supplied value
    const deduped = new Map<string, UpsertFieldInput>();
    for (const f of fields) {
      const key = `${f.pointNumber}:${f.fieldKey ?? 'default'}`;
      deduped.set(key, f);
    }

    for (const item of deduped.values()) {
      const def = CATALOG_BY_NUMBER.get(item.pointNumber);
      if (!def) {
        throw new Error(`Invalid EU Battery Passport data point number: ${item.pointNumber}`);
      }

      // Enforce authoritative access_tier from catalog; only voluntary point 72 is configurable
      const effectiveTier: AccessTier =
        item.pointNumber === 72 && item.accessTier ? item.accessTier : def.accessTier;

      const fieldKey = item.fieldKey?.trim() || 'default';
      const existing = await trx('passport_field_values')
        .where({
          tenant_id: tenantId,
          passport_id: passportId,
          point_number: item.pointNumber,
          field_key: fieldKey,
        })
        .first();

      const payload = {
        access_tier: effectiveTier,
        value_json: JSON.stringify(item.value ?? null),
        unit: item.unit ?? null,
        document_url: item.documentUrl ?? null,
        integrity_sha256: item.integritySha256 ?? null,
        source: item.source ?? 'MANUAL',
        updated_by: actorUserId,
        updated_at: new Date().toISOString(),
      };

      if (existing) {
        await trx('passport_field_values')
          .where({ id: existing.id, tenant_id: tenantId })
          .update(payload);
      } else {
        await trx('passport_field_values').insert({
          id: crypto.randomUUID(),
          tenant_id: tenantId,
          passport_id: passportId,
          point_number: item.pointNumber,
          field_key: fieldKey,
          ...payload,
        });
      }
    }
  }

  async recordAuditLog(params: {
    tenantId: string;
    passportId?: string | null;
    actorUserId?: string | null;
    actorTier: AccessTier;
    action: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.db('audit_logs').insert({
      id: crypto.randomUUID(),
      tenant_id: params.tenantId,
      passport_id: params.passportId ?? null,
      actor_user_id: params.actorUserId ?? null,
      actor_tier: params.actorTier,
      action: params.action,
      metadata_json: params.metadata ? JSON.stringify(params.metadata) : null,
    });
  }

  async recordExtractionJob(params: {
    tenantId: string;
    passportId?: string | null;
    originalFilename: string;
    llmModel: string;
    status: 'COMPLETED' | 'FAILED';
    extractedPayload?: unknown;
    gapReport?: unknown;
    errorMessage?: string | null;
    createdBy?: string | null;
  }): Promise<string> {
    const id = crypto.randomUUID();
    await this.db('extraction_jobs').insert({
      id,
      tenant_id: params.tenantId,
      passport_id: params.passportId ?? null,
      original_filename: params.originalFilename,
      llm_model: params.llmModel,
      status: params.status,
      extracted_payload_json: params.extractedPayload ? JSON.stringify(params.extractedPayload) : null,
      gap_report_json: params.gapReport ? JSON.stringify(params.gapReport) : null,
      error_message: params.errorMessage ?? null,
      created_by: params.createdBy ?? null,
    });
    return id;
  }
}
