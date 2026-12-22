import { useEffect, useState } from 'react';
import {
  fetchPassportByGs1,
  type AuthSession,
  type PassportField,
  type ResolvedPassportPayload,
} from '../api/passportClient';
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

function findField(fields: PassportField[], pointNumber: number): PassportField | undefined {
  return fields.find((f) => f.pointNumber === pointNumber);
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchPassportByGs1(gtin, batch, serial, session?.token ?? null)
      .then((payload) => {
        if (!active) return;
        setData(payload);
        document.title = `${payload.passport.modelName} — Avizaa EU Battery Passport`;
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

  if (loading) {
    return (
      <main className="page-shell">
        <div className="passport-hero">
          <p className="passport-eyebrow">Resolving GS1 Digital Link…</p>
          <h1 className="passport-title">Loading EU Battery Passport</h1>
          <p className="passport-subtitle">
            /01/{gtin}/10/{batch}/21/{serial}
          </p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="page-shell">
        <div className="passport-hero">
          <p className="passport-eyebrow">GS1 Digital Link Lookup</p>
          <h1 className="passport-title">Passport Not Found</h1>
          <div className="alert-error">{error ?? 'No published passport matched this identifier.'}</div>
          <a href="/" className="btn btn-secondary">
            Return to Passport Directory
          </a>
        </div>
      </main>
    );
  }

  const { passport, fields, accessTierGranted, gs1DigitalLink } = data;

  const manufacturerField = findField(fields, 3);
  const chemistryField = findField(fields, 12);
  const extinguishingField = findField(fields, 14);
  const hazardousField = findField(fields, 13);
  const wasteField = findField(fields, 44);

  const identificationFields = fields.filter((f) =>
    ['IDENTIFICATION', 'COMPOSITION_PUBLIC'].includes(f.section),
  );
  const performanceFields = fields.filter((f) =>
    ['PERFORMANCE_PUBLIC', 'SUSTAINABILITY'].includes(f.section),
  );
  const complianceFields = fields.filter((f) => f.section === 'COMPLIANCE_PUBLIC');
  const repairDismantlingFields = fields.filter((f) => f.section === 'REPAIR_DISMANTLING');
  const dynamicSohFields = fields.filter((f) =>
    ['DYNAMIC_PERFORMANCE', 'STATE_OF_HEALTH', 'LIFECYCLE_TELEMETRY'].includes(f.section),
  );
  const authorityFields = fields.filter((f) => f.section === 'AUTHORITIES_ONLY');
  const voluntaryFields = fields.filter((f) => f.section === 'VOLUNTARY');

  return (
    <main className="page-shell">
      <article className="passport-hero">
        <div className="passport-hero-top">
          <div>
            <p className="passport-eyebrow">
              Regulation (EU) 2023/1542 · Digital Battery Passport
            </p>
            <h1 className="passport-title">{passport.modelName}</h1>
            <p className="passport-subtitle">
              {formatShort(manufacturerField, 'Registered Manufacturer')} · Model {passport.modelCode}
            </p>
          </div>
          <button
            id="btn-open-qr-modal"
            type="button"
            className="btn btn-primary"
            onClick={() => setShowQrModal(true)}
          >
            Export QR Code
          </button>
        </div>

        <div className="gs1-bar">
          <span className="gs1-uri">{gs1DigitalLink}</span>
          <span className="badge badge--public">GS1 Digital Link</span>
        </div>

        <div className="meta-strip">
          <div>
            <span className="meta-item-label">Category</span>
            <span className="meta-item-value">{passport.batteryCategory.replace(/_/g, ' ')}</span>
          </div>
          <div>
            <span className="meta-item-label">Energy Capacity</span>
            <span className="meta-item-value">{passport.capacityKwh} kWh</span>
          </div>
          <div>
            <span className="meta-item-label">Chemistry</span>
            <span className="meta-item-value">{formatShort(chemistryField, '—')}</span>
          </div>
          <div>
            <span className="meta-item-label">Lifecycle Status</span>
            <span className="meta-item-value" style={{ textTransform: 'capitalize' }}>
              {passport.batteryStatus}
            </span>
          </div>
        </div>
      </article>

      <section className="safety-banner" aria-labelledby="safety-banner-heading">
        <h2 id="safety-banner-heading" className="safety-banner-title">
          Immediate Safety &amp; End-of-Life Disposal Summary
        </h2>
        <dl className="safety-grid">
          <div className="safety-item">
            <dt>Usable Extinguishing Agent (Point 14)</dt>
            <dd>{formatShort(extinguishingField)}</dd>
          </div>
          <div className="safety-item">
            <dt>Hazardous Substances (Point 13)</dt>
            <dd>{formatShort(hazardousField)}</dd>
          </div>
          <div className="safety-item" style={{ gridColumn: '1 / -1' }}>
            <dt>Waste Battery Prevention &amp; Collection (Point 44 · Art. 74)</dt>
            <dd>{formatShort(wasteField)}</dd>
          </div>
        </dl>
      </section>

      <div className="section-list">
        <FieldSectionCard
          id="identification"
          title="General Identification & Public Composition"
          subtitle="Annex XIII Point 1 (Points 1–15)"
          tierBadge="PUBLIC"
          fields={identificationFields}
          defaultOpen
        />

        <FieldSectionCard
          id="performance"
          title="Performance, Voltages & Durability"
          subtitle="Annex XIII Point 1 (Points 24–40)"
          tierBadge="PUBLIC"
          fields={performanceFields}
        />

        <FieldSectionCard
          id="compliance"
          title="Markings, EU Declaration of Conformity & Waste Info"
          subtitle="Annex XIII Point 1 (Points 41–44)"
          tierBadge="PUBLIC"
          fields={complianceFields}
        />

        <FieldSectionCard
          id="repair-dismantling"
          title="Detailed Composition, Spares, Dismantling & Safety"
          subtitle="Annex XIII Point 2 (Points 46–49)"
          tierBadge="LEGITIMATE_INTEREST"
          fields={repairDismantlingFields}
          defaultOpen
        />

        <FieldSectionCard
          id="dynamic-soh"
          title="Individual Battery State of Health (BMS 62–66) & Telemetry"
          subtitle="Annex XIII Point 4 (Points 51–71)"
          tierBadge="LEGITIMATE_INTEREST"
          fields={dynamicSohFields}
          defaultOpen
        />

        <FieldSectionCard
          id="authorities"
          title="Compliance Test Reports & Conformity Evidence"
          subtitle="Annex XIII Point 3 (Point 50)"
          tierBadge="AUTHORITIES"
          fields={authorityFields}
          defaultOpen
        />

        <FieldSectionCard
          id="voluntary"
          title="Voluntary Manufacturer Information"
          subtitle="Guidance v5 Data Point 72"
          tierBadge="PUBLIC"
          fields={voluntaryFields}
        />
      </div>

      {accessTierGranted !== 'AUTHORITIES' && (
        <section className="restricted-notice" aria-label="Restricted access tiers notice">
          <div>
            <h2>Restricted Regulatory Tiers (Article 77(2))</h2>
            <p>
              {accessTierGranted === 'PUBLIC'
                ? 'Dismantling manuals, spare part numbers, BMS State of Health (Points 62–66), and compliance test reports (Point 50) are strictly hidden from unauthenticated views. Accredited repairers, recyclers, and authorities can sign in to unlock authorized tiers.'
                : 'You are viewing Legitimate Interest data. Accredited Market Surveillance Authorities and Notified Bodies may sign in to inspect compliance test reports (Point 50).'}
            </p>
          </div>
          <button
            id="btn-unlock-tiers"
            type="button"
            className="btn btn-secondary"
            onClick={onOpenLogin}
          >
            Sign In for Restricted Tiers
          </button>
        </section>
      )}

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
