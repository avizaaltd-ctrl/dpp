import { describe, expect, it, vi } from 'vitest';
import {
  buildGs1Path,
  buildGs1Url,
  buildNdefUriPayload,
  createAvizaaDppClient,
  parseGs1DigitalLink,
  parseNdefUriRecord,
  validateGs1Segments,
} from '@avizaa/dpp-core';

describe('@avizaa/dpp-core GS1, NFC NDEF & Client utilities', () => {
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

  it('resolves scanned GS1 payloads with Bearer token via AvizaaDppClient', async () => {
    let token: string | null = null;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return new Response(
          JSON.stringify({
            token: 'jwt-client-123',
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
      expect(headers.get('Authorization')).toBe('Bearer jwt-client-123');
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

    const client = createAvizaaDppClient({
      baseUrl: 'https://dpp.avizaa.com',
      fetchImpl: mockFetch,
      getToken: () => token,
    });

    const session = await client.login('tech@avizaa.com', 'secret');
    token = session.token;

    const resolved = await client.resolveScannedPayload('(01)04012345678901(10)BATCH2027A(21)SN000142');
    expect(resolved.accessTierGranted).toBe('LEGITIMATE_INTEREST');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
