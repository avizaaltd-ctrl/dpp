export type AccessTier = 'PUBLIC' | 'LEGITIMATE_INTEREST' | 'AUTHORITIES';
export type BatteryCategory = 'EV' | 'LMT' | 'INDUSTRIAL_GT_2KWH';

export interface PassportField {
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

export interface ResolvedPassportPayload {
  gs1DigitalLink: string;
  qrCodeUrls: {
    svg: string;
    png: string;
  };
  accessTierGranted: AccessTier;
  passport: {
    id: string;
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
    publishedAt: string | null;
  };
  fields: PassportField[];
  restrictedTiersAvailable: AccessTier[];
}

export interface PublicPassportDirectoryItem {
  gtin: string;
  batchLot: string;
  serialNumber: string;
  modelName: string;
  modelCode: string;
  batteryCategory: string;
  capacityKwh: number;
  hasBms: boolean;
  batteryStatus: string;
  gs1Path: string;
}

export interface TenantPassportSummary {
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

export interface CatalogDataPoint {
  pointNumber: number;
  code: string;
  label: string;
  section: string;
  annexReference: string;
  accessTier: AccessTier;
  valueType: string;
  evRule: string;
  lmtRule: string;
  industrialRule: string;
  requiresBms: boolean;
  dormantFeb2027: boolean;
  isRepetition: boolean;
  requiresDocHash: boolean;
}

export interface GapItem {
  pointNumber: number;
  code: string;
  label: string;
  accessTier: AccessTier;
  annexReference: string;
  reason: string;
}

export interface ComplianceGapReport {
  regulatoryBaseline: string;
  deadline: string;
  batteryCategory: BatteryCategory;
  hasBms: boolean;
  isRechargeable: boolean;
  isStationaryBess: boolean;
  readinessScorePercent: number;
  compliantForFeb2027: boolean;
  summary: {
    requiredCount: number;
    populatedRequiredCount: number;
    missingMandatoryCount: number;
    missingBmsCount: number;
    missingIntegrityHashCount: number;
    dormantFeb2027Count: number;
  };
  missingMandatory: GapItem[];
  missingBmsFields: GapItem[];
  missingDocumentIntegrityHashes: GapItem[];
  dormantFeb2027: Array<{
    pointNumber: number;
    code: string;
    label: string;
    populated: boolean;
    note: string;
  }>;
}

export interface ExtractedFieldItem {
  pointNumber: number;
  code: string;
  label: string;
  accessTier: AccessTier;
  value: unknown;
  unit: string | null;
  documentUrl: string | null;
  integritySha256: string | null;
  confidence: number;
}

export interface PdfExtractionResponse {
  jobId: string;
  llmModel: string;
  pagesParsed: number;
  extractedFields: ExtractedFieldItem[];
  unmappedNotes: string[];
  gapReport: ComplianceGapReport;
}

export interface UpsertFieldPayload {
  pointNumber: number;
  fieldKey?: string;
  value?: unknown;
  unit?: string | null;
  documentUrl?: string | null;
  integritySha256?: string | null;
  accessTier?: AccessTier;
  source?: 'MANUAL' | 'LLM_EXTRACTED' | 'BMS_SYNC';
}

export interface AuthSession {
  token: string;
  user: {
    id: string;
    tenantId: string | null;
    email: string;
    role: string;
    accessTier: AccessTier;
    organizationName: string;
  };
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  citedPoints?: number[];
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({ message: fallback }));
  return typeof err.message === 'string' ? err.message : fallback;
}

export async function fetchPublishedDirectory(): Promise<PublicPassportDirectoryItem[]> {
  const res = await fetch('/api/v1/public/passports', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not load published battery passports.'));
  }
  const data = (await res.json()) as { passports: PublicPassportDirectoryItem[] };
  return data.passports;
}

export async function fetchCatalog(): Promise<CatalogDataPoint[]> {
  const res = await fetch('/api/v1/catalog', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not load EU 72-point catalog.'));
  }
  const data = (await res.json()) as { dataPoints: CatalogDataPoint[] };
  return data.dataPoints;
}

export async function fetchPassportByGs1(
  gtin: string,
  batch: string,
  serial: string,
  token: string | null,
): Promise<ResolvedPassportPayload> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(
    `/01/${encodeURIComponent(gtin)}/10/${encodeURIComponent(batch)}/21/${encodeURIComponent(serial)}?format=json`,
    { headers },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `HTTP ${res.status}`));
  }
  return (await res.json()) as ResolvedPassportPayload;
}

export async function loginAccount(email: string, password: string): Promise<AuthSession> {
  const res = await fetch('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Invalid email or password.'));
  }
  return (await res.json()) as AuthSession;
}

