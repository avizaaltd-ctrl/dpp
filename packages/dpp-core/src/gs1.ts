import type { Gs1DigitalLinkIdentifiers } from './types.js';

const GTIN_REGEX = /^\d{8}$|^\d{12,14}$/;
const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Standard NFC Forum URI Record Identifier Codes (RTD-URI 1.0).
 * Used to decode and encode NDEF URI payloads on physical NFC tags (NTAG 213/215/216).
 */
const NDEF_URI_PREFIXES: Record<number, string> = {
  0x00: '',
  0x01: 'http://www.',
  0x02: 'https://www.',
  0x03: 'http://',
  0x04: 'https://',
};

export function validateGs1Segments(
  gtin: string,
  batchLot: string,
  serialNumber: string,
): { valid: true } | { valid: false; message: string } {
  if (!GTIN_REGEX.test(gtin)) {
    return { valid: false, message: 'GTIN (AI 01) must be 8, 12, 13, or 14 numeric digits.' };
  }
  if (!SAFE_SEGMENT_REGEX.test(batchLot)) {
    return { valid: false, message: 'Batch/Lot (AI 10) must be 1–64 alphanumeric/._- characters.' };
  }
  if (!SAFE_SEGMENT_REGEX.test(serialNumber)) {
    return { valid: false, message: 'Serial (AI 21) must be 1–64 alphanumeric/._- characters.' };
  }
  return { valid: true };
}

export function buildGs1Path(gtin: string, batchLot: string, serialNumber: string): string {
  return `/01/${encodeURIComponent(gtin)}/10/${encodeURIComponent(batchLot)}/21/${encodeURIComponent(serialNumber)}`;
}

export function buildGs1Url(
  baseUrl: string,
  gtin: string,
  batchLot: string,
  serialNumber: string,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}${buildGs1Path(gtin, batchLot, serialNumber)}`;
}

/**
 * Parses any real-world QR code, NFC URI, or GS1 element string into canonical
 * EU Battery Passport identifiers:
 *  - Full URL:        https://dpp.avizaa.com/01/04012345678901/10/BATCH2027A/21/SN000142
 *  - Relative path:   /01/04012345678901/10/BATCH2027A/21/SN000142
 *  - Human GS1:       (01)04012345678901(10)BATCH2027A(21)SN000142
 *  - Raw GS1 barcode: 010401234567890110BATCH2027A\x1d21SN000142
 */
export function parseGs1DigitalLink(rawInput: string): Gs1DigitalLinkIdentifiers | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. URL or path form: .../01/{gtin}/10/{batch}/21/{serial}
  const pathMatch = trimmed.match(/\/01\/([^/?#]+)\/10\/([^/?#]+)\/21\/([^/?#]+)/i);
  if (pathMatch) {
    const gtin = decodeURIComponent(pathMatch[1]);
    const batchLot = decodeURIComponent(pathMatch[2]);
    const serialNumber = decodeURIComponent(pathMatch[3]);
    if (validateGs1Segments(gtin, batchLot, serialNumber).valid) {
      return {
        gtin,
        batchLot,
        serialNumber,
        canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
        rawInput: trimmed,
      };
    }
  }

  // 2. Parenthesized GS1 element string: (01)04012345678901(10)BATCH2027A(21)SN000142
  const parenMatch = trimmed.match(/\(01\)(\d{8}|\d{12,14})\(10\)([^()]+)\(21\)([^()]+)/);
  if (parenMatch) {
    const [, gtin, batchLot, serialNumber] = parenMatch;
    if (validateGs1Segments(gtin, batchLot, serialNumber).valid) {
      return {
        gtin,
        batchLot,
        serialNumber,
        canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
        rawInput: trimmed,
      };
    }
  }

  // 3. Raw GS1 DataMatrix / FNC1 (\x1d) element string: 01<14-digit-gtin>10<batch>\x1d21<serial>
  const cleanFnc1 = trimmed.replace(/^\]d2|^\]Q3/i, '');
  const fncMatch = cleanFnc1.match(/^01(\d{14})10([^\x1d]+)\x1d21([^\x1d]+)$/);
  if (fncMatch) {
    const [, gtin, batchLot, serialNumber] = fncMatch;
    if (validateGs1Segments(gtin, batchLot, serialNumber).valid) {
      return {
        gtin,
        batchLot,
        serialNumber,
        canonicalPath: buildGs1Path(gtin, batchLot, serialNumber),
        rawInput: trimmed,
      };
    }
  }

  return null;
}

/**
 * Decodes an NFC Forum NDEF URI record payload (first byte = prefix code, rest = UTF-8 URI suffix)
 * and parses it into GS1 Digital Link identifiers.
 */
export function parseNdefUriRecord(payloadBytes: Uint8Array | number[]): {
  uri: string;
  gs1: Gs1DigitalLinkIdentifiers | null;
} {
  const bytes = payloadBytes instanceof Uint8Array ? payloadBytes : Uint8Array.from(payloadBytes);
  if (bytes.length === 0) {
    return { uri: '', gs1: null };
  }
  const prefixCode = bytes[0];
  const prefix = NDEF_URI_PREFIXES[prefixCode] ?? '';
  const suffix = new TextDecoder('utf-8').decode(bytes.subarray(1));
  const uri = `${prefix}${suffix}`;
  return {
    uri,
    gs1: parseGs1DigitalLink(uri),
  };
}

/**
 * Encodes a GS1 Digital Link URL into a standard NFC Forum RTD-URI NDEF payload
 * ready to write onto physical battery NFC tags via react-native-nfc-manager or Web NFC.
 */
export function buildNdefUriPayload(gs1Url: string): Uint8Array {
  let prefixCode = 0x00;
  let remainder = gs1Url;

  if (gs1Url.startsWith('https://www.')) {
    prefixCode = 0x02;
    remainder = gs1Url.slice('https://www.'.length);
  } else if (gs1Url.startsWith('http://www.')) {
    prefixCode = 0x01;
    remainder = gs1Url.slice('http://www.'.length);
  } else if (gs1Url.startsWith('https://')) {
    prefixCode = 0x04;
    remainder = gs1Url.slice('https://'.length);
  } else if (gs1Url.startsWith('http://')) {
    prefixCode = 0x03;
    remainder = gs1Url.slice('http://'.length);
  }

  const encodedRemainder = new TextEncoder().encode(remainder);
  const result = new Uint8Array(1 + encodedRemainder.length);
  result[0] = prefixCode;
  result.set(encodedRemainder, 1);
  return result;
}
