import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { submitComplianceLead } from '../api/passportClient';
import { GooglePlayBadge } from '../components/GooglePlayBadge';

interface PricingPageProps {
  onNavigate: (path: string) => void;
}

const DEADLINE_MS = Date.UTC(2027, 1, 18, 0, 0, 0); // 18 February 2027 00:00 UTC

interface PricingTier {
  id: string;
  badge: string;
  name: string;
  price: string;
  cadence: string;
  highlight?: boolean;
  summary: string;
  features: string[];
  ctaLabel: string;
  planValue: string;
}

const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    badge: 'Growing Brands',
    name: 'Starter',
    price: '£199',
    cadence: '/ month',
    summary: 'Everything e-bike, LMT, and battery importers need to publish EU-compliant passports.',
    features: [
      'Up to 1,000 active battery passports / year',
      'Full EU 2023/1542 data schema & 3-tier access control',
      'AI PDF datasheet import (auto-fills specifications)',
      'Bulk CSV batch minting & print-ready QR ZIP packs',
      'Branded PDF & CSV compliance readiness reports',
    ],
    ctaLabel: 'Choose Starter',
    planValue: 'Starter (£199/mo)',
  },
  {
    id: 'pro',
    badge: 'Most Popular',
    name: 'Pro',
    price: '£499',
    cadence: '/ month',
    highlight: true,
    summary: 'Factory-scale automation with live BMS telemetry sync and iOS/Android NFC apps.',
    features: [
      'Up to 10,000 active battery passports / year',
      'Live BMS health & cycle telemetry API',
      'iOS & Android app for QR + NFC sticker writing',
      'Role-based access for repairers & inspectors',
      'Built-in AI safety & repair assistant on every passport',
    ],
    ctaLabel: 'Choose Pro',
    planValue: 'Pro (£499/mo)',
  },
  {
    id: 'sprint',
    badge: '48h Turnkey',
    name: 'Launch Sprint',
    price: '£999',
    cadence: 'one-off',
    summary: 'Send us your datasheets — our team builds, verifies, and launches your passports in 48 hours.',
    features: [
      'Full compliance audit on up to 5 battery models',
      'Done-for-you data extraction & gap remediation',
      'Print-ready GS1 QR labels + thermal printer CSV',
      'First 30 days of Pro hosting included free',
      'Live handover call with Avizaa compliance engineers',
    ],
    ctaLabel: 'Book 48h Sprint',
    planValue: '48h Compliance Sprint (£999 one-off)',
  },
];

