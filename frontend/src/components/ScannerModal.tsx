import { useEffect, useState, type FormEvent } from 'react';
import { parseGs1DigitalLink } from '@avizaa/dpp-core';
import { createWebNfcAdapter } from '../services/webScanners';

interface ScannerModalProps {
  onClose: () => void;
  onResolvedPath: (canonicalPath: string) => void;
}

export function ScannerModal({ onClose, onResolvedPath }: ScannerModalProps) {
  const [rawScan, setRawScan] = useState('');
  const [nfcSupported, setNfcSupported] = useState(false);
  const [nfcListening, setNfcListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const adapter = createWebNfcAdapter();
    adapter.isSupported().then(setNfcSupported).catch(() => setNfcSupported(false));
    return () => {
      void adapter.stop();
    };
  }, []);

  async function handleStartNfc() {
    setError(null);
    setNfcListening(true);
    const adapter = createWebNfcAdapter();
    try {
      const result = await adapter.readGs1Tag({ timeoutMs: 25000 });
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
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="scanner-modal-title">Scan Battery QR / NFC Tag</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        <p style={{ marginTop: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Powered by shared <code>@avizaa/dpp-core</code> GS1 &amp; NFC NDEF parser (shared identically with the
          iOS/Android mobile scanner app).
        </p>

        {error && <div className="alert-error">{error}</div>}

        <div className="demo-hint" style={{ marginTop: 0, marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong>Hardware NFC Tap (Web NFC)</strong>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {nfcSupported
                  ? 'Web NFC detected — tap a battery NTAG sticker to resolve.'
                  : 'Requires Android Chrome or the Avizaa Native Mobile App (iOS/Android).'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!nfcSupported || nfcListening}
              onClick={() => void handleStartNfc()}
            >
              {nfcListening ? 'Hold Tag Near Phone…' : 'Tap NFC Tag'}
            </button>
          </div>
        </div>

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
      </div>
    </div>
  );
}
