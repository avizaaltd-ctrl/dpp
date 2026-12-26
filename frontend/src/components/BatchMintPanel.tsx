import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  batchMintPassports,
  downloadBatchQrZip,
  type BatchMintResponse,
  type TenantPassportSummary,
} from '../api/passportClient';

interface BatchMintPanelProps {
  passports: TenantPassportSummary[];
  token: string;
  onNavigate: (path: string) => void;
  onBatchMinted: (result: BatchMintResponse) => void;
}

type MintMode = 'RANGE' | 'CSV';

const SAMPLE_CSV = `batchLot,serialNumber
BATCH2027Q2,SN2027001
BATCH2027Q2,SN2027002
BATCH2027Q2,SN2027003
BATCH2027Q2,SN2027004
BATCH2027Q2,SN2027005`;

export function BatchMintPanel({
  passports,
  token,
  onNavigate,
  onBatchMinted,
}: BatchMintPanelProps) {
  const [templatePassportId, setTemplatePassportId] = useState<string>(
    () => passports[0]?.id ?? '',
  );
  const [mintMode, setMintMode] = useState<MintMode>('RANGE');

  // Sequential range state
  const [batchLot, setBatchLot] = useState('BATCH2027Q2');
  const [serialPrefix, setSerialPrefix] = useState('AVZ-');
  const [startNumber, setStartNumber] = useState('1001');
  const [padWidth, setPadWidth] = useState('6');
  const [count, setCount] = useState('10');

  // CSV state
  const [defaultBatchLot, setDefaultBatchLot] = useState('BATCH2027Q2');
  const [serialsCsv, setSerialsCsv] = useState('');

  // Shared options
  const [isPublished, setIsPublished] = useState(true);
  const [minting, setMinting] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<BatchMintResponse | null>(null);

  // Quick export existing batch state
  const [exportBatchFilter, setExportBatchFilter] = useState('ALL');

  const distinctBatches = useMemo(() => {
    const set = new Set<string>();
    for (const p of passports) {
      if (p.batchLot) set.add(p.batchLot);
    }
    return Array.from(set).sort();
  }, [passports]);

  const effectiveTemplateId = templatePassportId || passports[0]?.id || '';
  const selectedTemplate = passports.find((p) => p.id === effectiveTemplateId) ?? null;

  const previewSerialRange = useMemo(() => {
    const start = Math.max(0, Number.parseInt(startNumber, 10) || 0);
    const width = Math.min(12, Math.max(1, Number.parseInt(padWidth, 10) || 6));
    const total = Math.min(500, Math.max(1, Number.parseInt(count, 10) || 1));
    const first = `${serialPrefix}${String(start).padStart(width, '0')}`;
    const last = `${serialPrefix}${String(start + total - 1).padStart(width, '0')}`;
    return { first, last, total };
  }, [serialPrefix, startNumber, padWidth, count]);

  function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSerialsCsv(reader.result);
      }
    };
    reader.readAsText(file);
  }

  async function handleSubmitMint(e: FormEvent) {
    e.preventDefault();
    if (!effectiveTemplateId) {
      setError('Create or select at least one template battery passport first.');
      return;
    }

    setMinting(true);
    setError(null);
    setNotice(null);

    try {
      const payload =
        mintMode === 'CSV'
          ? {
              templatePassportId: effectiveTemplateId,
              serialsCsv,
              defaultBatchLot: defaultBatchLot.trim() || 'BATCH2027',
              isPublished,
            }
          : {
              templatePassportId: effectiveTemplateId,
              batchLot: batchLot.trim() || 'BATCH2027',
              serialPrefix: serialPrefix.trim(),
              startNumber: Math.max(0, Number.parseInt(startNumber, 10) || 1),
              padWidth: Math.min(12, Math.max(1, Number.parseInt(padWidth, 10) || 6)),
              count: Math.min(500, Math.max(1, Number.parseInt(count, 10) || 1)),
              isPublished,
            };

      const result = await batchMintPassports(payload, token);
      setLastResult(result);
      setNotice(
        `Minted ${result.createdCount} GS1 passport(s) for ${result.modelName}` +
          (result.skippedCount > 0 ? ` (${result.skippedCount} duplicate(s) skipped)` : '') +
          (result.invalidCount > 0 ? ` (${result.invalidCount} invalid row(s))` : '') +
          '.',
      );
      onBatchMinted(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch minting failed.');
    } finally {
      setMinting(false);
    }
  }

  async function handleDownloadZip(passportIds?: string[], batchName?: string) {
    setDownloadingZip(true);
    setError(null);
    try {
      const payload =
        passportIds && passportIds.length > 0
          ? { passportIds }
          : batchName && batchName !== 'ALL'
            ? { batchLot: batchName }
            : {};
      const filename = await downloadBatchQrZip(payload, token);
      setNotice(`Downloaded print-ready QR archive: ${filename} (includes manifest.csv + individual SVG labels).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate QR ZIP archive.');
    } finally {
      setDownloadingZip(false);
    }
  }

  return (
    <div className="portal-stack">
      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {/* SECTION 1: BULK MINTING WORKFLOW */}
      <form className="portal-card" onSubmit={handleSubmitMint}>
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2>Bulk Factory Batch Minting (Up to 500 Serials / Run)</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Clone an existing compliant battery model across an entire factory production lot. Every minted unit
              receives its own GS1 Digital Link URI, 72-point EU data points, and print-ready vector QR label.
            </p>
          </div>
          <span className="badge badge--public">Factory Ready</span>
        </div>

        <div className="portal-form-grid" style={{ marginTop: 14 }}>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="batch-template-select">1. Select Master Template Passport to Clone</label>
            <select
              id="batch-template-select"
              className="form-input"
              value={effectiveTemplateId}
              onChange={(e) => setTemplatePassportId(e.target.value)}
              required
            >
              {passports.length === 0 && <option value="">No tenant passports available</option>}
              {passports.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.modelName} — GTIN {p.gtin} ({p.batteryCategory.replace(/_/g, ' ')}, {p.capacityKwh} kWh)
                </option>
              ))}
            </select>
            {selectedTemplate && (
              <p className="batch-helper-note">
                Clones all populated EU points (manufacturer, chemistry, safety, warranty, BMS baseline) under GTIN{' '}
                <code>{selectedTemplate.gtin}</code> while minting unique AI 10/21 serial identifiers.
              </p>
            )}
          </div>
        </div>

        <div className="batch-mode-toggle" role="tablist" aria-label="Serial input mode">
          <button
            id="btn-batch-mode-range"
            type="button"
            role="tab"
            aria-selected={mintMode === 'RANGE'}
            className={`batch-mode-btn ${mintMode === 'RANGE' ? 'batch-mode-btn--active' : ''}`}
            onClick={() => setMintMode('RANGE')}
          >
            Sequential Serial Range
          </button>
          <button
            id="btn-batch-mode-csv"
            type="button"
            role="tab"
            aria-selected={mintMode === 'CSV'}
            className={`batch-mode-btn ${mintMode === 'CSV' ? 'batch-mode-btn--active' : ''}`}
            onClick={() => setMintMode('CSV')}
          >
            Upload / Paste Factory CSV
          </button>
        </div>

        {mintMode === 'RANGE' ? (
          <div className="portal-form-grid">
            <div className="form-group">
              <label htmlFor="batch-lot-input">Production Batch / Lot (AI 10)</label>
              <input
                id="batch-lot-input"
                className="form-input"
                value={batchLot}
                onChange={(e) => setBatchLot(e.target.value)}
                placeholder="BATCH2027Q2"
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="batch-prefix-input">Serial Prefix (AI 21)</label>
              <input
                id="batch-prefix-input"
                className="form-input"
                value={serialPrefix}
                onChange={(e) => setSerialPrefix(e.target.value)}
                placeholder="AVZ-"
              />
            </div>
            <div className="form-group">
              <label htmlFor="batch-start-input">Start Number</label>
              <input
                id="batch-start-input"
                type="number"
                min={0}
                className="form-input"
                value={startNumber}
                onChange={(e) => setStartNumber(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="batch-count-input">Unit Count (1–500)</label>
              <input
                id="batch-count-input"
                type="number"
                min={1}
                max={500}
                className="form-input"
                value={count}
                onChange={(e) => setCount(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="batch-pad-input">Zero-Pad Digits</label>
              <input
                id="batch-pad-input"
                type="number"
                min={1}
                max={12}
                className="form-input"
                value={padWidth}
                onChange={(e) => setPadWidth(e.target.value)}
              />
            </div>
            <div className="form-group" style={{ justifyContent: 'flex-end' }}>
              <div className="batch-preview-pill">
                Preview: <code>{previewSerialRange.first}</code> → <code>{previewSerialRange.last}</code> (
                {previewSerialRange.total} units)
              </div>
            </div>
          </div>
        ) : (
          <div className="portal-stack" style={{ gap: 12 }}>
            <div className="portal-form-grid">
              <div className="form-group">
                <label htmlFor="batch-csv-file">Upload CSV File (optional)</label>
                <input
                  id="batch-csv-file"
                  type="file"
                  accept=".csv,.txt"
                  className="form-input"
                  onChange={handleCsvFileUpload}
                />
              </div>
              <div className="form-group">
                <label htmlFor="batch-default-lot">Default Batch / Lot (if CSV has 1 column)</label>
                <input
                  id="batch-default-lot"
                  className="form-input"
                  value={defaultBatchLot}
                  onChange={(e) => setDefaultBatchLot(e.target.value)}
                  placeholder="BATCH2027Q2"
                />
              </div>
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label htmlFor="batch-csv-text" style={{ marginBottom: 0 }}>
                  Serials CSV (<code>batchLot,serialNumber</code> or one serial per line)
                </label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => setSerialsCsv(SAMPLE_CSV)}
                >
                  Load 5-Unit Sample CSV
                </button>
              </div>
              <textarea
                id="batch-csv-text"
                rows={6}
                className="form-input"
                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                placeholder={`batchLot,serialNumber\nBATCH2027Q2,SN2027001\nBATCH2027Q2,SN2027002`}
                value={serialsCsv}
                onChange={(e) => setSerialsCsv(e.target.value)}
                required
              />
            </div>
          </div>
        )}

        <div className="batch-footer-bar">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
            />
            <span>Publish immediately to public GS1 Digital Link resolver</span>
          </label>

          <button
            id="btn-run-batch-mint"
            type="submit"
            className="btn btn-primary"
            disabled={minting || !effectiveTemplateId}
          >
            {minting ? 'Minting GS1 Batch…' : 'Mint Battery Passport Batch →'}
          </button>
        </div>
      </form>

      {/* SECTION 2: MINTED RESULT + 1-CLICK QR ZIP */}
      {lastResult && (
        <section className="portal-card">
          <div className="directory-section-header" style={{ marginTop: 0 }}>
            <div>
              <h2>
                Batch Result: {lastResult.createdCount} Created · {lastResult.skippedCount} Skipped
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Model: <strong>{lastResult.modelName}</strong> (GTIN <code>{lastResult.gtin}</code>)
              </p>
            </div>
            {lastResult.passports.length > 0 && (
              <button
                id="btn-download-minted-qr-zip"
                type="button"
                className="btn btn-primary"
                disabled={downloadingZip}
                onClick={() =>
                  handleDownloadZip(lastResult.passports.map((p) => p.id))
                }
              >
                {downloadingZip
                  ? 'Building Print ZIP…'
                  : `Download Print-Ready QR ZIP (${lastResult.passports.length} SVG + CSV) ↓`}
              </button>
            )}
          </div>

          {lastResult.passports.length > 0 && (
            <div className="table-scroll-wrap" style={{ marginTop: 14 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Batch / Lot (AI 10)</th>
                    <th>Serial (AI 21)</th>
                    <th>GS1 Digital Link</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {lastResult.passports.slice(0, 50).map((item) => (
                    <tr key={item.id}>
                      <td><code>{item.batchLot}</code></td>
                      <td><code>{item.serialNumber}</code></td>
                      <td>
                        <code style={{ fontSize: '0.78rem' }}>{item.gs1Path}</code>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                            onClick={() => onNavigate(item.gs1Path)}
                          >
                            Inspect ↗
                          </button>
                          <a
                            href={`${item.gs1Path}/qr?format=svg`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary"
                            style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                          >
                            SVG
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lastResult.passports.length > 50 && (
                <p className="batch-helper-note" style={{ marginTop: 8 }}>
                  Showing first 50 of {lastResult.passports.length} minted units. Download the QR ZIP above to get all{' '}
                  {lastResult.passports.length} vector labels + full <code>manifest.csv</code>.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: EXPORT EXISTING TENANT BATCHES AS PRINT-READY QR ZIP */}
      <section className="portal-card">
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2>Download Print-Ready QR ZIP for Existing Batches</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Exports a thermal-printer friendly <code>.zip</code> containing <code>manifest.csv</code> (for Zebra /
              BarTender / laser etching lines) plus vector <code>.svg</code> QR files for every passport in the lot.
            </p>
          </div>
        </div>

        <div className="batch-export-row">
          <div className="form-group" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
            <label htmlFor="export-batch-select">Filter by Production Batch / Lot</label>
            <select
              id="export-batch-select"
              className="form-input"
              value={exportBatchFilter}
              onChange={(e) => setExportBatchFilter(e.target.value)}
            >
              <option value="ALL">All Tenant Passports (up to 100 units · {passports.length} total)</option>
              {distinctBatches.map((lot) => (
                <option key={lot} value={lot}>
                  Batch {lot} ({passports.filter((p) => p.batchLot === lot).length} units)
                </option>
              ))}
            </select>
          </div>

          <button
            id="btn-download-existing-qr-zip"
            type="button"
            className="btn btn-secondary"
            disabled={downloadingZip || passports.length === 0}
            onClick={() => handleDownloadZip(undefined, exportBatchFilter)}
          >
            {downloadingZip ? 'Packaging ZIP…' : 'Download QR Label ZIP ↓'}
          </button>
        </div>
      </section>
    </div>
  );
}
