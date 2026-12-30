import {
  createAvizaaDppClient,
  type BatchMintRequest,
  type BatchQrZipRequest,
  type BmsTelemetryPayload,
  type ChatTurn,
  type ComplianceGapReport,
  type ComplianceLeadInput,
  type CreatePassportInput,
  type ExtractDatasheetRequest,
  type RegisterTenantInput,
  type TenantSettings,
  type UpsertFieldPayload,
} from '@avizaa/dpp-core';

// Re-export all shared domain types & GS1 helpers for web components
export * from '@avizaa/dpp-core';

// Shared same-origin web client instance (Mobile app configures baseUrl: 'https://dpp.avizaa.com')
export const webDppClient = createAvizaaDppClient({ baseUrl: '' });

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

export const fetchPublishedDirectory = () => webDppClient.fetchPublishedDirectory();
export const fetchCatalog = () => webDppClient.fetchCatalog();
export const fetchPassportByGs1 = (
  gtin: string,
  batch: string,
  serial: string,
  token: string | null,
) => webDppClient.fetchPassportByGs1(gtin, batch, serial, token);
export const loginAccount = (email: string, password: string) => webDppClient.login(email, password);
export const registerTenantAccount = (payload: RegisterTenantInput) => webDppClient.registerTenant(payload);
export const changeAccountPassword = (currentPassword: string, newPassword: string, token: string) =>
  webDppClient.changePassword(currentPassword, newPassword, token);

export const fetchTenantPassports = (token: string) => webDppClient.fetchTenantPassports(token);
export const fetchTenantModels = (token: string) => webDppClient.fetchTenantModels(token);
export const fetchTenantSettings = (token: string) => webDppClient.fetchTenantSettings(token);
export const updateTenantSettings = (
  patch: Partial<Pick<TenantSettings, 'name' | 'eoriNumber' | 'brandLogoUrl' | 'brandAccentHex' | 'supportEmail' | 'websiteUrl'>>,
  token: string,
) => webDppClient.updateTenantSettings(patch, token);

export const fetchTenantApiKeys = (token: string) => webDppClient.fetchTenantApiKeys(token);
export const createTenantApiKey = (label: string, token: string) =>
  webDppClient.createTenantApiKey(label, token);
export const revokeTenantApiKey = (id: string, token: string) =>
  webDppClient.revokeTenantApiKey(id, token);

export const fetchTenantTeam = (token: string) => webDppClient.fetchTenantTeam(token);
export const addTenantTeamMember = (
  payload: { email: string; password: string; role: 'TENANT_ADMIN' | 'TENANT_EDITOR' },
  token: string,
) => webDppClient.addTenantTeamMember(payload, token);

export const fetchPassportGapReport = (passportId: string, token: string) =>
  webDppClient.fetchPassportGapReport(passportId, token);
export const createTenantPassport = (payload: CreatePassportInput, token: string) =>
  webDppClient.createTenantPassport(payload, token);
export const updateTenantPassport = (
  passportId: string,
  patch: { isPublished?: boolean; batteryStatus?: string; modelName?: string },
  token: string,
) => webDppClient.updatePassport(passportId, patch, token);
export const deleteTenantPassport = (passportId: string, token: string) =>
  webDppClient.deletePassport(passportId, token);
export const upsertPassportFields = (
  passportId: string,
  fields: UpsertFieldPayload[],
  token: string,
) => webDppClient.upsertPassportFields(passportId, fields, token);
export const extractDatasheetWithLlm = (params: ExtractDatasheetRequest, token: string) =>
  webDppClient.extractDatasheet(params, token);
export const ingestBmsTelemetry = (payload: BmsTelemetryPayload, token: string) =>
  webDppClient.ingestBmsTelemetry(payload, token);
export const sendRepairDisposalChat = (params: {
  gtin: string;
  batch: string;
  serial: string;
  message: string;
  history: ChatTurn[];
  token: string | null;
}) => webDppClient.sendRepairDisposalChat(params);

export const batchMintPassports = (payload: BatchMintRequest, token: string) =>
  webDppClient.batchMintPassports(payload, token);
export const submitComplianceLead = (payload: ComplianceLeadInput) =>
  webDppClient.submitComplianceLead(payload);
export const fetchComplianceLeads = (token: string) =>
  webDppClient.fetchComplianceLeads(token);
export const updateComplianceLeadStatus = (leadId: string, status: string, token: string) =>
  webDppClient.updateLeadStatus(leadId, status, token);
export const deleteComplianceLead = (leadId: string, token: string) =>
  webDppClient.deleteLead(leadId, token);
export const fetchPlatformTenants = (token: string) =>
  webDppClient.fetchPlatformTenants(token);
export const updatePlatformTenant = (
  tenantId: string,
  patch: { planTier?: string; passportQuota?: number; status?: string },
  token: string,
) => webDppClient.updatePlatformTenant(tenantId, patch, token);

export const submitAccessRequest = (payload: Parameters<typeof webDppClient.submitAccessRequest>[0]) =>
  webDppClient.submitAccessRequest(payload);
export const fetchAccessRequests = (token: string) =>
  webDppClient.fetchAccessRequests(token);
export const reviewAccessRequest = (
  requestId: string,
  decision: 'APPROVED' | 'REJECTED',
  token: string,
) => webDppClient.reviewAccessRequest(requestId, decision, token);

export async function downloadBatchQrZip(
  payload: BatchQrZipRequest,
  token: string,
): Promise<string> {
  const { blob, filename } = await webDppClient.exportBatchQrZipBlob(payload, token);
  triggerBrowserBlobDownload(blob, filename);
  return filename;
}

export async function downloadEuRegistryExport(
  format: 'csv' | 'jsonld',
  token: string,
): Promise<string> {
  const { blob, filename } = await webDppClient.exportEuRegistryBlob(format, token);
  triggerBrowserBlobDownload(blob, filename);
  return filename;
}

export async function downloadPassportGapReport(
  passportId: string,
  format: 'pdf' | 'csv',
  token: string,
  fallbackFilename?: string,
): Promise<void> {
  const { blob, filename } = await webDppClient.exportPassportGapReportBlob(
    passportId,
    format,
    token,
  );
  triggerBrowserBlobDownload(blob, filename || fallbackFilename || `avizaa-gap-report.${format}`);
}

export async function downloadPreliminaryGapReport(
  title: string,
  gapReport: ComplianceGapReport,
  format: 'pdf' | 'csv',
  token: string,
): Promise<void> {
  const { blob, filename } = await webDppClient.exportPreliminaryGapReportBlob(
    title,
    gapReport,
    format,
    token,
  );
  triggerBrowserBlobDownload(blob, filename);
}
