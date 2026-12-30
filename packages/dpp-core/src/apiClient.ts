import { buildGs1Path, parseGs1DigitalLink } from './gs1.js';
import type {
  AccessRequestInput,
  AccessRequestRecord,
  AccessRequestResponse,
  AccessTier,
  AuthSession,
  BatchMintRequest,
  BatchMintResponse,
  BatchQrZipRequest,
  BatteryCategory,
  BatteryModelSummary,
  BmsTelemetryPayload,
  BmsTelemetryResponse,
  CatalogDataPoint,
  ChatTurn,
  ComplianceGapReport,
  ComplianceLeadInput,
  ComplianceLeadRecord,
  ComplianceLeadResponse,
  CreatePassportInput,
  PassportField,
  PdfExtractionResponse,
  PlatformTenantSummary,
  PublicPassportDirectoryItem,
  RegisterTenantInput,
  ResolvedPassportPayload,
  TenantApiKeyRecord,
  TenantPassportSummary,
  TenantSettings,
  TenantTeamMember,
  UpsertFieldPayload,
} from './types.js';

export interface AvizaaDppClientConfig {
  /** Base API URL, e.g. "" on same-origin Web or "https://dpp.avizaa.com" on iOS/Android */
  baseUrl?: string;
  /** Optional custom fetch implementation for React Native or tests */
  fetchImpl?: typeof fetch;
  /** Optional async/sync token provider (e.g. sessionStorage on Web, SecureStore on Mobile) */
  getToken?: () => string | null | Promise<string | null>;
}

export interface MobileMultipartFile {
  uri: string;
  name: string;
  type: string;
}

export interface ExtractDatasheetRequest {
  file?: Blob | MobileMultipartFile | null;
  datasheetText?: string;
  batteryCategory: BatteryCategory;
  capacityKwh: number;
  hasBms: boolean;
  isRechargeable: boolean;
  isStationaryBess: boolean;
  passportId?: string;
}

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({ message: fallback }));
  return typeof err.message === 'string' ? err.message : fallback;
}

/**
 * Platform-agnostic Avizaa DPP REST & GS1 Digital Link client.
 * Shared across Web (Vite/React), Mobile (React Native / Expo), and CLI/IoT integrations.
 */
