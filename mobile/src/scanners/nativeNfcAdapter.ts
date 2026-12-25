import {
  buildNdefUriPayload,
  parseNdefUriRecord,
  type NfcScannerAdapter,
  type ScanResult,
} from '@avizaa/dpp-core';

/**
 * Minimal structural interface matching react-native-nfc-manager so this module stays
 * strongly typed and decoupled from native bindings until compiled inside Expo / RN.
 */
export interface ReactNativeNfcManagerLike {
  isSupported(): Promise<boolean>;
  start(): Promise<void>;
  requestTechnology(tech: unknown): Promise<void>;
  cancelTechnologyRequest(): Promise<void>;
  getTag(): Promise<{
    ndefMessage?: Array<{ tnf?: number; type?: number[]; payload?: number[] }>;
  } | null>;
  ndefHandler: {
    writeNdefMessage(bytes: number[]): Promise<void>;
  };
}

export interface NativeNfcAdapterOptions {
  platform: 'ios' | 'android';
  nfcManager: ReactNativeNfcManagerLike;
  ndefTechnologyToken: unknown;
  encodeNdefMessage?: (uriRecordPayload: Uint8Array) => number[];
}

/**
 * Native iOS & Android NFC adapter implementing @avizaa/dpp-core's NfcScannerAdapter.
 * - Reads standard NTAG 213/215/216 NDEF URI tags and extracts EU Battery Passport GS1 Digital Links.
 * - Optionally writes GS1 Digital Link NDEF URI records onto blank NFC battery stickers on the factory floor.
 */
export function createNativeNfcAdapter(options: NativeNfcAdapterOptions): NfcScannerAdapter {
  const { platform, nfcManager, ndefTechnologyToken, encodeNdefMessage } = options;

  return {
    platform,
    async isSupported() {
      return nfcManager.isSupported();
    },
    async readGs1Tag() {
      await nfcManager.start();
      try {
        await nfcManager.requestTechnology(ndefTechnologyToken);
        const tag = await nfcManager.getTag();
        const records = tag?.ndefMessage ?? [];

        for (const record of records) {
          if (!record.payload || record.payload.length === 0) continue;
          const decoded = parseNdefUriRecord(record.payload);
          if (decoded.gs1) {
            return {
              source: 'NFC',
              rawPayload: decoded.uri,
              parsed: decoded.gs1,
              scannedAtIso: new Date().toISOString(),
            } satisfies ScanResult;
          }
        }

        throw new Error('NFC tag detected, but it does not contain a valid EU Battery Passport GS1 URI.');
      } finally {
        await nfcManager.cancelTechnologyRequest().catch(() => undefined);
      }
    },
    async writeGs1Tag(gs1Url: string) {
      if (!encodeNdefMessage) {
        throw new Error('Provide Ndef.encodeMessage helper to write physical NFC tags.');
      }
      await nfcManager.start();
      try {
        await nfcManager.requestTechnology(ndefTechnologyToken);
        const uriPayload = buildNdefUriPayload(gs1Url);
        const encoded = encodeNdefMessage(uriPayload);
        await nfcManager.ndefHandler.writeNdefMessage(encoded);
      } finally {
        await nfcManager.cancelTechnologyRequest().catch(() => undefined);
      }
    },
    async stop() {
      await nfcManager.cancelTechnologyRequest().catch(() => undefined);
    },
  };
}
