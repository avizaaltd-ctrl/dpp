export type AccessTier = 'PUBLIC' | 'LEGITIMATE_INTEREST' | 'AUTHORITIES';
export type BatteryCategory = 'EV' | 'LMT' | 'INDUSTRIAL_GT_2KWH';
export type BatteryStatus = 'original' | 'repurposed' | 'reused' | 'remanufactured' | 'waste';

export interface Gs1DigitalLinkIdentifiers {
  gtin: string;
  batchLot: string;
  serialNumber: string;
  canonicalPath: string;
  rawInput: string;
}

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

export interface PassportBrand {
  name: string;
  eoriNumber: string | null;
  logoUrl: string | null;
  accentColor: string | null;
  supportEmail: string | null;
  websiteUrl: string | null;
}

export interface ResolvedPassportPayload {
  gs1DigitalLink: string;
  qrCodeUrls: {
    svg: string;
    png: string;
  };
  accessTierGranted: AccessTier;
  brand?: PassportBrand | null;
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
    isPlatformAdmin?: boolean;
  };
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  citedPoints?: number[];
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
  batteryStatus?: BatteryStatus;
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

export interface CreatePassportInput {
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
}

export interface BatchMintRequest {
  templatePassportId?: string;
  gtin?: string;
  modelCode?: string;
  modelName?: string;
  batteryCategory?: BatteryCategory | string;
  capacityKwh?: number;
  isRechargeable?: boolean;
  isStationaryBess?: boolean;
  hasBms?: boolean;
  batteryStatus?: BatteryStatus;
  isPublished?: boolean;
  serialsCsv?: string;
  defaultBatchLot?: string;
  batchLot?: string;
  serialPrefix?: string;
  startNumber?: number;
  padWidth?: number;
  count?: number;
}

export interface BatchMintedPassportItem {
  id: string;
  gtin: string;
  batchLot: string;
  serialNumber: string;
  gs1Path: string;
  gs1Url: string;
}

export interface BatchMintResponse {
  modelName: string;
  gtin: string;
  createdCount: number;
  skippedCount: number;
  invalidCount: number;
  skippedDuplicates: string[];
  invalidRows: Array<{ row: string; reason: string }>;
  passports: BatchMintedPassportItem[];
}

export interface BatchQrZipRequest {
  passportIds?: string[];
  batchLot?: string;
}

export interface ComplianceLeadInput {
  fullName: string;
  companyName: string;
  workEmail: string;
  batteryCategory: string;
  annualVolume: string;
  planInterest: string;
  notes?: string;
}

export interface ComplianceLeadResponse {
  leadId: string;
  status: string;
  message: string;
}

export interface ComplianceLeadRecord {
  id: string;
  fullName: string;
  companyName: string;
  workEmail: string;
  batteryCategory: string;
  annualVolume: string;
  planInterest: string;
  notes: string;
  status: string;
  createdAt: string;
}

export interface RegisterTenantInput {
  tenantName: string;
  tenantSlug: string;
  eoriNumber?: string | null;
  adminEmail: string;
  password: string;
}

export interface TenantSettings {
  id: string;
  slug: string;
  name: string;
  eoriNumber: string | null;
  contactEmail: string;
  status: string;
  planTier: string;
  passportQuota: number;
  passportCount?: number;
  modelCount?: number;
  brandLogoUrl: string | null;
  brandAccentHex: string | null;
  supportEmail: string | null;
  websiteUrl: string | null;
}

export interface BatteryModelSummary {
  id: string;
  gtin: string;
  modelCode: string;
  modelName: string;
  batteryCategory: string;
  capacityKwh: number;
  hasBms: boolean;
  unitCount: number;
  publishedCount: number;
  samplePassportId: string | null;
  createdAt: string;
}

export interface TenantApiKeyRecord {
  id: string;
  label: string;
  keyPrefix: string;
  scopes: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface TenantTeamMember {
  id: string;
  email: string;
  role: string;
  accessTier: AccessTier;
  createdAt: string;
}

export interface PlatformTenantSummary {
  id: string;
  slug: string;
  name: string;
  eoriNumber: string | null;
  contactEmail: string;
  status: string;
  planTier: string;
  passportQuota: number;
  passportCount: number;
  createdAt: string;
}

export interface AccessRequestInput {
  applicantType: 'INDIVIDUAL' | 'ORGANIZATION';
  fullName: string;
  organizationName?: string;
  email: string;
  password: string;
  requestedRole: 'LEGITIMATE_INTEREST' | 'AUTHORITIES';
  countryCode?: string;
  accreditationRef: string;
  notes?: string;
}

export interface AccessRequestResponse {
  requestId: string;
  status: string;
  message: string;
}

export interface AccessRequestRecord {
  id: string;
  applicantType: 'INDIVIDUAL' | 'ORGANIZATION';
  fullName: string;
  organizationName: string;
  email: string;
  requestedRole: 'LEGITIMATE_INTEREST' | 'AUTHORITIES';
  countryCode: string | null;
  accreditationRef: string;
  notes: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  reviewedAt: string | null;
  createdAt: string;
}


