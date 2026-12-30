import { useEffect, useMemo, useState } from 'react';
import {
  fetchPassportByGs1,
  type AuthSession,
  type PassportField,
  type ResolvedPassportPayload,
} from '../api/passportClient';
import { BatterySchematic } from '../components/BatterySchematic';
import { FieldSectionCard } from '../components/FieldSectionCard';
import { QrExportModal } from '../components/QrExportModal';
import { RepairDisposalChat } from '../components/RepairDisposalChat';

interface PassportPageProps {
  gtin: string;
  batch: string;
  serial: string;
  session: AuthSession | null;
  onOpenLogin: () => void;
}

type SectionFilter = 'ALL' | 'PUBLIC' | 'REPAIR_SOH' | 'AUTHORITIES';

function findField(fields: PassportField[], pointNumber: number): PassportField | undefined {
  return fields.find((f) => f.pointNumber === pointNumber);
}

function numericFieldValue(field: PassportField | undefined): number | null {
  if (!field) return null;
  const n = Number(field.value);
  return Number.isFinite(n) ? n : null;
}

function formatShort(field: PassportField | undefined, fallback = 'Not specified'): string {
  if (!field || field.value === null || field.value === undefined) return fallback;
  if (typeof field.value === 'string' || typeof field.value === 'number') {
    return field.unit ? `${field.value} ${field.unit}` : String(field.value);
  }
  if (Array.isArray(field.value)) {
    return field.value.join(', ');
  }
  if (typeof field.value === 'object') {
    const obj = field.value as Record<string, unknown>;
    if (typeof obj.endOfLifeGuidance === 'string') return obj.endOfLifeGuidance;
    return JSON.stringify(obj);
  }
  return String(field.value);
}

