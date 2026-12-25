import jsQR from 'jsqr';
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
          'Web NFC is not supported in this browser. Use Android Chrome or the Avizaa DPP Flutter Mobile App for hardware NFC scanning.',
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

export interface WebCameraQrController {
  start(
    videoElement: HTMLVideoElement,
    callbacks: {
      onValidScan: (result: ScanResult) => void;
      onNonGs1Qr?: (rawText: string) => void;
      onError: (message: string) => void;
    },
  ): Promise<void>;
  stop(): void;
}

/**
 * Live browser camera QR scanner powered by getUserMedia + jsQR + @avizaa/dpp-core.
 * Works across macOS Safari/Chrome/Firefox, iOS Safari, and Android Chrome.
 */
export function createWebCameraQrController(): WebCameraQrController {
  let stream: MediaStream | null = null;
  let rafId: number | null = null;
  let active = false;
  let lastFrameAt = 0;

  function stop() {
    active = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
  }

  return {
    async start(videoElement, callbacks) {
      stop();
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        callbacks.onError('Camera access is unavailable in this browser context (requires HTTPS or localhost).');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access in your browser settings or upload a QR image.'
            : err instanceof Error
              ? err.message
              : 'Could not open camera.';
        callbacks.onError(msg);
        return;
      }

      videoElement.srcObject = stream;
      videoElement.setAttribute('playsinline', 'true');
      await videoElement.play();

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        stop();
        callbacks.onError('Could not initialize 2D canvas for QR frame decoding.');
        return;
      }

      active = true;
      const tick = (now: number) => {
        if (!active) return;
        if (now - lastFrameAt >= 150 && videoElement.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          lastFrameAt = now;
          const width = videoElement.videoWidth;
          const height = videoElement.videoHeight;
          if (width > 0 && height > 0) {
            canvas.width = width;
            canvas.height = height;
            ctx.drawImage(videoElement, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const code = jsQR(imageData.data, width, height, { inversionAttempts: 'dontInvert' });
            if (code?.data) {
              const parsed = parseGs1DigitalLink(code.data);
              if (parsed) {
                stop();
                callbacks.onValidScan({
                  source: 'QR',
                  rawPayload: code.data,
                  parsed,
                  scannedAtIso: new Date().toISOString(),
                });
                return;
              }
              callbacks.onNonGs1Qr?.(code.data);
            }
          }
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    },
    stop,
  };
}

/**
 * Decodes a QR code from a local image file (PNG/JPG/SVG screenshot) and parses GS1 Digital Link.
 */
export async function decodeQrFromImageFile(file: File): Promise<ScanResult> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not create canvas context to decode QR image.');
  }
  ctx.drawImage(bitmap, 0, 0);
  const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close();

  const code = jsQR(imageData.data, imageData.width, imageData.height);
  if (!code?.data) {
    throw new Error('No QR code detected in the selected image.');
  }
  const parsed = parseGs1DigitalLink(code.data);
  if (!parsed) {
    throw new Error(`QR decoded ("${code.data}"), but it is not a valid EU Battery Passport GS1 Digital Link.`);
  }
  return {
    source: 'QR',
    rawPayload: code.data,
    parsed,
    scannedAtIso: new Date().toISOString(),
  };
}
