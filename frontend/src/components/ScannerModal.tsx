import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { parseGs1DigitalLink } from '@avizaa/dpp-core';
import {
  createWebCameraQrController,
  createWebNfcAdapter,
  decodeQrFromImageFile,
  type WebCameraQrController,
} from '../services/webScanners';

interface ScannerModalProps {
  onClose: () => void;
  onResolvedPath: (canonicalPath: string) => void;
}

type ScannerTab = 'camera' | 'nfc' | 'manual';

export function ScannerModal({ onClose, onResolvedPath }: ScannerModalProps) {
  const [activeTab, setActiveTab] = useState<ScannerTab>('camera');
  const [rawScan, setRawScan] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [nonGs1Hint, setNonGs1Hint] = useState<string | null>(null);
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcListening, setNfcListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraCtrlRef = useRef<WebCameraQrController | null>(null);
  const nfcAdapterRef = useRef(createWebNfcAdapter());

  useEffect(() => {
    const adapter = nfcAdapterRef.current;
    adapter.isSupported().then(setNfcSupported).catch(() => setNfcSupported(false));
    cameraCtrlRef.current = createWebCameraQrController();

    return () => {
      cameraCtrlRef.current?.stop();
      void adapter.stop();
    };
  }, []);

  // Stop active camera stream when switching away from Camera tab
  useEffect(() => {
    if (activeTab !== 'camera' && cameraActive) {
      cameraCtrlRef.current?.stop();
      setCameraActive(false);
    }
  }, [activeTab, cameraActive]);

  async function handleStartCamera() {
    setError(null);
    setNonGs1Hint(null);
    if (!videoRef.current || !cameraCtrlRef.current) return;
    setCameraActive(true);
    await cameraCtrlRef.current.start(videoRef.current, {
      onValidScan: (result) => {
        setCameraActive(false);
        onResolvedPath(result.parsed.canonicalPath);
        onClose();
      },
      onNonGs1Qr: (raw) => {
        setNonGs1Hint(`Scanned non-GS1 QR: ${raw.slice(0, 72)}`);
      },
      onError: (msg) => {
        setCameraActive(false);
        setError(msg);
      },
    });
  }

  function handleStopCamera() {
    cameraCtrlRef.current?.stop();
    setCameraActive(false);
  }

  async function handleUploadQrImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const result = await decodeQrFromImageFile(file);
      onResolvedPath(result.parsed.canonicalPath);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode QR image.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleStartNfc() {
    setError(null);
    setNfcListening(true);
    try {
      const result = await nfcAdapterRef.current.readGs1Tag({ timeoutMs: 25000 });
      onResolvedPath(result.parsed.canonicalPath);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'NFC scan failed.');
    } finally {
      setNfcListening(false);
    }
  }

  function handleParseSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = parseGs1DigitalLink(rawScan);
    if (!parsed) {
      setError(
        'Could not parse a valid GS1 Digital Link. Try a full URL (/01/{gtin}/10/{batch}/21/{serial}) or GS1 string (01)...(10)...(21)...',
      );
      return;
    }
    onResolvedPath(parsed.canonicalPath);
    onClose();
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="scanner-modal-title">
      <div className="modal-panel scanner-modal-panel">
        <div className="modal-header">
          <h2 id="scanner-modal-title">Scan Battery QR / NFC Tag</h2>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              handleStopCamera();
              onClose();
            }}
          >
            Close
          </button>
        </div>

        <div className="scanner-tab-row" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'camera'}
            className={`scanner-tab ${activeTab === 'camera' ? 'scanner-tab--active' : ''}`}
            onClick={() => {
              setError(null);
              setActiveTab('camera');
            }}
          >
            Live QR Camera
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'nfc'}
            className={`scanner-tab ${activeTab === 'nfc' ? 'scanner-tab--active' : ''}`}
            onClick={() => {
              setError(null);
              setActiveTab('nfc');
            }}
          >
            NFC Tag
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            className={`scanner-tab ${activeTab === 'manual' ? 'scanner-tab--active' : ''}`}
            onClick={() => {
              setError(null);
              setActiveTab('manual');
            }}
          >
            GS1 String
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}
        {nonGs1Hint && <div className="demo-hint" style={{ marginTop: 0, marginBottom: 10 }}>{nonGs1Hint}</div>}

        {activeTab === 'camera' && (
          <div>
            <div className="scanner-viewport">
              <video ref={videoRef} className="scanner-video" muted playsInline />
              {cameraActive ? (
                <div className="scanner-reticle" aria-hidden="true">
                  <span className="scanner-reticle-label">Align Battery QR Code</span>
                </div>
              ) : (
                <div className="scanner-placeholder">
                  <p>Point your webcam or phone camera at any EU Battery Passport GS1 QR label.</p>
                  <button type="button" className="btn btn-primary" onClick={() => void handleStartCamera()}>
                    Start Live Camera Scanner
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
              {cameraActive ? (
                <button type="button" className="btn btn-secondary" onClick={handleStopCamera}>
                  Stop Camera
                </button>
              ) : (
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Or scan a saved QR PNG/JPG:
                </span>
              )}
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                Upload QR Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadQrImage(e)}
                />
              </label>
            </div>
          </div>
        )}

        {activeTab === 'nfc' && (
          <div className="demo-hint" style={{ marginTop: 0 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <strong>Hardware NFC Tap (NTAG 213 / 215 / 216)</strong>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {nfcSupported
                    ? 'Web NFC is available in this browser — tap a physical battery NFC sticker to resolve its passport.'
                    : 'Web NFC is only supported on Android Chrome. For full iOS + Android NFC reading & factory tag writing, use the Avizaa DPP Flutter Mobile App in mobile/.'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!nfcSupported || nfcListening}
                onClick={() => void handleStartNfc()}
              >
                {nfcListening ? 'Hold Tag Near Device…' : 'Start Web NFC Scan'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'manual' && (
          <form onSubmit={handleParseSubmit}>
            <div className="form-field">
              <label htmlFor="raw-qr-nfc-input">Paste Scanned QR URL or Raw GS1 Element String</label>
              <input
                id="raw-qr-nfc-input"
                type="text"
                className="form-input"
                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                placeholder="(01)04012345678901(10)BATCH2027A(21)SN000142"
                value={rawScan}
                onChange={(e) => setRawScan(e.target.value)}
                required
              />
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              <button
                type="button"
                className="starter-chip"
                onClick={() => setRawScan('(01)04012345678901(10)BATCH2027A(21)SN000142')}
              >
                Test LMT GS1 Barcode
              </button>
              <button
                type="button"
                className="starter-chip"
                onClick={() => setRawScan('https://dpp.avizaa.com/01/04012345678994/10/BESS2027Q1/21/IND88001')}
              >
                Test Industrial NFC URL
              </button>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Parse &amp; Resolve Passport →
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