export function PricingPage({ onNavigate }: PricingPageProps) {
  const [daysLeft, setDaysLeft] = useState<number>(() =>
    Math.max(0, Math.ceil((DEADLINE_MS - Date.now()) / (1000 * 60 * 60 * 24))),
  );

  // Lead form state
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [batteryCategory, setBatteryCategory] = useState('LMT');
  const [annualVolume, setAnnualVolume] = useState('1,000 - 10,000');
  const [planInterest, setPlanInterest] = useState('Pro (£499/mo)');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ leadId: string; message: string } | null>(null);

  useEffect(() => {
    document.title = 'Pricing & Free Compliance Audit — Avizaa DPP';
    const timer = window.setInterval(() => {
      setDaysLeft(Math.max(0, Math.ceil((DEADLINE_MS - Date.now()) / (1000 * 60 * 60 * 24))));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const urgencyLabel = useMemo(() => {
    if (daysLeft === 0) return 'EU Battery Passport enforcement is now active';
    return `${daysLeft} days until mandatory EU enforcement (18 Feb 2027)`;
  }, [daysLeft]);

  function selectPlanAndScroll(plan: string) {
    setPlanInterest(plan);
    const el = document.getElementById('free-audit-form');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSubmitLead(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await submitComplianceLead({
        fullName: fullName.trim(),
        companyName: companyName.trim(),
        workEmail: workEmail.trim(),
        batteryCategory,
        annualVolume,
        planInterest,
        notes: notes.trim(),
      });
      setConfirmation({ leadId: res.leadId, message: res.message });
      setFullName('');
      setCompanyName('');
      setWorkEmail('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit audit request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell">
      {/* HERO & COUNTDOWN */}
      <section className="hero-dark">
        <div className="pricing-hero-top">
          <div>
            <p className="hero-eyebrow">Simple, Transparent Pricing</p>
            <h1 className="hero-title">Battery Passports, Without the Enterprise Overhead</h1>
            <p className="hero-subtitle">
              Go from battery datasheets to live EU-compliant QR passports in 48 hours — built for e-bike brands,
              OEMs, and energy storage teams.
            </p>
          </div>
          <div className="countdown-box" aria-live="polite">
            <span className="countdown-number">{daysLeft}</span>
            <span className="countdown-unit">DAYS LEFT</span>
            <span className="countdown-date">18 Feb 2027</span>
          </div>
        </div>

        <div className="pricing-urgency-bar">
          <span className="urgency-dot" aria-hidden="true" />
          <span>{urgencyLabel}</span>
          <button
            type="button"
            className="btn btn-hero"
            style={{ marginLeft: 'auto', padding: '7px 14px', fontSize: '0.82rem' }}
            onClick={() => selectPlanAndScroll('Free 60-Second Compliance Gap Audit')}
          >
            Get Free Audit ↓
          </button>
        </div>
      </section>

      {/* 3 PRICING CARDS */}
      <section aria-labelledby="pricing-plans-heading">
        <div className="directory-section-header">
          <h2 id="pricing-plans-heading">Choose Your Plan</h2>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            No per-scan fees · Cancel anytime · Custom domain on Pro
          </span>
        </div>

        <div className="pricing-grid">
          {PRICING_TIERS.map((tier) => (
            <article
              key={tier.id}
              className={`pricing-card ${tier.highlight ? 'pricing-card--featured' : ''}`}
            >
              <div className="pricing-card-header">
                <span className={`badge ${tier.highlight ? 'badge--public' : 'badge--li'}`}>
                  {tier.badge}
                </span>
                <h3>{tier.name}</h3>
                <div className="pricing-price-row">
                  <span className="pricing-amount">{tier.price}</span>
                  <span className="pricing-cadence">{tier.cadence}</span>
                </div>
                <p className="pricing-summary">{tier.summary}</p>
              </div>

              <ul className="pricing-features">
                {tier.features.map((feat) => (
                  <li key={feat}>{feat}</li>
                ))}
              </ul>

              <button
                type="button"
                className={`btn ${tier.highlight ? 'btn-primary' : 'btn-secondary'}`}
                style={{ width: '100%', marginTop: 'auto' }}
                onClick={() => selectPlanAndScroll(tier.planValue)}
              >
                {tier.ctaLabel} →
              </button>
            </article>
          ))}
        </div>
      </section>

      {/* MARKET BENCHMARK STRIP */}
      <section className="portal-card benchmark-card" aria-labelledby="benchmark-heading">
        <div className="directory-section-header" style={{ marginTop: 0 }}>
          <div>
            <h2 id="benchmark-heading">Why Teams Switch to Avizaa</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Fast onboarding and transparent pricing compared to legacy compliance suites.
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
            View Live Demo ↗
          </button>
        </div>

        <div className="table-scroll-wrap" style={{ marginTop: 14 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Platform</th>
                <th>Annual Cost</th>
                <th>Launch Time</th>
                <th>AI PDF Import</th>
                <th>QR ZIP + Mobile NFC</th>
                <th>Live BMS API</th>
              </tr>
            </thead>
            <tbody>
              <tr className="benchmark-row--avizaa">
                <td><strong>Avizaa DPP</strong></td>
                <td><strong>£2,388 – £5,988 / yr</strong></td>
                <td><strong>48 hours</strong></td>
                <td>Included</td>
                <td>Included</td>
                <td>Included (Pro)</td>
              </tr>
              <tr>
                <td>Enterprise Telecom Suites</td>
                <td>€17,988+ / yr</td>
                <td>4–12 weeks</td>
                <td>Manual / Add-on</td>
                <td>Web only</td>
                <td>Enterprise only</td>
              </tr>
              <tr>
                <td>Blockchain Vendors</td>
                <td>€11,900 – €50,000+ / yr</td>
                <td>2–6 months</td>
                <td>Consulting</td>
                <td>Custom build</td>
                <td>Custom API</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* SELF-SERVE FREE COMPLIANCE GAP AUDIT LEAD FORM */}
      <section id="free-audit-form" className="portal-card audit-lead-card" aria-labelledby="audit-form-heading">
        <div className="audit-lead-grid">
          <div className="audit-lead-pitch">
            <span className="badge badge--public">Free Compliance Audit</span>
            <h2 id="audit-form-heading" style={{ marginTop: 10 }}>
              Get Your Free EU Readiness Report
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Share a few details about your batteries and we&apos;ll send back a tailored Feb 2027 gap report and a
              live scannable demo passport within 24 hours.
            </p>
            <ul className="audit-checklist">
              <li>EU scope &amp; category verification</li>
              <li>Missing mandatory fields &amp; BMS readiness score</li>
              <li>Clear remediation checklist for 18 Feb 2027</li>
              <li>Live GS1 QR demo passport ready to scan</li>
            </ul>
            <div style={{ marginTop: 18 }}>
              <p style={{ margin: '0 0 8px', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Try the live Android QR &amp; NFC field app:
              </p>
              <GooglePlayBadge />
            </div>
          </div>

          <div>
            {confirmation ? (
              <div className="audit-success-box" role="status">
                <span className="badge badge--public">Request Received</span>
                <h3>We&apos;ll Be in Touch Within 24 Hours</h3>
                <p>{confirmation.message}</p>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Reference: <code>{confirmation.leadId}</code>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate('/')}
                  >
                    Explore Demo Passports →
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmation(null)}
                  >
                    Send Another Request
                  </button>
                </div>
              </div>
            ) : (
              <form className="audit-form" onSubmit={handleSubmitLead}>
                {error && <div className="alert-error">{error}</div>}

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="lead-fullname">Full Name *</label>
                    <input
                      id="lead-fullname"
                      className="form-input"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Lindholm"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="lead-company">Company *</label>
                    <input
                      id="lead-company"
                      className="form-input"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Nordic Mobility GmbH"
                      required
                    />
                  </div>
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="lead-email">Work Email *</label>
                    <input
                      id="lead-email"
                      type="email"
                      className="form-input"
                      value={workEmail}
                      onChange={(e) => setWorkEmail(e.target.value)}
                      placeholder="alex@company.eu"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="lead-category">Battery Category</label>
                    <select
                      id="lead-category"
                      className="form-input"
                      value={batteryCategory}
                      onChange={(e) => setBatteryCategory(e.target.value)}
                    >
                      <option value="LMT">E-Bike &amp; Light Mobility (LMT)</option>
                      <option value="INDUSTRIAL_GT_2KWH">Industrial / Energy Storage (&gt; 2 kWh)</option>
                      <option value="EV">Electric Vehicle (EV)</option>
                      <option value="MULTI_CATEGORY">Multiple Categories</option>
                    </select>
                  </div>
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="lead-volume">Annual Volume</label>
                    <select
                      id="lead-volume"
                      className="form-input"
                      value={annualVolume}
                      onChange={(e) => setAnnualVolume(e.target.value)}
                    >
                      <option value="< 1,000">&lt; 1,000 units / year</option>
                      <option value="1,000 - 10,000">1,000 – 10,000 units / year</option>
                      <option value="10,000 - 50,000">10,000 – 50,000 units / year</option>
                      <option value="50,000+">50,000+ units / year</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="lead-plan">Plan Interest</label>
                    <select
                      id="lead-plan"
                      className="form-input"
                      value={planInterest}
                      onChange={(e) => setPlanInterest(e.target.value)}
                    >
                      <option value="Free 60-Second Compliance Gap Audit">Free Compliance Audit</option>
                      <option value="Starter (£199/mo)">Starter (£199/mo)</option>
                      <option value="Pro (£499/mo)">Pro (£499/mo)</option>
                      <option value="48h Compliance Sprint (£999 one-off)">Launch Sprint (£999 one-off)</option>
                      <option value="Enterprise / White-Label">Enterprise / Custom</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="lead-notes">Notes (Optional)</label>
                  <textarea
                    id="lead-notes"
                    rows={3}
                    className="form-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Tell us about your battery models, timeline, or NFC/BMS requirements..."
                  />
                </div>

                <button
                  id="btn-submit-audit-lead"
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submitting}
                >
                  {submitting ? 'Sending…' : 'Request Free Audit →'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
