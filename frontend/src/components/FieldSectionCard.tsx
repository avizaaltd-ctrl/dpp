import { useState } from 'react';
import type { AccessTier, PassportField } from '../api/passportClient';

interface FieldSectionCardProps {
  id: string;
  title: string;
  subtitle: string;
  tierBadge: AccessTier;
  fields: PassportField[];
  defaultOpen?: boolean;
}

function formatFieldValue(value: unknown, unit: string | null): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return unit ? `${value} ${unit}` : String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return 'None recorded';
    return value.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join(', ');
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  }
  return String(value);
}

function tierBadgeClass(tier: AccessTier): string {
  if (tier === 'AUTHORITIES') return 'badge badge--auth';
  if (tier === 'LEGITIMATE_INTEREST') return 'badge badge--li';
  return 'badge badge--public';
}

function tierBadgeLabel(tier: AccessTier): string {
  if (tier === 'AUTHORITIES') return 'Authorities';
  if (tier === 'LEGITIMATE_INTEREST') return 'Service & Repair';
  return 'Public';
}

export function FieldSectionCard({
  id,
  title,
  subtitle,
  tierBadge,
  fields,
  defaultOpen = false,
}: FieldSectionCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  if (fields.length === 0) return null;

  return (
    <section className="section-card" aria-labelledby={`heading-${id}`}>
      <button
        id={`toggle-${id}`}
        type="button"
        className="section-trigger"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <div>
          <h2 id={`heading-${id}`} className="section-heading">
            {title}
          </h2>
          <div className="section-meta">
            <span className={tierBadgeClass(tierBadge)}>{tierBadgeLabel(tierBadge)}</span>
            <span>{subtitle}</span>
            <span>· {fields.length} items</span>
          </div>
        </div>
        <span className={`section-chevron ${open ? 'section-chevron--open' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="field-table">
          {fields.map((field) => (
            <div key={`${field.pointNumber}-${field.fieldKey}`} className="field-row">
              <div className="field-label-col">
                <span className="field-point-tag">
                  #{field.pointNumber} · {field.annexReference}
                </span>
                <span className="field-label">{field.label}</span>
              </div>
              <div className="field-value-col">
                <div>{formatFieldValue(field.value, field.unit)}</div>
                {field.documentUrl && (
                  <div style={{ marginTop: 4 }}>
                    <a href={field.documentUrl} target="_blank" rel="noreferrer">
                      Open Document ↗
                    </a>
                  </div>
                )}
                {field.integritySha256 && (
                  <div className="doc-hash" title={field.integritySha256}>
                    Verified SHA-256: {field.integritySha256.slice(0, 12)}…{field.integritySha256.slice(-6)}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
