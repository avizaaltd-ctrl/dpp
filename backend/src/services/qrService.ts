import QRCode from 'qrcode';

const GTIN_REGEX = /^\d{8}$|^\d{12,14}$/;
const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9._-]{1,64}$/;

export function validateGs1Segments(
  gtin: string,
  batch: string,
  serial: string,
): { valid: true } | { valid: false; message: string } {
  if (!GTIN_REGEX.test(gtin)) {
    return {
      valid: false,
      message: 'GTIN (AI 01) must be 8, 12, 13, or 14 numeric digits.',
    };
  }
  if (!SAFE_SEGMENT_REGEX.test(batch)) {
    return {
      valid: false,
      message: 'Batch/Lot (AI 10) must be 1–64 alphanumeric/._- characters.',
    };
  }
  if (!SAFE_SEGMENT_REGEX.test(serial)) {
    return {
      valid: false,
      message: 'Serial Number (AI 21) must be 1–64 alphanumeric/._- characters.',
    };
  }
  return { valid: true };
}

export function buildGs1DigitalLinkUrl(
  baseUrl: string,
  gtin: string,
  batch: string,
  serial: string,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/01/${encodeURIComponent(gtin)}/10/${encodeURIComponent(batch)}/21/${encodeURIComponent(serial)}`;
}

export async function generateQrCodeSvg(gs1Url: string): Promise<string> {
  return QRCode.toString(gs1Url, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function generateQrCodePng(gs1Url: string, width = 320): Promise<Buffer> {
  const clampedWidth = Math.min(1024, Math.max(160, Math.round(width)));
  return QRCode.toBuffer(gs1Url, {
    type: 'png',
    width: clampedWidth,
    errorCorrectionLevel: 'M',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
