import { useState } from 'react';

interface QrExportModalProps {
  modelName: string;
  gtin: string;
  batch: string;
  serial: string;
  gs1DigitalLink: string;
  onClose: () => void;
}

export function QrExportModal({
  modelName,
  gtin,
  batch,
  serial,
  gs1DigitalLink,
  onClose,
}: QrExportModalProps) {
  const [copied, setCopied] = useState(false);
  const relativeBase = `/01/${encodeURIComponent(gtin)}/10/${encodeURIComponent(batch)}/21/${encodeURIComponent(serial)}`;
  const svgUrl = `${relativeBase}/qr?format=svg`;
  const pngUrl = `${relativeBase}/qr?format=png&size=512`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(gs1DigitalLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="qr-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="qr-modal-title">GS1 Digital Link QR Export</h2>
          <button
            id="btn-close-qr"
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            aria-label="Close QR export modal"
          >
            Close
          </button>
        </div>

        <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          Print-ready QR code for <strong>{modelName}</strong> compliant with EU Battery Regulation Article 13 &amp; 77.
        </p>

        <div className="qr-preview-box">
          <img src={svgUrl} alt={`GS1 Digital Link QR code for ${modelName}`} />
        </div>

        <div className="gs1-bar" style={{ marginTop: 0, marginBottom: 14 }}>
          <span className="gs1-uri">{gs1DigitalLink}</span>
          <button id="btn-copy-gs1" type="button" className="btn btn-secondary" onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy URI'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a
            id="link-download-svg"
            href={svgUrl}
            download={`dpp-${gtin}-${serial}.svg`}
            className="btn btn-primary"
            style={{ flex: 1 }}
          >
            Download SVG
          </a>
          <a
            id="link-download-png"
            href={pngUrl}
            download={`dpp-${gtin}-${serial}.png`}
            className="btn btn-secondary"
            style={{ flex: 1 }}
          >
            Download PNG (512px)
          </a>
        </div>
      </div>
    </div>
  );
}