export class AvizaaDppClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly getToken?: () => string | null | Promise<string | null>;

  constructor(config: AvizaaDppClientConfig = {}) {
    this.baseUrl = (config.baseUrl ?? '').replace(/\/+$/, '');
    this.fetchImpl = config.fetchImpl ?? ((...args) => fetch(...args));
    this.getToken = config.getToken;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private async resolveToken(explicitToken?: string | null): Promise<string | null> {
    if (explicitToken !== undefined) return explicitToken;
    if (!this.getToken) return null;
    return await this.getToken();
  }

  async getHealth(): Promise<{
    status: string;
    service: string;
    db: string;
    dialect: string;
    llmConfigured: boolean;
    llmModel: string;
  }> {
    const res = await this.fetchImpl(this.url('/api/v1/health'), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'Health check failed.'));
    return (await res.json()) as {
      status: string;
      service: string;
      db: string;
      dialect: string;
      llmConfigured: boolean;
      llmModel: string;
    };
  }

  async fetchPublishedDirectory(): Promise<PublicPassportDirectoryItem[]> {
    const res = await this.fetchImpl(this.url('/api/v1/public/passports'), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Could not load published battery passports.'));
    }
    const data = (await res.json()) as { passports: PublicPassportDirectoryItem[] };
    return data.passports;
  }

  async fetchCatalog(): Promise<CatalogDataPoint[]> {
    const res = await this.fetchImpl(this.url('/api/v1/catalog'), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Could not load EU 72-point catalog.'));
    }
    const data = (await res.json()) as { dataPoints: CatalogDataPoint[] };
    return data.dataPoints;
  }

  async fetchPassportByGs1(
    gtin: string,
    batchLot: string,
    serialNumber: string,
    token?: string | null,
  ): Promise<ResolvedPassportPayload> {
    const authToken = await this.resolveToken(token);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await this.fetchImpl(
      this.url(`${buildGs1Path(gtin, batchLot, serialNumber)}?format=json`),
      { headers },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, `HTTP ${res.status}`));
    }
    return (await res.json()) as ResolvedPassportPayload;
  }

  /**
   * 1-call convenience method for Mobile QR & NFC scanners:
   * Parses raw scanned QR URL / NFC URI / GS1 barcode string and resolves the passport immediately.
   */
  async resolveScannedPayload(
    rawScanPayload: string,
    token?: string | null,
  ): Promise<ResolvedPassportPayload> {
    const parsed = parseGs1DigitalLink(rawScanPayload);
    if (!parsed) {
      throw new Error(
        'Scanned QR/NFC payload is not a valid EU Battery Passport GS1 Digital Link (/01/{gtin}/10/{batch}/21/{serial}).',
      );
    }
    return this.fetchPassportByGs1(parsed.gtin, parsed.batchLot, parsed.serialNumber, token);
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const res = await this.fetchImpl(this.url('/api/v1/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Invalid email or password.'));
    }
    return (await res.json()) as AuthSession;
  }

  async fetchTenantPassports(token?: string): Promise<TenantPassportSummary[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/passports'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load tenant passports.'));
    }
    const data = (await res.json()) as { passports: TenantPassportSummary[] };
    return data.passports;
  }

  async fetchPassportGapReport(
    passportId: string,
    token?: string,
  ): Promise<{ passportId: string; uniqueIdentifier: string; gapReport: ComplianceGapReport }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(
      this.url(`/api/v1/passports/${encodeURIComponent(passportId)}/gap-report`),
      {
        headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
      },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to generate Compliance Gap Report.'));
    }
    return (await res.json()) as {
      passportId: string;
      uniqueIdentifier: string;
      gapReport: ComplianceGapReport;
    };
  }

  async exportPassportGapReportBlob(
    passportId: string,
    format: 'pdf' | 'csv',
    token?: string,
  ): Promise<{ blob: Blob; filename: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(
      this.url(`/api/v1/passports/${encodeURIComponent(passportId)}/gap-report/export?format=${format}`),
      { headers: { Authorization: `Bearer ${authToken ?? ''}` } },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, `Failed to export ${format.toUpperCase()} report.`));
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/i);
    return {
      blob: await res.blob(),
      filename: match?.[1] ?? `avizaa-gap-report.${format}`,
    };
  }

  async exportPreliminaryGapReportBlob(
    title: string,
    gapReport: ComplianceGapReport,
    format: 'pdf' | 'csv',
    token?: string,
  ): Promise<{ blob: Blob; filename: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/gap-report/export?format=${format}`), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify({ title, gapReport }),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, `Failed to export ${format.toUpperCase()} report.`));
    }
    return {
      blob: await res.blob(),
      filename: `avizaa-gap-report-preliminary.${format}`,
    };
  }

  async createTenantPassport(
    payload: CreatePassportInput,
    token?: string,
  ): Promise<TenantPassportSummary> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/passports'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Failed to create battery passport.'));
    }
    const data = (await res.json()) as { passport: TenantPassportSummary };
    return data.passport;
  }

  async upsertPassportFields(
    passportId: string,
    fields: UpsertFieldPayload[],
    token?: string,
  ): Promise<{ passportId: string; fields: PassportField[] }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(
      this.url(`/api/v1/passports/${encodeURIComponent(passportId)}/fields`),
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${authToken ?? ''}`,
        },
        body: JSON.stringify({ fields }),
      },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Failed to save passport fields.'));
    }
    return (await res.json()) as { passportId: string; fields: PassportField[] };
  }

  async extractDatasheet(
    params: ExtractDatasheetRequest,
    token?: string,
  ): Promise<PdfExtractionResponse> {
    const authToken = await this.resolveToken(token);
    const form = new FormData();
    form.append('batteryCategory', params.batteryCategory);
    form.append('capacityKwh', String(params.capacityKwh));
    form.append('hasBms', String(params.hasBms));
    form.append('isRechargeable', String(params.isRechargeable));
    form.append('isStationaryBess', String(params.isStationaryBess));
    if (params.passportId) form.append('passportId', params.passportId);
    if (params.file) {
      form.append('file', params.file as unknown as Blob);
    } else if (params.datasheetText) {
      form.append('datasheetText', params.datasheetText);
    }

    const res = await this.fetchImpl(this.url('/api/v1/extract/pdf'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: form,
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'PDF extraction failed.'));
    }
    return (await res.json()) as PdfExtractionResponse;
  }

  async ingestBmsTelemetry(
    payload: BmsTelemetryPayload,
    token?: string,
  ): Promise<BmsTelemetryResponse> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/bms/telemetry'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'BMS telemetry ingestion failed.'));
    }
    return (await res.json()) as BmsTelemetryResponse;
  }

  async sendRepairDisposalChat(params: {
    gtin: string;
    batch: string;
    serial: string;
    message: string;
    history: ChatTurn[];
    token?: string | null;
  }): Promise<{
    accessTierUsed: AccessTier;
    reply: string;
    citedPoints: number[];
    fallbackMode: boolean;
  }> {
    const authToken = await this.resolveToken(params.token);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await this.fetchImpl(
      this.url(
        `/api/v1/passports/${encodeURIComponent(params.gtin)}/${encodeURIComponent(params.batch)}/${encodeURIComponent(params.serial)}/chat`,
      ),
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: params.message,
          history: params.history.map((h) => ({ role: h.role, content: h.content })),
        }),
      },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Chat service unavailable.'));
    }
    return (await res.json()) as {
      accessTierUsed: AccessTier;
      reply: string;
      citedPoints: number[];
      fallbackMode: boolean;
    };
  }

  async batchMintPassports(
    payload: BatchMintRequest,
    token?: string,
  ): Promise<BatchMintResponse> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/passports/batch-mint'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Batch passport minting failed.'));
    }
    return (await res.json()) as BatchMintResponse;
  }

  async exportBatchQrZipBlob(
    payload: BatchQrZipRequest,
    token?: string,
  ): Promise<{ blob: Blob; filename: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/passports/batch-qr-zip'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Failed to generate QR ZIP archive.'));
    }
    const disposition = res.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/i);
    return {
      blob: await res.blob(),
      filename: match?.[1] ?? 'avizaa-qr-batch.zip',
    };
  }

  async submitComplianceLead(payload: ComplianceLeadInput): Promise<ComplianceLeadResponse> {
    const res = await this.fetchImpl(this.url('/api/v1/public/leads'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to submit compliance audit request.'));
    }
    return (await res.json()) as ComplianceLeadResponse;
  }

  async fetchComplianceLeads(token?: string): Promise<ComplianceLeadRecord[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/leads'), {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load compliance audit leads.'));
    }
    const data = (await res.json()) as { leads: ComplianceLeadRecord[] };
    return data.leads;
  }

  async registerTenant(payload: RegisterTenantInput): Promise<AuthSession> {
    const res = await this.fetchImpl(this.url('/api/v1/auth/register-tenant'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Could not create workspace.'));
    }
    return (await res.json()) as AuthSession;
  }

  async changePassword(currentPassword: string, newPassword: string, token?: string): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/auth/change-password'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Failed to change password.'));
    }
  }

  async fetchTenantSettings(token?: string): Promise<TenantSettings> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/settings'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load workspace settings.'));
    }
    const data = (await res.json()) as { tenant: TenantSettings };
    return data.tenant;
  }

  async updateTenantSettings(
    patch: Partial<Pick<TenantSettings, 'name' | 'eoriNumber' | 'brandLogoUrl' | 'brandAccentHex' | 'supportEmail' | 'websiteUrl'>>,
    token?: string,
  ): Promise<TenantSettings> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/settings'), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to save workspace branding.'));
    }
    const data = (await res.json()) as { tenant: TenantSettings };
    return data.tenant;
  }

  async fetchTenantModels(token?: string): Promise<BatteryModelSummary[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/models'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load battery models.'));
    }
    const data = (await res.json()) as { models: BatteryModelSummary[] };
    return data.models;
  }

  async fetchTenantApiKeys(token?: string): Promise<TenantApiKeyRecord[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/api-keys'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load API keys.'));
    }
    const data = (await res.json()) as { apiKeys: TenantApiKeyRecord[] };
    return data.apiKeys;
  }

  async createTenantApiKey(
    label: string,
    token?: string,
  ): Promise<{ apiKey: { id: string; label: string; keyPrefix: string; plainTextKey: string }; warning: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/api-keys'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify({ label }),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to create API key.'));
    }
    return (await res.json()) as {
      apiKey: { id: string; label: string; keyPrefix: string; plainTextKey: string };
      warning: string;
    };
  }

  async revokeTenantApiKey(id: string, token?: string): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/tenant/api-keys/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to revoke API key.'));
    }
  }

  async fetchTenantTeam(token?: string): Promise<TenantTeamMember[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/team'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load team members.'));
    }
    const data = (await res.json()) as { members: TenantTeamMember[] };
    return data.members;
  }

  async addTenantTeamMember(
    payload: { email: string; password: string; role: 'TENANT_ADMIN' | 'TENANT_EDITOR' },
    token?: string,
  ): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/tenant/team'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to add team member.'));
    }
  }

  async updatePassport(
    passportId: string,
    patch: { isPublished?: boolean; batteryStatus?: string; modelName?: string },
    token?: string,
  ): Promise<TenantPassportSummary> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/passports/${encodeURIComponent(passportId)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to update passport.'));
    }
    const data = (await res.json()) as { passport: TenantPassportSummary };
    return data.passport;
  }

  async deletePassport(passportId: string, token?: string): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/passports/${encodeURIComponent(passportId)}`), {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to delete passport.'));
    }
  }

  async exportEuRegistryBlob(
    format: 'csv' | 'jsonld',
    token?: string,
  ): Promise<{ blob: Blob; filename: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/passports/registry-export?format=${format}`), {
      headers: { Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to export EU DPP Registry data.'));
    }
    return {
      blob: await res.blob(),
      filename: format === 'jsonld' ? 'avizaa-eu-dpp-registry.jsonld' : 'avizaa-eu-dpp-registry.csv',
    };
  }

  async updateLeadStatus(leadId: string, status: string, token?: string): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/leads/${encodeURIComponent(leadId)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to update lead status.'));
    }
  }

  async deleteLead(leadId: string, token?: string): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/leads/${encodeURIComponent(leadId)}`), {
      method: 'DELETE',
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to delete lead.'));
    }
  }

  async fetchPlatformTenants(token?: string): Promise<PlatformTenantSummary[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/platform/tenants'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load platform workspaces.'));
    }
    const data = (await res.json()) as { tenants: PlatformTenantSummary[] };
    return data.tenants;
  }

  async updatePlatformTenant(
    tenantId: string,
    patch: { planTier?: string; passportQuota?: number; status?: string },
    token?: string,
  ): Promise<void> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url(`/api/v1/platform/tenants/${encodeURIComponent(tenantId)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${authToken ?? ''}`,
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to update customer workspace plan.'));
    }
  }

  async submitAccessRequest(payload: AccessRequestInput): Promise<AccessRequestResponse> {
    const res = await this.fetchImpl(this.url('/api/v1/public/access-requests'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to submit accreditation request.'));
    }
    return (await res.json()) as AccessRequestResponse;
  }

  async fetchAccessRequests(token?: string): Promise<AccessRequestRecord[]> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(this.url('/api/v1/platform/access-requests'), {
      headers: { Accept: 'application/json', Authorization: `Bearer ${authToken ?? ''}` },
    });
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to load accreditation requests.'));
    }
    const data = (await res.json()) as { requests: AccessRequestRecord[] };
    return data.requests;
  }

  async reviewAccessRequest(
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    token?: string,
  ): Promise<{ id: string; status: string; userCreated: boolean; email: string; requestedRole: string }> {
    const authToken = await this.resolveToken(token);
    const res = await this.fetchImpl(
      this.url(`/api/v1/platform/access-requests/${encodeURIComponent(requestId)}/review`),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${authToken ?? ''}`,
        },
        body: JSON.stringify({ decision }),
      },
    );
    if (!res.ok) {
      throw new Error(await extractErrorMessage(res, 'Unable to review accreditation request.'));
    }
    return (await res.json()) as {
      id: string;
      status: string;
      userCreated: boolean;
      email: string;
      requestedRole: string;
    };
  }
}

export function createAvizaaDppClient(config?: AvizaaDppClientConfig): AvizaaDppClient {
  return new AvizaaDppClient(config);
}
