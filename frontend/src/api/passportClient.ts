export type AccessTier = 'PUBLIC' | 'LEGITIMATE_INTEREST' | 'AUTHORITIES';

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
    batteryCategory: 'EV' | 'LMT' | 'INDUSTRIAL_GT_2KWH';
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

export async function fetchPublishedDirectory(): Promise<PublicPassportDirectoryItem[]> {
  const res = await fetch('/api/v1/public/passports', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('Could not load published battery passports.');
  }
  const data = (await res.json()) as { passports: PublicPassportDirectoryItem[] };
  return data.passports;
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
    const err = await res.json().catch(() => ({ message: 'Battery passport not found.' }));
    throw new Error(err.message ?? `HTTP ${res.status}`);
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
    const err = await res.json().catch(() => ({ message: 'Login failed.' }));
    throw new Error(err.message ?? 'Invalid email or password.');
  }
  return (await res.json()) as AuthSession;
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
    const err = await res.json().catch(() => ({ message: 'Chat service unavailable.' }));
    throw new Error(err.message ?? 'Chat request failed.');
  }
  return (await res.json()) as {
    accessTierUsed: AccessTier;
    reply: string;
    citedPoints: number[];
    fallbackMode: boolean;
  };
}
