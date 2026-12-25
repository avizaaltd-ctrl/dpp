import { describe, expect, it, vi } from 'vitest';
import {
  buildGs1Path,
  buildGs1Url,
  buildNdefUriPayload,
  createAvizaaDppClient,
  parseGs1DigitalLink,
  parseNdefUriRecord,
  validateGs1Segments,
  type TokenStorageAdapter,
} from '@avizaa/dpp-core';
import {
  createNativeNfcAdapter,
  type ReactNativeNfcManagerLike,
} from '../../mobile/src/scanners/nativeNfcAdapter.js';
import { createNativeQrAdapter } from '../../mobile/src/scanners/nativeQrAdapter.js';
import { createMobileDppService } from '../../mobile/src/services/dppMobileClient.js';

describe('@avizaa/dpp-core GS1 & NFC NDEF utilities', () => {
  it('parses full HTTPS GS1 Digital Link URLs', () => {
    const parsed = parseGs1DigitalLink(
      'https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142?ref=qr',
    );
    expect(parsed).toMatchObject({
      gtin: '04012345678901',
      batchLot: 'BATCH2027A',
      serialNumber: 'SN000142',
      canonicalPath: '/01/04012345678901/10/BATCH2027A/21/SN000142',
    });
  });

  it('parses relative GS1 paths, parenthesized strings, and raw FNC1 DataMatrix payloads', () => {
    const rel = parseGs1DigitalLink('/01/04012345678994/10/BESS2027Q1/21/IND88001');
    expect(rel?.canonicalPath).toBe('/01/04012345678994/10/BESS2027Q1/21/IND88001');

    const paren = parseGs1DigitalLink('(01)04012345678901(10)BATCH2027A(21)SN000142');
    expect(paren?.canonicalPath).toBe('/01/04012345678901/10/BATCH2027A/21/SN000142');

    const fnc1 = parseGs1DigitalLink(']d2010401234567890110BATCH2027A\x1d21SN000142');
    expect(fnc1?.canonicalPath).toBe('/01/04012345678901/10/BATCH2027A/21/SN000142');
  });

  it('rejects malformed GTIN or non-GS1 payloads', () => {
    expect(validateGs1Segments('123', 'BATCH', 'SN1').valid).toBe(false);
    expect(parseGs1DigitalLink('https://example.com/not-a-passport')).toBeNull();
    expect(parseGs1DigitalLink('')).toBeNull();
  });

  it('encodes and decodes NFC Forum RTD-URI NDEF payloads losslessly', () => {
    const url = buildGs1Url('https://dpp.avizaa.com/', '04012345678901', 'BATCH2027A', 'SN000142');
    expect(url).toBe('https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142');

    const ndefPayload = buildNdefUriPayload(url);
    expect(ndefPayload[0]).toBe(0x04); // https:// prefix code

    const decoded = parseNdefUriRecord(ndefPayload);
    expect(decoded.uri).toBe(url);
    expect(decoded.gs1?.canonicalPath).toBe(buildGs1Path('04012345678901', 'BATCH2027A', 'SN000142'));
  });
});

describe('Mobile Scanner Adapters & Client (@avizaa/dpp-core + mobile/)', () => {
  it('resolves a GS1 QR barcode via createNativeQrAdapter', async () => {
    const qr = createNativeQrAdapter('ios');
    expect(await qr.isSupported()).toBe(true);

    const scanPromise = qr.scanOnce({ timeoutMs: 2000 });
    // Non-GS1 noise should be ignored
    expect(qr.handleCameraBarcode('https://random.example/menu')).toBeNull();

    const accepted = qr.handleCameraBarcode('(01)04012345678901(10)BATCH2027A(21)SN000142');
    expect(accepted?.source).toBe('QR');

    const result = await scanPromise;
    expect(result.parsed.canonicalPath).toBe('/01/04012345678901/10/BATCH2027A/21/SN000142');
  });

  it('reads and writes NFC NDEF URI tags via createNativeNfcAdapter', async () => {
    const gs1Url = 'https://dpp.avizaa.com/01/04012345678994/10/BESS2027Q1/21/IND88001';
    const rawPayload = Array.from(buildNdefUriPayload(gs1Url));
    const writeNdefMessage = vi.fn().mockResolvedValue(undefined);
    const cancelTechnologyRequest = vi.fn().mockResolvedValue(undefined);

    const mockNfcManager: ReactNativeNfcManagerLike = {
      isSupported: vi.fn().mockResolvedValue(true),
      start: vi.fn().mockResolvedValue(undefined),
      requestTechnology: vi.fn().mockResolvedValue(undefined),
      cancelTechnologyRequest,
      getTag: vi.fn().mockResolvedValue({
        ndefMessage: [{ tnf: 1, type: [0x55], payload: rawPayload }],
      }),
      ndefHandler: { writeNdefMessage },
    };

    const nfc = createNativeNfcAdapter({
      platform: 'android',
      nfcManager: mockNfcManager,
      ndefTechnologyToken: 'Ndef',
      encodeNdefMessage: (bytes) => Array.from(bytes),
    });

    expect(await nfc.isSupported()).toBe(true);
    const readResult = await nfc.readGs1Tag();
    expect(readResult.source).toBe('NFC');
    expect(readResult.parsed.serialNumber).toBe('IND88001');
    expect(cancelTechnologyRequest).toHaveBeenCalledTimes(1);

    await nfc.writeGs1Tag?.(gs1Url);
    expect(writeNdefMessage).toHaveBeenCalledWith(rawPayload);
    expect(cancelTechnologyRequest).toHaveBeenCalledTimes(2);
  });

  it('persists auth session in TokenStorageAdapter and resolves scanned payloads', async () => {
    const memory = new Map<string, string>();
    const storage: TokenStorageAdapter = {
      async getItem(k) {
        return memory.get(k) ?? null;
      },
      async setItem(k, v) {
        memory.set(k, v);
      },
      async removeItem(k) {
        memory.delete(k);
      },
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return new Response(
          JSON.stringify({
            token: 'jwt-mobile-123',
            user: {
              id: 'u-1',
              tenantId: 't-1',
              email: 'tech@avizaa.com',
              role: 'REPAIRER',
              accessTier: 'LEGITIMATE_INTEREST',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer jwt-mobile-123');
      return new Response(
        JSON.stringify({
          passportId: 'p-1',
          gs1DigitalLink: '/01/04012345678901/10/BATCH2027A/21/SN000142',
          accessTierGranted: 'LEGITIMATE_INTEREST',
          dataPoints: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const service = createMobileDppService({
      apiBaseUrl: 'https://dpp.avizaa.com',
      storage,
    });
    // Also verify standalone client with custom fetchImpl & resolveScannedPayload
    const client = createAvizaaDppClient({
      baseUrl: 'https://dpp.avizaa.com',
      fetchImpl: mockFetch,
      getToken: async () => (await service.loadSession())?.token ?? null,
    });

    const session = await client.login('tech@avizaa.com', 'secret');
    await storage.setItem('avizaa_dpp_mobile_session', JSON.stringify(session));

    const resolved = await client.resolveScannedPayload('(01)04012345678901(10)BATCH2027A(21)SN000142');
    expect(resolved.accessTierGranted).toBe('LEGITIMATE_INTEREST');
    expect(mockFetch).toHaveBeenCalledTimes(2);

    await service.signOut();
    expect(await service.loadSession()).toBeNull();
  });
});
