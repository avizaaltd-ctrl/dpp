import { useEffect, useMemo, useState } from 'react';
import {
  fetchPublishedDirectory,
  type PublicPassportDirectoryItem,
} from '../api/passportClient';
import { BatterySchematic } from '../components/BatterySchematic';
import { GooglePlayBadge } from '../components/GooglePlayBadge';
import { ScannerModal } from '../components/ScannerModal';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

const DEADLINE_MS = Date.UTC(2027, 1, 18, 0, 0, 0);

type CheckerType = 'LMT' | 'EV' | 'INDUSTRIAL' | 'PORTABLE_SLI';

export function LandingPage({ onNavigate }: LandingPageProps) {
  const [samples, setSamples] = useState<PublicPassportDirectoryItem[]>([]);
  const [showScanner, setShowScanner] = useState(false);

  // Interactive 30-second EU Scope Eligibility Checker
  const [checkerType, setCheckerType] = useState<CheckerType>('LMT');
  const [checkerKwh, setCheckerKwh] = useState('0.75');
  const [checkerBms, setCheckerBms] = useState(true);

  const daysLeft = useMemo(
    () => Math.max(0, Math.ceil((DEADLINE_MS - Date.now()) / (1000 * 60 * 60 * 24))),
    [],
  );

  useEffect(() => {
    document.title = 'Avizaa DPP — EU Battery Passport Platform for Brands & Importers';
    fetchPublishedDirectory()
      .then((list) => setSamples(list.slice(0, 3)))
      .catch(() => undefined);
  }, []);

  const eligibility = useMemo(() => {
    const kwh = Number.parseFloat(checkerKwh) || 0;
    if (checkerType === 'PORTABLE_SLI') {
      return {
        mandatory: false,
        title: 'Exempt from EU Battery Passport',
        summary:
          'Portable batteries and conventional SLI starter batteries are exempt from Article 77 Digital Battery Passports (standard EU QR & CE labelling rules still apply).',
        pointsNote: '0 passport points required',
      };
    }
    if (checkerType === 'INDUSTRIAL' && kwh <= 2) {
      return {
        mandatory: false,
        title: 'Exempt (Industrial ≤ 2 kWh)',
        summary:
          'Only industrial batteries with a capacity strictly greater than 2 kWh require a Digital Battery Passport under Regulation (EU) 2023/1542.',
        pointsNote: 'Required only above 2.0 kWh',
      };
    }
    return {
      mandatory: true,
      title: 'Battery Passport Mandatory by 18 Feb 2027',
      summary: checkerBms
        ? 'Every serialized unit placed on the EU/EEA market needs a unique GS1 Digital Link QR code, 3-tier access control, and live BMS State of Health (Points 62–66).'
        : 'Every serialized unit placed on the EU/EEA market needs a unique GS1 Digital Link QR code and 3-tier role-based access control under EU Regulation 2023/1542.',
      pointsNote: checkerBms
        ? 'Full Guidance v5 + BMS SoH (62–66) mandatory'
        : 'Guidance v5 mandatory (Points 18–23 dormant for Feb 2027)',
    };
  }, [checkerType, checkerKwh, checkerBms]);

  return (
    <main className="page-shell">
      {/* 1. B2B SAAS PLATFORM HERO */}
      <section className="hero-dark">
        <div className="pricing-hero-top">
          <div style={{ maxWidth: 680 }}>
            <p className="hero-eyebrow">Avizaa LTD · Multi-Tenant EU Battery Passport Platform</p>
            <h1 className="hero-title">
              EU Battery Passports for Manufacturers, Importers &amp; OEMs
            </h1>
            <p className="hero-subtitle">
              Turn battery datasheets into white-labelled GS1 QR passports, factory NFC labels, and live BMS health
              records — launch your brand&apos;s EU 2023/1542 compliance in 48 hours.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginTop: 22 }}>
              <button
                id="btn-hero-start-pilot"
                type="button"
                className="btn btn-hero"
                onClick={() => onNavigate('/signup')}
              >
                Start Free Pilot (10 Passports) →
              </button>
              <button
                type="button"
                className="btn btn-ghost-dark"
                onClick={() => onNavigate('/pricing')}
              >
                Pricing &amp; Free Audit
              </button>
              <GooglePlayBadge />
            </div>
          </div>

          <div className="countdown-box" aria-live="polite">
            <span className="countdown-number">{daysLeft}</span>
            <span className="countdown-unit">DAYS LEFT</span>
            <span className="countdown-date">18 Feb 2027 Mandate</span>
          </div>
        </div>

        <div className="pricing-urgency-bar">
          <span className="urgency-dot" aria-hidden="true" />
          <span>
            Built for <strong>EV</strong>, <strong>E-Bike / LMT</strong>, and <strong>Industrial / BESS (&gt; 2 kWh)</strong>{' '}
            brands · Hosted under your brand with strict tenant isolation
          </span>
          <button
            type="button"
            className="btn btn-ghost-dark"
            style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: '0.8rem' }}
            onClick={() => setShowScanner(true)}
          >
            Scan a Battery QR / NFC
          </button>
        </div>
      </section>

      {/* 2. HOW THE PLATFORM WORKS (3-STEP WORKFLOW) */}
      <section aria-labelledby="workflow-heading">
        <div className="directory-section-header">
          <h2 id="workflow-heading">From Datasheet to Compliant Battery Passport in 3 Steps</h2>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/signup')}>
            Create Free Workspace →
          </button>
        </div>

        <div className="pricing-grid">
          <article className="pricing-card">
            <span className="badge badge--public">Step 1 · Master Model</span>
            <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--font-display)' }}>
              Import a Datasheet Once
            </h3>
            <p className="pricing-summary">
              Upload any battery PDF specification sheet. Avizaa&apos;s AI maps your attributes to all 71+1 EU Guidance v5
              data points and flags any missing fields before production.
            </p>
          </article>

          <article className="pricing-card">
            <span className="badge badge--li">Step 2 · Serialized Scale</span>
            <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--font-display)' }}>
              Mint Units &amp; Export QR / NFC
            </h3>
            <p className="pricing-summary">
              Generate hundreds of serialized GS1 Digital Link passports from CSV, sequential ranges, or REST API —
              download print-ready vector QR ZIPs or program NTAG NFC stickers via our Android app.
            </p>
          </article>

          <article className="pricing-card">
            <span className="badge badge--public">Step 3 · White-Label &amp; BMS</span>
            <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--font-display)' }}>
              Publish Under Your Brand
            </h3>
            <p className="pricing-summary">
              Every scanned battery displays your company&apos;s logo, EORI, and safety documents, enforces 3-tier EU
              Article 77(2) access control, ingests live BMS telemetry, and exports EU Registry CSV / JSON-LD.
            </p>
          </article>
        </div>
      </section>

      {/* 3. INTERACTIVE 30-SECOND EU 2027 SCOPE ELIGIBILITY CHECKER */}
      <section className="portal-card" style={{ marginTop: 24 }} aria-labelledby="checker-heading">
        <div className="audit-lead-grid">
          <div>
            <span className="badge badge--li">30-Second Regulation Check</span>
            <h2 id="checker-heading" style={{ marginTop: 10 }}>
              Does Your Battery Need an EU Passport?
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Check EU Regulation 2023/1542 Article 77 applicability for your product line before the 18 February 2027
              deadline.
            </p>

            <div className="portal-form-grid" style={{ marginTop: 14 }}>
              <div className="form-group">
                <label htmlFor="checker-type">Battery Category</label>
                <select
                  id="checker-type"
                  className="form-input"
                  value={checkerType}
                  onChange={(e) => setCheckerType(e.target.value as CheckerType)}
                >
                  <option value="LMT">E-Bike / E-Scooter / Light Mobility (LMT)</option>
                  <option value="INDUSTRIAL">Industrial / Energy Storage (BESS)</option>
                  <option value="EV">Electric Vehicle (EV)</option>
                  <option value="PORTABLE_SLI">Portable / Conventional SLI Starter</option>
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="checker-kwh">Rated Energy Capacity (kWh)</label>
                <input
                  id="checker-kwh"
                  type="number"
                  step="0.1"
                  min="0"
                  className="form-input"
                  value={checkerKwh}
                  onChange={(e) => setCheckerKwh(e.target.value)}
                />
              </div>
            </div>

            <label className="checkbox-inline" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={checkerBms}
                onChange={(e) => setCheckerBms(e.target.checked)}
              />
              <span>Battery pack includes a Battery Management System (BMS)</span>
            </label>
          </div>

          <div
            className={eligibility.mandatory ? 'audit-success-box' : 'portal-card'}
            style={{ margin: 0, height: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <span className={`badge ${eligibility.mandatory ? 'badge--public' : 'badge--li'}`}>
              {eligibility.mandatory ? 'In Scope · EU 2023/1542' : 'Out of Scope'}
            </span>
            <h3 style={{ margin: '4px 0 0', fontFamily: 'var(--font-display)' }}>{eligibility.title}</h3>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {eligibility.summary}
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {eligibility.pointsNote}
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate('/signup')}
              >
                Start Free Pilot →
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('/pricing')}
              >
                Request Free Audit
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. WHO USES AVIZAA DPP */}
      <section style={{ marginTop: 24 }} aria-labelledby="use-cases-heading">
        <div className="directory-section-header">
          <h2 id="use-cases-heading">Built for Every Battery Market Role</h2>
        </div>
        <div className="directory-grid">
          <article className="passport-card">
            <span className="badge badge--li">E-Bike &amp; LMT Brands</span>
            <h3 style={{ margin: '8px 0 4px' }}>High-Volume Serialized Packs</h3>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Import a model once, mint thousands of serialized GS1 QR labels as thermal-printer ZIP packs, and verify
              NFC stickers on the factory line.
            </p>
          </article>
          <article className="passport-card">
            <span className="badge badge--li">BESS &amp; Industrial &gt; 2 kWh</span>
            <h3 style={{ margin: '8px 0 4px' }}>Live BMS Telemetry &amp; Audits</h3>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Connect your energy management system via permanent tenant API keys to stream live State of Health
              (Points 62–71) into each rack&apos;s passport.
            </p>
          </article>
          <article className="passport-card">
            <span className="badge badge--public">Importers &amp; Consultants</span>
            <h3 style={{ margin: '8px 0 4px' }}>White-Label Client Workspaces</h3>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Manage isolated brand workspaces with each client&apos;s own logo, EORI number, Declarations of
              Conformity, and EU DPP Registry exports.
            </p>
          </article>
        </div>
      </section>

      {/* 5. INTERACTIVE LIVE DEMO PASSPORTS (CLEARLY LABELLED AS SAMPLE CUSTOMER PASSPORTS) */}
      {samples.length > 0 && (
        <section style={{ marginTop: 28 }} aria-labelledby="live-samples-heading">
          <div className="directory-section-header">
            <div>
              <h2 id="live-samples-heading">Interactive Sample Customer Passports</h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Preview what end-users, repairers, and EU authorities see when they scan a QR code hosted on Avizaa DPP.
              </p>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/lookup')}>
              Open Full Lookup &amp; Scanner →
            </button>
          </div>

          <div className="directory-grid">
            {samples.map((p) => (
              <article key={p.gs1Path} className="passport-card">
                <div className="passport-card-head">
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge badge--public">Sample Brand</span>
                      <span className="badge badge--li">
                        {p.batteryCategory === 'INDUSTRIAL_GT_2KWH'
                          ? 'Industrial'
                          : p.batteryCategory === 'LMT'
                            ? 'E-Bike & LMT'
                            : p.batteryCategory}
                      </span>
                    </div>
                    <h3>{p.modelName}</h3>
                  </div>
                  <BatterySchematic category={p.batteryCategory} tone="light" />
                </div>

                <div className="passport-card-specs">
                  <span><strong>{p.capacityKwh} kWh</strong></span>
                  <span><strong>{p.hasBms ? 'Smart BMS' : 'Standard'}</strong></span>
                  <span style={{ textTransform: 'capitalize' }}>{p.batteryStatus}</span>
                </div>

                <div className="passport-card-path">{p.gs1Path}</div>

                <div style={{ display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => onNavigate(p.gs1Path)}
                  >
                    Preview Live Passport →
                  </button>
                  <a
                    href={`${p.gs1Path}/qr?format=svg`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                  >
                    QR
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {showScanner && (
        <ScannerModal
          onClose={() => setShowScanner(false)}
          onResolvedPath={(path) => {
            setShowScanner(false);
            onNavigate(path);
          }}
        />
      )}
    </main>
  );
}
