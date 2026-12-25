import type { Gs1DigitalLinkIdentifiers } from './types.js';

export type ScanSource = 'QR' | 'NFC' | 'MANUAL';

export interface ScanResult {
  source: ScanSource;
  rawPayload: string;
  parsed: Gs1DigitalLinkIdentifiers;
  scannedAtIso: string;
}

export interface QrScannerAdapter {
  readonly platform: 'web' | 'ios' | 'android';
  isSupported(): Promise<boolean>;
  scanOnce(options?: { timeoutMs?: number }): Promise<ScanResult>;
  stop(): Promise<void>;
}

export interface NfcScannerAdapter {
  readonly platform: 'web' | 'ios' | 'android';
  isSupported(): Promise<boolean>;
  readGs1Tag(options?: { timeoutMs?: number }): Promise<ScanResult>;
  writeGs1Tag?(gs1Url: string): Promise<void>;
  stop(): Promise<void>;
}

export interface TokenStorageAdapter {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}