export async function fetchTenantPassports(token: string): Promise<TenantPassportSummary[]> {
  const res = await fetch('/api/v1/passports', {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Unable to load tenant passports.'));
  }
  const data = (await res.json()) as { passports: TenantPassportSummary[] };
  return data.passports;
}

export async function fetchPassportGapReport(
  passportId: string,
  token: string,
): Promise<{ passportId: string; uniqueIdentifier: string; gapReport: ComplianceGapReport }> {
  const res = await fetch(`/api/v1/passports/${encodeURIComponent(passportId)}/gap-report`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Unable to generate Compliance Gap Report.'));
  }
  return (await res.json()) as {
    passportId: string;
    uniqueIdentifier: string;
    gapReport: ComplianceGapReport;
  };
}

export async function createTenantPassport(
  payload: {
    gtin: string;
    modelCode: string;
    modelName: string;
    batteryCategory: string;
    capacityKwh: number;
    isRechargeable: boolean;
    isStationaryBess: boolean;
    hasBms: boolean;
    batchLot: string;
    serialNumber: string;
    batteryStatus: string;
    isPublished: boolean;
    fields: UpsertFieldPayload[];
  },
  token: string,
): Promise<TenantPassportSummary> {
  const res = await fetch('/api/v1/passports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to create battery passport.'));
  }
  const data = (await res.json()) as { passport: TenantPassportSummary };
  return data.passport;
}

export async function upsertPassportFields(
  passportId: string,
  fields: UpsertFieldPayload[],
  token: string,
): Promise<{ passportId: string; fields: PassportField[] }> {
  const res = await fetch(`/api/v1/passports/${encodeURIComponent(passportId)}/fields`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save passport fields.'));
  }
  return (await res.json()) as { passportId: string; fields: PassportField[] };
}

export async function extractDatasheetWithLlm(
  params: {
    file?: File | null;
    datasheetText?: string;
    batteryCategory: BatteryCategory;
    capacityKwh: number;
    hasBms: boolean;
    isRechargeable: boolean;
    isStationaryBess: boolean;
    passportId?: string;
  },
  token: string,
): Promise<PdfExtractionResponse> {
  const form = new FormData();
  form.append('batteryCategory', params.batteryCategory);
  form.append('capacityKwh', String(params.capacityKwh));
  form.append('hasBms', String(params.hasBms));
  form.append('isRechargeable', String(params.isRechargeable));
  form.append('isStationaryBess', String(params.isStationaryBess));
  if (params.passportId) {
    form.append('passportId', params.passportId);
  }
  if (params.file) {
    form.append('file', params.file);
  } else if (params.datasheetText) {
    form.append('datasheetText', params.datasheetText);
  }

  const res = await fetch('/api/v1/extract/pdf', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: form,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'PDF extraction failed.'));
  }
  return (await res.json()) as PdfExtractionResponse;
}

export interface BmsTelemetryPayload {
  passportId?: string;
  gtin?: string;
  batchLot?: string;
  serialNumber?: string;
  socePct?: number;
  remainingCapacityAh?: number;
  remainingPowerW?: number;
  remainingRoundTripEfficiencyPct?: number;
  selfDischargeRatePctPerMonth?: number;
  ohmicResistanceOhm?: number;
  batteryStatus?: 'original' | 'repurposed' | 'reused' | 'remanufactured' | 'waste';
  chargeDischargeCycles?: number;
  negativeEvents?: Array<{
    timestamp: string;
    type: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    note?: string;
  }>;
  operatingEnvironment?: {
    avgTempC: number;
    minRecordedC: number;
    maxRecordedC: number;
  };
  stateOfCharge?: {
    currentSocPct: number;
    deepDischargeEvents: number;
  };
}

export interface BmsTelemetryResponse {
  passportId: string;
  uniqueIdentifier: string;
  gs1Path: string;
  source: string;
  accessTierEnforced: AccessTier;
  updatedPoints: number[];
  recordedAt: string;
  gapReport: ComplianceGapReport;
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPassportGapReport(
  passportId: string,
  format: 'pdf' | 'csv',
  token: string,
  fallbackFilename?: string,
): Promise<void> {
  const res = await fetch(
    `/api/v1/passports/${encodeURIComponent(passportId)}/gap-report/export?format=${format}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Failed to export ${format.toUpperCase()} report.`));
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] ?? fallbackFilename ?? `avizaa-gap-report.${format}`;
  triggerBrowserBlobDownload(blob, filename);
}

export async function downloadPreliminaryGapReport(
  title: string,
  gapReport: ComplianceGapReport,
  format: 'pdf' | 'csv',
  token: string,
): Promise<void> {
  const res = await fetch(`/api/v1/gap-report/export?format=${format}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title, gapReport }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Failed to export ${format.toUpperCase()} report.`));
  }
  const blob = await res.blob();
  triggerBrowserBlobDownload(blob, `avizaa-gap-report-preliminary.${format}`);
}

export async function ingestBmsTelemetry(
  payload: BmsTelemetryPayload,
  token: string,
): Promise<BmsTelemetryResponse> {
  const res = await fetch('/api/v1/bms/telemetry', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'BMS telemetry ingestion failed.'));
  }
  return (await res.json()) as BmsTelemetryResponse;
}

export async function sendRepairDisposalChat(params: {
  gtin: string;
  batch: string;
  serial: string;
  message: string;
  history: ChatTurn[];
  token: string | null;
}): Promise<{ accessTierUsed: AccessTier; reply: string; citedPoints: number[]; fallbackMode: boolean }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (params.token) {
    headers.Authorization = `Bearer ${params.token}`;
  }

  const res = await fetch(
    `/api/v1/passports/${encodeURIComponent(params.gtin)}/${encodeURIComponent(params.batch)}/${encodeURIComponent(params.serial)}/chat`,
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
    throw new Error(await parseErrorMessage(res, 'Chat service unavailable.'));
  }
  return (await res.json()) as {
    accessTierUsed: AccessTier;
    reply: string;
    citedPoints: number[];
    fallbackMode: boolean;
  };
}
