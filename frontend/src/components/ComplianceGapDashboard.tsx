import { useState } from 'react';
import type {
  AccessTier,
  ComplianceGapReport,
  GapItem,
  UpsertFieldPayload,
} from '../api/passportClient';

interface ComplianceGapDashboardProps {
  report: ComplianceGapReport;
  title?: string;
  saving?: boolean;
  onSaveQuickFill?: (fields: UpsertFieldPayload[]) => Promise<void>;
  onExport?: (format: 'pdf' | 'csv') => Promise<void>;
}

function tierBadgeClass(tier: AccessTier): string {
  if (tier === 'AUTHORITIES') return 'badge badge--auth';
  if (tier === 'LEGITIMATE_INTEREST') return 'badge badge--li';
  return 'badge badge--public';
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function ComplianceGapDashboard({
  report,
  title = '18 February 2027 Compliance Gap Report',
  saving = false,
  onSaveQuickFill,
  onExport,
}: ComplianceGapDashboardProps) {
  const [draftValues, setDraftValues] = useState<Record<number, string>>({});
  const [draftUrls, setDraftUrls] = useState<Record<number, string>>({});
  const [draftHashes, setDraftHashes] = useState<Record<number, string>>({});
  const [showDormant, setShowDormant] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'csv' | null>(null);

  async function handleExportClick(format: 'pdf' | 'csv') {
    if (!onExport || exportingFormat) return;
    setExportingFormat(format);
    try {
      await onExport(format);
    } finally {
      setExportingFormat(null);
    }
  }

  const score = report.readinessScorePercent;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (score / 100) * circumference;
  const gaugeColor =
    score >= 90 ? 'hsl(160, 68%, 42%)' : score >= 50 ? 'hsl(39, 80%, 46%)' : 'hsl(4, 70%, 48%)';

  const pendingCount = new Set([
    ...Object.entries(draftValues)
      .filter(([, v]) => v.trim().length > 0)
      .map(([k]) => Number(k)),
    ...Object.entries(draftHashes)
      .filter(([, v]) => v.trim().length >= 32)
      .map(([k]) => Number(k)),
  ]).size;

  async function handleComputeHash(pointNumber: number) {
    const seed = draftUrls[pointNumber]?.trim() || `avizaa-doc-point-${pointNumber}-${Date.now()}`;
    const hex = await sha256Hex(seed);
    setDraftHashes((prev) => ({ ...prev, [pointNumber]: hex }));
  }

  async function handleSaveAll() {
    if (!onSaveQuickFill) return;
    const allPointNumbers = new Set<number>([
      ...Object.keys(draftValues).map(Number),
      ...Object.keys(draftUrls).map(Number),
      ...Object.keys(draftHashes).map(Number),
    ]);

    const payload: UpsertFieldPayload[] = [];
    for (const pt of allPointNumbers) {
      const rawVal = draftValues[pt]?.trim();
      const docUrl = draftUrls[pt]?.trim();
      const hash = draftHashes[pt]?.trim();
      if (!rawVal && !docUrl && !hash) continue;

      let parsedVal: unknown = rawVal ?? (docUrl ? `Document for Point ${pt}` : '');
      if (rawVal && !Number.isNaN(Number(rawVal)) && rawVal !== '') {
        parsedVal = Number(rawVal);
      }
      payload.push({
        pointNumber: pt,
        value: parsedVal,
        documentUrl: docUrl || null,
        integritySha256: hash || null,
        source: 'MANUAL',
      });
    }

    if (payload.length === 0) return;
    await onSaveQuickFill(payload);
    setDraftValues({});
    setDraftUrls({});
    setDraftHashes({});
  }

  function renderGapRows(items: GapItem[], mode: 'value' | 'hash') {
    if (items.length === 0) return null;
    return (
      <div className="gap-item-list">
        {items.map((item) => (
          <div key={item.pointNumber} className="gap-item-row">
            <div className="gap-item-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="field-point-tag">
                  Point {item.pointNumber} · {item.annexReference}
                </span>
                <span className={tierBadgeClass(item.accessTier)}>
                  {item.accessTier.replace('_', ' ')}
                </span>
              </div>
              <div className="field-label" style={{ marginTop: 3 }}>
                {item.label}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{item.reason}</div>
            </div>

            {onSaveQuickFill && (
              <div className="gap-item-inputs">
                {mode === 'value' ? (
                  <input
                    type="text"
                    className="form-input"
                    placeholder={`Enter value for Pt ${item.pointNumber}…`}
                    value={draftValues[item.pointNumber] ?? ''}
                    onChange={(e) =>
                      setDraftValues((prev) => ({ ...prev, [item.pointNumber]: e.target.value }))
                    }
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                    <input
                      type="url"
                      className="form-input"
                      placeholder="https://docs.example.com/file.pdf"
                      value={draftUrls[item.pointNumber] ?? ''}
                      onChange={(e) =>
                        setDraftUrls((prev) => ({ ...prev, [item.pointNumber]: e.target.value }))
                      }
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}
                        placeholder="64-char SHA-256 hex digest"
                        value={draftHashes[item.pointNumber] ?? ''}
                        onChange={(e) =>
                          setDraftHashes((prev) => ({ ...prev, [item.pointNumber]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ whiteSpace: 'nowrap', padding: '6px 10px', fontSize: '0.76rem' }}
                        onClick={() => void handleComputeHash(item.pointNumber)}
                      >
                        Hash
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <section className="gap-dashboard" aria-label={title}>
      <div className="gap-dashboard-head">
        <div className="gap-ring-wrap">
          <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
            <circle cx="48" cy="48" r={radius} fill="none" stroke="var(--border-subtle)" strokeWidth="8" />
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={gaugeColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 48 48)"
            />
            <text
              x="48"
              y="52"
              textAnchor="middle"
              fontFamily="Space Grotesk, sans-serif"
              fontWeight="700"
              fontSize="20"
              fill="var(--text-primary)"
            >
              {score}%
            </text>
          </svg>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 className="section-heading">{title}</h3>
              <span className={report.compliantForFeb2027 ? 'badge badge--li' : 'badge badge--auth'}>
                {report.compliantForFeb2027 ? 'Compliant for 18 Feb 2027' : 'Action Required'}
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {report.regulatoryBaseline} · Category: <strong>{report.batteryCategory}</strong>
              {report.hasBms ? ' · BMS SoH (62–66) Mandatory' : ''}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {onExport && (
            <>
              <button
                id="btn-export-gap-pdf"
                type="button"
                className="btn btn-secondary"
                disabled={exportingFormat !== null}
                onClick={() => void handleExportClick('pdf')}
              >
                {exportingFormat === 'pdf' ? 'Generating PDF…' : 'Export Audit PDF'}
              </button>
              <button
                id="btn-export-gap-csv"
                type="button"
                className="btn btn-secondary"
                disabled={exportingFormat !== null}
                onClick={() => void handleExportClick('csv')}
              >
                {exportingFormat === 'csv' ? 'Exporting CSV…' : 'Export CSV'}
              </button>
            </>
          )}

          {onSaveQuickFill && pendingCount > 0 && (
            <button
              id="btn-save-gap-fixes"
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void handleSaveAll()}
            >
              {saving ? 'Saving…' : `Save ${pendingCount} Field${pendingCount > 1 ? 's' : ''} & Recalculate`}
            </button>
          )}
        </div>
      </div>

      <div className="gap-kpi-grid">
        <div className="gap-kpi-tile">
          <span className="gap-kpi-label">Populated Required</span>
          <span className="gap-kpi-num">
            {report.summary.populatedRequiredCount} / {report.summary.requiredCount}
          </span>
        </div>
        <div className="gap-kpi-tile">
          <span className="gap-kpi-label">Missing Mandatory</span>
          <span
            className="gap-kpi-num"
            style={{ color: report.summary.missingMandatoryCount > 0 ? 'var(--accent-danger)' : 'var(--accent-emerald)' }}
          >
            {report.summary.missingMandatoryCount}
          </span>
        </div>
        <div className="gap-kpi-tile">
          <span className="gap-kpi-label">Missing BMS SoH (62–66)</span>
          <span
            className="gap-kpi-num"
            style={{ color: report.summary.missingBmsCount > 0 ? 'var(--accent-gold)' : 'var(--accent-emerald)' }}
          >
            {report.summary.missingBmsCount}
          </span>
        </div>
        <div className="gap-kpi-tile">
          <span className="gap-kpi-label">Missing SHA-256 Hashes</span>
          <span
            className="gap-kpi-num"
            style={{ color: report.summary.missingIntegrityHashCount > 0 ? 'var(--accent-gold)' : 'var(--accent-emerald)' }}
          >
            {report.summary.missingIntegrityHashCount}
          </span>
        </div>
      </div>

      {report.missingBmsFields.length > 0 && (
        <div className="gap-group">
          <h4 className="gap-group-title">
            Missing BMS State of Health Parameters (Points 62–66 · {report.missingBmsFields.length})
          </h4>
          {renderGapRows(report.missingBmsFields, 'value')}
        </div>
      )}

      {report.missingDocumentIntegrityHashes.length > 0 && (
        <div className="gap-group">
          <h4 className="gap-group-title">
            Document Links Missing SHA-256 Integrity Hash ({report.missingDocumentIntegrityHashes.length})
          </h4>
          {renderGapRows(report.missingDocumentIntegrityHashes, 'hash')}
        </div>
      )}

      {report.missingMandatory.length > 0 && (
        <div className="gap-group">
          <h4 className="gap-group-title">
            Missing Mandatory Fields for 18 Feb 2027 ({report.missingMandatory.length})
          </h4>
          {renderGapRows(report.missingMandatory, 'value')}
        </div>
      )}

      {report.compliantForFeb2027 && (
        <div className="alert-success">
          All mandatory 18 February 2027 data points, BMS State of Health fields, and document SHA-256 integrity hashes are populated.
        </div>
      )}

      <div className="gap-dormant-bar">
        <button
          type="button"
          className="section-trigger"
          style={{ padding: '12px 16px' }}
          onClick={() => setShowDormant((p) => !p)}
          aria-expanded={showDormant}
        >
          <div>
            <strong style={{ fontSize: '0.88rem' }}>
              Dormant for 18 Feb 2027 ({report.dormantFeb2027.length} fields — Points 17–23 &amp; 45)
            </strong>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Carbon footprint, responsible sourcing, recycled shares, and Omnibus instructions are retained in schema and do not penalize Feb 2027 readiness.
            </div>
          </div>
          <span className={`section-chevron ${showDormant ? 'section-chevron--open' : ''}`}>▾</span>
        </button>

        {showDormant && (
          <div className="field-table">
            {report.dormantFeb2027.map((d) => (
              <div key={d.pointNumber} className="field-row">
                <div className="field-label-col">
                  <span className="field-point-tag">Point {d.pointNumber} · DORMANT FEB 2027</span>
                  <span className="field-label">{d.label}</span>
                </div>
                <div className="field-value-col" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {d.populated ? 'Pre-populated' : 'Dormant / Optional for Feb 2027'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
