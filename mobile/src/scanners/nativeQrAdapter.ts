import {
  parseGs1DigitalLink,
  type QrScannerAdapter,
  type ScanResult,
} from '@avizaa/dpp-core';

/**
 * Native iOS & Android QR / GS1 DataMatrix adapter implementing @avizaa/dpp-core's QrScannerAdapter.
 * Plug the `onBarcodeScanned` callback directly into Expo CameraView (`expo-camera`)
 * or `react-native-vision-camera`.
 */
export function createNativeQrAdapter(platform: 'ios' | 'android'): QrScannerAdapter & {
  handleCameraBarcode(rawValue: string): ScanResult | null;
} {
  let pendingResolve: ((result: ScanResult) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearPending = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    pendingResolve = null;
    pendingReject = null;
  };

  return {
    platform,
    async isSupported() {
      return true;
    },
    handleCameraBarcode(rawValue: string): ScanResult | null {
      const parsed = parseGs1DigitalLink(rawValue);
      if (!parsed) return null;

      const result: ScanResult = {
        source: 'QR',
        rawPayload: rawValue,
        parsed,
        scannedAtIso: new Date().toISOString(),
      };
      if (pendingResolve) {
        const resolve = pendingResolve;
        clearPending();
        resolve(result);
      }
      return result;
    },
    async scanOnce(options) {
      return new Promise<ScanResult>((resolve, reject) => {
        pendingResolve = resolve;
        pendingReject = reject;
        if (options?.timeoutMs) {
          timer = setTimeout(() => {
            const rej = pendingReject;
            clearPending();
            rej?.(new Error('QR scan timed out. Center the battery QR code in frame and retry.'));
          }, options.timeoutMs);
        }
      });
    },
    async stop() {
      if (pendingReject) {
        pendingReject(new Error('QR scan cancelled.'));
      }
      clearPending();
    },
  };
}
