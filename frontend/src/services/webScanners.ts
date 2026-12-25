import {
  parseGs1DigitalLink,
  type NfcScannerAdapter,
  type ScanResult,
} from '@avizaa/dpp-core';

interface WebNdefRecord {
  recordType: string;
  data?: DataView;
}

interface WebNdefReadingEvent {
  message: { records: WebNdefRecord[] };
}

interface WebNdefReader {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  write(message: { records: Array<{ recordType: string; data: string }> }): Promise<void>;
  onreading: ((event: WebNdefReadingEvent) => void) | null;
  onreadingerror: (() => void) | null;
}

declare global {
  interface Window {
    NDEFReader?: new () => WebNdefReader;
  }
}

/**
 * Browser Web NFC adapter implementing @avizaa/dpp-core's NfcScannerAdapter.
 * Supported on Android Chrome over HTTPS/localhost; gracefully reports unsupported on desktop/iOS Safari.
 */
export function createWebNfcAdapter(): NfcScannerAdapter {
  let controller: AbortController | null = null;

  return {
    platform: 'web',
    async isSupported() {
      return typeof window !== 'undefined' && typeof window.NDEFReader === 'function';
    },
    async readGs1Tag(options) {
      if (typeof window === 'undefined' || typeof window.NDEFReader !== 'function') {
        throw new Error(
          'Web NFC is not supported in this browser. Use Android Chrome or the Avizaa DPP Native Mobile App for hardware NFC scanning.',
        );
      }
      controller = new AbortController();
      const reader = new window.NDEFReader();

      return new Promise<ScanResult>((resolve, reject) => {
        const timeout = options?.timeoutMs
          ? setTimeout(() => {
              controller?.abort();
              reject(new Error('NFC scan timed out. Hold phone close to the battery NFC tag and retry.'));
            }, options.timeoutMs)
          : null;

        reader.onreading = (event) => {
          const decoder = new TextDecoder('utf-8');
          for (const rec of event.message.records) {
            if (!rec.data) continue;
            const raw = decoder.decode(rec.data);
            const parsed = parseGs1DigitalLink(raw);
            if (parsed) {
              if (timeout) clearTimeout(timeout);
              controller?.abort();
              resolve({
                source: 'NFC',
                rawPayload: raw,
                parsed,
                scannedAtIso: new Date().toISOString(),
              });
              return;
            }
          }
          if (timeout) clearTimeout(timeout);
          controller?.abort();
          reject(new Error('NFC tag read, but no valid EU Battery Passport GS1 Digital Link was found.'));
        };

        reader.onreadingerror = () => {
          if (timeout) clearTimeout(timeout);
          reject(new Error('Could not read NFC tag. Reposition device over the tag and try again.'));
        };

        reader.scan({ signal: controller?.signal }).catch((err) => {
          if (timeout) clearTimeout(timeout);
          reject(err instanceof Error ? err : new Error('Failed to start Web NFC scan.'));
        });
      });
    },
    async stop() {
      controller?.abort();
      controller = null;
    },
  };
}
