import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { submitComplianceLead } from '../api/passportClient';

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
    badge: 'SME & Importers',
    name: 'Starter Compliance',
    price: '£199',
    cadence: '/ month',
    summary: 'For EU/UK e-bike, LMT, and industrial battery importers launching their first compliant lines.',
    features: [
      'Up to 1,000 active GS1 Digital Link passports / year',
      'All 71+1 EU Guidance v5 data points + Art. 77(2) 3-tier RBAC',
      'AI PDF Datasheet-to-Passport extractor (Gemini)',
      'Bulk CSV & Sequential Batch Minting + Print-Ready QR ZIP',
      'Branded PDF & CSV Feb 2027 Compliance Gap Reports',
      'Hosted on EU/UK sovereign cloud with custom subdomain support',
    ],
    ctaLabel: 'Start with Starter (£199/mo)',
    planValue: 'Starter (£199/mo)',
  },
  {
    id: 'pro',
    badge: 'Most Popular · OEM & BESS',
    name: 'Pro Factory & BMS',
    price: '£499',
    cadence: '/ month',
    highlight: true,
    summary: 'Full factory line automation, live BMS telemetry sync, and mobile NFC/QR inspection apps.',
    features: [
      'Up to 10,000 active GS1 Digital Link passports / year',
      'Everything in Starter + Live BMS Telemetry Webhook API (Points 62–71)',
      'Android & iOS Field App (QR + NFC NTAG Sticker Writer & Verifier)',
      'Multi-role accounts (Repairers, Recyclers, Market Authorities)',
      'AI Repair & Disposal Assistant embedded on every public passport',
      'Priority EU customs & notified-body audit support',
    ],
    ctaLabel: 'Book Pro Onboarding (£499/mo)',
    planValue: 'Pro (£499/mo)',
  },
  {
    id: 'sprint',
    badge: '48-Hour Turnkey',
    name: 'Done-For-You Sprint',
    price: '£999',
    cadence: 'one-off setup',
    summary: 'Send us your existing PDF datasheets — Avizaa builds, verifies, and publishes your live passports in 48 hours.',
    features: [
      'Complete EU 2023/1542 readiness audit on up to 5 battery models',
      '72-point data extraction, SHA-256 doc hashing & gap remediation checklist',
      'Production-ready GS1 QR SVG + thermal printer CSV manifest ZIP',
      'First 30 days of Pro hosting included free',
      'Direct handover session with Avizaa compliance engineers',
    ],
    ctaLabel: 'Book 48h Compliance Sprint (£999)',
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
    document.title = 'Pricing & Free EU Feb 2027 Compliance Audit — Avizaa DPP';
    const timer = window.setInterval(() => {
      setDaysLeft(Math.max(0, Math.ceil((DEADLINE_MS - Date.now()) / (1000 * 60 * 60 * 24))));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const urgencyLabel = useMemo(() => {
    if (daysLeft === 0) return 'EU Mandate Active — Immediate Compliance Required';
    return `${daysLeft} days until mandatory 18 February 2027 EU Battery Passport enforcement`;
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
            <p className="hero-eyebrow">Avizaa LTD · Regulation (EU) 2023/1542 Commercial Plans</p>
            <h1 className="hero-title">EU Battery Passport Compliance — Without Enterprise Bloat</h1>
            <p className="hero-subtitle">
              Enterprise suites charge €12,000–€50,000/year and take 6 months to integrate. Avizaa DPP gets your EV,
              LMT, and Industrial (&gt; 2 kWh) batteries compliant with Guidance v5 in 48 hours.
            </p>
          </div>
          <div className="countdown-box" aria-live="polite">
            <span className="countdown-number">{daysLeft}</span>
            <span className="countdown-unit">DAYS LEFT</span>
            <span className="countdown-date">18 Feb 2027 Mandate</span>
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
            Request Free Gap Audit ↓
          </button>
        </div>
      </section>

      {/* 3 PRICING CARDS */}
      <section aria-labelledby="pricing-plans-heading">
        <div className="directory-section-header">
          <h2 id="pricing-plans-heading">Transparent SME &amp; OEM Pricing</h2>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            No per-scan fees · Cancel anytime · Custom domain included on Pro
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
            <h2 id="benchmark-heading">How Avizaa DPP Compares to Legacy Providers</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Built specifically for fast-moving e-bike brands, BESS integrators, and EU/UK battery importers.
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
            Inspect Live Public Passports ↗
          </button>
        </div>

        <div className="table-scroll-wrap" style={{ marginTop: 14 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Platform</th>
                <th>Typical Annual Cost</th>
                <th>Setup Time</th>
                <th>AI PDF Extraction</th>
                <th>Bulk QR ZIP + NFC App</th>
                <th>BMS Live API</th>
              </tr>
            </thead>
            <tbody>
              <tr className="benchmark-row--avizaa">
                <td><strong>Avizaa DPP (Starter / Pro)</strong></td>
                <td><strong>£2,388 – £5,988 / yr</strong></td>
                <td><strong>48 hours</strong></td>
                <td>Included (Gemini)</td>
                <td>Included (SVG + Android/iOS)</td>
                <td>Included (Pro)</td>
              </tr>
              <tr>
                <td>Enterprise Telecom DPP Suites</td>
                <td>€17,988+ / yr</td>
                <td>4–12 weeks</td>
                <td>Manual / Paid Add-on</td>
                <td>Web only</td>
                <td>Enterprise tier</td>
              </tr>
              <tr>
                <td>Blockchain Traceability Vendors</td>
                <td>€11,900 – €50,000+ / yr</td>
                <td>2–6 months</td>
                <td>Custom Consulting</td>
                <td>Custom Integration</td>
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
            <span className="badge badge--public">Free 60-Second EU Readiness Check</span>
            <h2 id="audit-form-heading" style={{ marginTop: 10 }}>
              Request Your Free Feb 2027 Battery Compliance Gap Audit
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Tell us which battery category you sell into the EU/EEA. Our compliance team will run your datasheet
              through Avizaa DPP&apos;s 72-point Guidance v5 engine and send you a branded PDF Gap Audit + live demo
              GS1 QR passport within 24 hours.
            </p>
            <ul className="audit-checklist">
              <li>Exact EU Regulation 2023/1542 scope check (EV, LMT, Industrial &gt; 2 kWh)</li>
              <li>Missing mandatory field breakdown (Points 1–71 + BMS 62–66)</li>
              <li>Dormant vs active Feb 2027 compliance rules verified (Points 18–23)</li>
              <li>Sample GS1 Digital Link QR code ready to scan on your phone</li>
            </ul>
          </div>

          <div>
            {confirmation ? (
              <div className="audit-success-box" role="status">
                <span className="badge badge--public">Audit Request Confirmed</span>
                <h3>We&apos;ve Received Your Request</h3>
                <p>{confirmation.message}</p>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Reference ID: <code>{confirmation.leadId}</code>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate('/')}
                  >
                    Explore Live Demo Passports →
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmation(null)}
                  >
                    Submit Another Request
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
                    <label htmlFor="lead-company">Company / Brand *</label>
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
                    <label htmlFor="lead-category">Primary Battery Category</label>
                    <select
                      id="lead-category"
                      className="form-input"
                      value={batteryCategory}
                      onChange={(e) => setBatteryCategory(e.target.value)}
                    >
                      <option value="LMT">LMT (E-Bikes, E-Scooters, Light Mobility)</option>
                      <option value="INDUSTRIAL_GT_2KWH">Industrial / BESS (&gt; 2 kWh)</option>
                      <option value="EV">Electric Vehicle (EV)</option>
                      <option value="MULTI_CATEGORY">Multiple Categories / Importer</option>
                    </select>
                  </div>
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="lead-volume">Estimated Annual Units (EU Market)</label>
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
                    <label htmlFor="lead-plan">Interested Plan</label>
                    <select
                      id="lead-plan"
                      className="form-input"
                      value={planInterest}
                      onChange={(e) => setPlanInterest(e.target.value)}
                    >
                      <option value="Free 60-Second Compliance Gap Audit">Free 60-Second Compliance Gap Audit</option>
                      <option value="Starter (£199/mo)">Starter (£199/mo)</option>
                      <option value="Pro (£499/mo)">Pro (£499/mo)</option>
                      <option value="48h Compliance Sprint (£999 one-off)">48h Compliance Sprint (£999 one-off)</option>
                      <option value="Enterprise / White-Label">Enterprise / White-Label</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="lead-notes">Battery Models / Notes (Optional)</label>
                  <textarea
                    id="lead-notes"
                    rows={3}
                    className="form-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="E.g. 3 e-bike battery SKUs (500Wh–900Wh), need NFC labels and BMS sync before Feb 2027..."
                  />
                </div>

                <button
                  id="btn-submit-audit-lead"
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submitting}
                >
                  {submitting ? 'Sending Request…' : 'Request Free EU Feb 2027 Compliance Audit →'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