export function PassportPage({
  gtin,
  batch,
  serial,
  session,
  onOpenLogin,
}: PassportPageProps) {
  const [data, setData] = useState<ResolvedPassportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [activeFilter, setActiveFilter] = useState<SectionFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchPassportByGs1(gtin, batch, serial, session?.token ?? null)
      .then((payload) => {
        if (!active) return;
        setData(payload);
        const brandLabel = payload.brand?.name || 'Avizaa DPP';
        document.title = `${payload.passport.modelName} — ${brandLabel} Battery Passport`;
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to resolve GS1 Digital Link.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [gtin, batch, serial, session?.token]);

  const filteredFields = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.fields;
    return data.fields.filter((f) => {
      const valText = typeof f.value === 'string' ? f.value : JSON.stringify(f.value ?? '');
      return (
        f.label.toLowerCase().includes(q) ||
        f.code.toLowerCase().includes(q) ||
        String(f.pointNumber) === q ||
        valText.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery]);

  if (loading) {
    return (
      <main className="page-shell">
        <div className="hero-dark">
          <p className="hero-eyebrow">Resolving GS1 Digital Link…</p>
          <h1 className="hero-title">Loading EU Battery Passport</h1>
          <p className="hero-subtitle">
            /01/{gtin}/10/{batch}/21/{serial}
          </p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="page-shell">
        <div className="hero-dark">
          <p className="hero-eyebrow">GS1 Digital Link Lookup</p>
          <h1 className="hero-title">Passport Not Found</h1>
          <p className="hero-subtitle" style={{ marginBottom: 16 }}>
            {error ?? 'No published passport matched this identifier.'}
          </p>
          <a href="/lookup" className="btn btn-hero">
            ← Return to Passport Lookup
          </a>
        </div>
      </main>
    );
  }

  const { passport, fields, accessTierGranted, gs1DigitalLink, brand } = data;
  const safeAccent =
    brand?.accentColor && /^#[0-9a-fA-F]{6}$/.test(brand.accentColor)
      ? brand.accentColor
      : null;

  const manufacturerField = findField(fields, 3);
  const chemistryField = findField(fields, 12);
  const extinguishingField = findField(fields, 14);
  const hazardousField = findField(fields, 13);
  const wasteField = findField(fields, 44);

  // BMS SoH telemetry values (present ONLY when authenticated as LEGITIMATE_INTEREST or AUTHORITIES)
  const ratedCapAh = numericFieldValue(findField(fields, 11));
  const remCapAh = numericFieldValue(findField(fields, 62));
  const remEffPct = numericFieldValue(findField(fields, 64));
  const capFadePct = numericFieldValue(findField(fields, 52));
  const cyclesUsed = numericFieldValue(findField(fields, 68));
  const expectedCycles = numericFieldValue(findField(fields, 31));
  const showSohPanel =
    accessTierGranted !== 'PUBLIC' && (remCapAh !== null || remEffPct !== null || capFadePct !== null);

  const remCapPct =
    ratedCapAh && remCapAh ? Math.min(100, Math.max(0, Math.round((remCapAh / ratedCapAh) * 100))) : null;

  const identificationFields = filteredFields.filter((f) =>
    ['IDENTIFICATION', 'COMPOSITION_PUBLIC'].includes(f.section),
  );
  const performanceFields = filteredFields.filter((f) =>
    ['PERFORMANCE_PUBLIC', 'SUSTAINABILITY'].includes(f.section),
  );
  const complianceFields = filteredFields.filter((f) => f.section === 'COMPLIANCE_PUBLIC');
  const repairDismantlingFields = filteredFields.filter((f) => f.section === 'REPAIR_DISMANTLING');
  const dynamicSohFields = filteredFields.filter((f) =>
    ['DYNAMIC_PERFORMANCE', 'STATE_OF_HEALTH', 'LIFECYCLE_TELEMETRY'].includes(f.section),
  );
  const authorityFields = filteredFields.filter((f) => f.section === 'AUTHORITIES_ONLY');
  const voluntaryFields = filteredFields.filter((f) => f.section === 'VOLUNTARY');

  const showPublicSections = activeFilter === 'ALL' || activeFilter === 'PUBLIC';
  const showRepairSections = activeFilter === 'ALL' || activeFilter === 'REPAIR_SOH';
  const showAuthoritySections = activeFilter === 'ALL' || activeFilter === 'AUTHORITIES';

  return (
    <main className="page-shell">
      <article
        className="hero-dark"
        style={safeAccent ? { borderTop: `4px solid ${safeAccent}` } : undefined}
      >
        {brand && (
          <div className="brand-passport-header">
            <div className="brand-passport-identity">
              {brand.logoUrl && (
                <img
                  src={brand.logoUrl}
                  alt={`${brand.name} logo`}
                  className="brand-passport-logo"
                />
              )}
              <div>
                <div className="brand-passport-name">{brand.name}</div>
                {brand.eoriNumber && (
                  <div className="brand-passport-eori">EORI {brand.eoriNumber}</div>
                )}
              </div>
            </div>
            <div className="brand-passport-links">
              {brand.websiteUrl && (
                <a href={brand.websiteUrl} target="_blank" rel="noreferrer">
                  Brand Website ↗
                </a>
              )}
              {brand.supportEmail && (
                <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a>
              )}
            </div>
          </div>
        )}

        <div className="hero-layout hero-layout--passport">
          <div>
            <p className="hero-eyebrow">Verified EU Battery Passport</p>
            <h1 className="hero-title">{passport.modelName}</h1>
            <p className="hero-subtitle">
              {formatShort(manufacturerField, brand?.name || 'Verified Economic Operator')} · Model {passport.modelCode}
              {passport.hasBms ? ' · Smart BMS' : ''}
            </p>
          </div>

          <div className="hero-actions-col">
            <div className="hero-schematic">
              <BatterySchematic category={passport.batteryCategory} tone="dark" />
            </div>
            <button
              id="btn-open-qr-modal"
              type="button"
              className="btn btn-hero"
              onClick={() => setShowQrModal(true)}
            >
              QR Code
            </button>
          </div>
        </div>

        <div className="gs1-bar-dark">
          <span className="gs1-uri-dark">{gs1DigitalLink}</span>
          <span className="tier-chip tier-chip--public">GS1 Verified</span>
        </div>

        <div className="hero-kpi-strip">
          <div>
            <span className="hero-kpi-label">Category</span>
            <span className="hero-kpi-value">
              {passport.batteryCategory === 'INDUSTRIAL_GT_2KWH'
                ? 'Industrial'
                : passport.batteryCategory === 'LMT'
                  ? 'E-Bike & LMT'
                  : passport.batteryCategory}
            </span>
          </div>
          <div>
            <span className="hero-kpi-label">Capacity</span>
            <span className="hero-kpi-value">{passport.capacityKwh} kWh</span>
          </div>
          <div>
            <span className="hero-kpi-label">Chemistry</span>
            <span className="hero-kpi-value">{formatShort(chemistryField, '—')}</span>
          </div>
          <div>
            <span className="hero-kpi-label">Status</span>
            <span className="hero-kpi-value" style={{ textTransform: 'capitalize' }}>
              {passport.batteryStatus}
            </span>
          </div>
        </div>
      </article>

      <section className="safety-banner" aria-labelledby="safety-banner-heading">
        <div className="safety-header">
          <h2 id="safety-banner-heading" className="safety-banner-title">
            Safety &amp; Disposal
          </h2>
          <span className="badge badge--public">Public</span>
        </div>
        <dl className="safety-grid">
          <div className="safety-item">
            <dt>Fire Extinguishing Agent</dt>
            <dd>{formatShort(extinguishingField)}</dd>
          </div>
          <div className="safety-item">
            <dt>Hazardous Substances</dt>
            <dd>{formatShort(hazardousField)}</dd>
          </div>
          <div className="safety-item" style={{ gridColumn: '1 / -1' }}>
            <dt>Recycling &amp; End-of-Life Disposal</dt>
            <dd>{formatShort(wasteField)}</dd>
          </div>
        </dl>
      </section>

      {showSohPanel && (
        <section className="soh-panel" aria-labelledby="soh-panel-heading">
          <div className="safety-header" style={{ marginBottom: 4 }}>
            <h2 id="soh-panel-heading" className="safety-banner-title">
              Battery Health &amp; BMS Telemetry
            </h2>
            <span className="badge badge--li">
              {accessTierGranted === 'AUTHORITIES' ? 'Inspector Access' : 'Technician Access'}
            </span>
          </div>

          <div className="soh-grid">
            {remCapAh !== null && (
              <div className="soh-metric">
                <div className="soh-metric-top">
                  <span className="soh-metric-label">Remaining Capacity</span>
                  <span className="soh-metric-val">
                    {remCapAh} Ah{remCapPct !== null ? ` (${remCapPct}%)` : ''}
                  </span>
                </div>
                <div className="soh-bar-track">
                  <div className="soh-bar-fill" style={{ width: `${remCapPct ?? 90}%` }} />
                </div>
              </div>
            )}

            {remEffPct !== null && (
              <div className="soh-metric">
                <div className="soh-metric-top">
                  <span className="soh-metric-label">Round-Trip Efficiency</span>
                  <span className="soh-metric-val">{remEffPct}%</span>
                </div>
                <div className="soh-bar-track">
                  <div className="soh-bar-fill" style={{ width: `${Math.min(100, remEffPct)}%` }} />
                </div>
              </div>
            )}

            {capFadePct !== null && (
              <div className="soh-metric">
                <div className="soh-metric-top">
                  <span className="soh-metric-label">Health Retention</span>
                  <span className="soh-metric-val">{(100 - capFadePct).toFixed(1)}%</span>
                </div>
                <div className="soh-bar-track">
                  <div className="soh-bar-fill" style={{ width: `${Math.max(0, 100 - capFadePct)}%` }} />
                </div>
              </div>
            )}

            {cyclesUsed !== null && expectedCycles !== null && (
              <div className="soh-metric">
                <div className="soh-metric-top">
                  <span className="soh-metric-label">Charge Cycles</span>
                  <span className="soh-metric-val">
                    {cyclesUsed} / {expectedCycles}
                  </span>
                </div>
                <div className="soh-bar-track">
                  <div
                    className="soh-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(4, Math.round((cyclesUsed / expectedCycles) * 100)))}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="filter-toolbar">
        <div className="filter-tabs" role="tablist" aria-label="Filter passport sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'ALL'}
            className={`filter-tab ${activeFilter === 'ALL' ? 'filter-tab--active' : ''}`}
            onClick={() => setActiveFilter('ALL')}
          >
            All ({filteredFields.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'PUBLIC'}
            className={`filter-tab ${activeFilter === 'PUBLIC' ? 'filter-tab--active' : ''}`}
            onClick={() => setActiveFilter('PUBLIC')}
          >
            Public
          </button>
          {accessTierGranted !== 'PUBLIC' && (
            <button
              type="button"
              role="tab"
              aria-selected={activeFilter === 'REPAIR_SOH'}
              className={`filter-tab ${activeFilter === 'REPAIR_SOH' ? 'filter-tab--active' : ''}`}
              onClick={() => setActiveFilter('REPAIR_SOH')}
            >
              Service &amp; Health
            </button>
          )}
          {accessTierGranted === 'AUTHORITIES' && (
            <button
              type="button"
              role="tab"
              aria-selected={activeFilter === 'AUTHORITIES'}
              className={`filter-tab ${activeFilter === 'AUTHORITIES' ? 'filter-tab--active' : ''}`}
              onClick={() => setActiveFilter('AUTHORITIES')}
            >
              Compliance
            </button>
          )}
        </div>

        <label htmlFor="passport-field-search" className="sr-only">
          Search specifications
        </label>
        <input
          id="passport-field-search"
          type="search"
          className="search-input"
          placeholder="Search specifications…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <div className="section-list">
        {showPublicSections && (
          <>
            <FieldSectionCard
              id="identification"
              title="Identity & Composition"
              subtitle="Manufacturer, materials & safety"
              tierBadge="PUBLIC"
              fields={identificationFields}
              defaultOpen
            />

            <FieldSectionCard
              id="performance"
              title="Performance & Durability"
              subtitle="Capacity, voltages & cycle life"
              tierBadge="PUBLIC"
              fields={performanceFields}
              defaultOpen={Boolean(searchQuery)}
            />

            <FieldSectionCard
              id="compliance"
              title="Certifications & Recycling"
              subtitle="Markings, EU conformity & end-of-life"
              tierBadge="PUBLIC"
              fields={complianceFields}
              defaultOpen={Boolean(searchQuery)}
            />
          </>
        )}

        {showRepairSections && (
          <>
            <FieldSectionCard
              id="repair-dismantling"
              title="Repair, Spares & Dismantling"
              subtitle="Authorized technician & recycler records"
              tierBadge="LEGITIMATE_INTEREST"
              fields={repairDismantlingFields}
              defaultOpen
            />

            <FieldSectionCard
              id="dynamic-soh"
              title="Battery Health & Usage Telemetry"
              subtitle="Live BMS State of Health & lifecycle metrics"
              tierBadge="LEGITIMATE_INTEREST"
              fields={dynamicSohFields}
              defaultOpen
            />
          </>
        )}

        {showAuthoritySections && (
          <FieldSectionCard
            id="authorities"
            title="Compliance Test Reports"
            subtitle="Notified body & market surveillance evidence"
            tierBadge="AUTHORITIES"
            fields={authorityFields}
            defaultOpen
          />
        )}

        {showPublicSections && (
          <FieldSectionCard
            id="voluntary"
            title="Additional Manufacturer Info"
            subtitle="Optional manufacturer disclosures"
            tierBadge="PUBLIC"
            fields={voluntaryFields}
            defaultOpen={Boolean(searchQuery)}
          />
        )}
      </div>

      {accessTierGranted !== 'AUTHORITIES' && (
        <section className="restricted-notice" aria-label="Restricted access notice">
          <div>
            <h2>Need Service or Inspection Data?</h2>
            <p>
              {accessTierGranted === 'PUBLIC'
                ? 'Dismantling guides, spare parts, live BMS health metrics, and lab test reports are restricted to accredited technicians and inspectors.'
                : 'You have technician access. Market surveillance inspectors can sign in to view lab compliance test reports.'}
            </p>
          </div>
          <button
            id="btn-unlock-tiers"
            type="button"
            className="btn btn-primary"
            onClick={onOpenLogin}
          >
            Sign In to Unlock
          </button>
        </section>
      )}

      <div className="passport-uid-strip">
        <span>Passport ID: <code>{passport.uniqueIdentifier}</code></span>
        <span>Verified on <strong>Avizaa DPP Platform</strong> · EU 2023/1542</span>
      </div>

      {showQrModal && (
        <QrExportModal
          modelName={passport.modelName}
          gtin={passport.gtin}
          batch={passport.batchLot}
          serial={passport.serialNumber}
          gs1DigitalLink={gs1DigitalLink}
          onClose={() => setShowQrModal(false)}
        />
      )}

      <RepairDisposalChat
        gtin={passport.gtin}
        batch={passport.batchLot}
        serial={passport.serialNumber}
        modelName={passport.modelName}
        accessTier={accessTierGranted}
        token={session?.token ?? null}
      />
    </main>
  );
}
