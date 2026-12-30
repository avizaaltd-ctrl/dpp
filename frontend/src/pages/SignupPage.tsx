import { useEffect, useState, type FormEvent } from 'react';
import {
  registerTenantAccount,
  submitAccessRequest,
  type AccessRequestResponse,
  type AuthSession,
} from '../api/passportClient';

interface SignupPageProps {
  onSuccess: (session: AuthSession) => void;
  onNavigate: (path: string) => void;
  onOpenLogin: () => void;
}

type SignupMode = 'ORGANIZATION' | 'ACCREDITED';

function slugifyCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function SignupPage({ onSuccess, onNavigate, onOpenLogin }: SignupPageProps) {
  const [mode, setMode] = useState<SignupMode>('ORGANIZATION');

  // Tab 1: Brand / Importer (Organization) instant Free Pilot
  const [tenantName, setTenantName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [eoriNumber, setEoriNumber] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab 2: Repairer / Recycler / Authority (Individual or Workshop) accreditation request
  const [applicantType, setApplicantType] = useState<'INDIVIDUAL' | 'ORGANIZATION'>('INDIVIDUAL');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqPassword, setReqPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState<'LEGITIMATE_INTEREST' | 'AUTHORITIES'>(
    'LEGITIMATE_INTEREST',
  );
  const [countryCode, setCountryCode] = useState('GB');
  const [accreditationRef, setAccreditationRef] = useState('');
  const [notes, setNotes] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqResult, setReqResult] = useState<AccessRequestResponse | null>(null);

  useEffect(() => {
    document.title = 'Create Account — Avizaa DPP';
  }, []);

  function handleNameChange(value: string) {
    setTenantName(value);
    if (!slugEdited) {
      setTenantSlug(slugifyCompany(value));
    }
  }

  async function handleOrgSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await registerTenantAccount({
        tenantName: tenantName.trim(),
        tenantSlug: (tenantSlug.trim() || slugifyCompany(tenantName)).toLowerCase(),
        eoriNumber: eoriNumber.trim() || null,
        adminEmail: adminEmail.trim(),
        password,
      });
      onSuccess(session);
      onNavigate('/portal');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAccreditedSubmit(e: FormEvent) {
    e.preventDefault();
    setReqError(null);
    setSubmittingReq(true);
    try {
      const res = await submitAccessRequest({
        applicantType,
        fullName: fullName.trim(),
        organizationName:
          applicantType === 'ORGANIZATION'
            ? orgName.trim()
            : orgName.trim() || `${fullName.trim()} (Independent Technician)`,
        email: reqEmail.trim(),
        password: reqPassword,
        requestedRole,
        countryCode: countryCode.trim().toUpperCase(),
        accreditationRef: accreditationRef.trim(),
        notes: notes.trim(),
      });
      setReqResult(res);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'Unable to submit accreditation request.');
    } finally {
      setSubmittingReq(false);
    }
  }

  return (
    <main className="page-shell">
      <section className="hero-dark">
        <p className="hero-eyebrow">Avizaa DPP · Regulation (EU) 2023/1542 Onboarding</p>
        <h1 className="hero-title">
          {mode === 'ORGANIZATION'
            ? 'Create Your Brand Workspace'
            : 'Request Technician or Inspector Access'}
        </h1>
        <p className="hero-subtitle">
          {mode === 'ORGANIZATION'
            ? 'For battery manufacturers, OEMs, and EU importers issuing Digital Battery Passports. Includes a Free Pilot with 10 passports — no credit card required.'
            : 'For independent technicians, repair workshops, battery recyclers, and EU market surveillance authorities needing Tier 2 dismantling / BMS health or Tier 3 lab reports.'}
        </p>

        <div className="portal-tab-bar" role="tablist" aria-label="Account type">
          <button
            id="tab-signup-organization"
            type="button"
            role="tab"
            aria-selected={mode === 'ORGANIZATION'}
            className={`portal-tab ${mode === 'ORGANIZATION' ? 'portal-tab--active' : ''}`}
            onClick={() => setMode('ORGANIZATION')}
          >
            Battery Brand / Importer (Organization)
          </button>
          <button
            id="tab-signup-accredited"
            type="button"
            role="tab"
            aria-selected={mode === 'ACCREDITED'}
            className={`portal-tab ${mode === 'ACCREDITED' ? 'portal-tab--active' : ''}`}
            onClick={() => setMode('ACCREDITED')}
          >
            Repairer, Recycler or Authority (Verified Tier)
          </button>
        </div>
      </section>

      {mode === 'ORGANIZATION' ? (
        <section className="portal-card" style={{ marginTop: 22 }}>
          <div className="audit-lead-grid">
            <div>
              <span className="badge badge--public">Instant Free Pilot · 10 Passports</span>
              <h2 style={{ marginTop: 10 }}>For Economic Operators (Organizations)</h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Under Regulation (EU) 2023/1542 Art. 77, only the legal entity placing a battery on the EU market
                issues its Battery Passport. Create your organization workspace here and invite teammates anytime.
              </p>
              <ul className="audit-checklist">
                <li>Isolated multi-tenant workspace under your brand &amp; EORI</li>
                <li>White-label public QR pages with your logo &amp; accent color</li>
                <li>AI PDF datasheet extractor &amp; 18 Feb 2027 gap audit</li>
                <li>Bulk CSV / sequential serial minting + print-ready QR ZIP</li>
                <li>Permanent API keys for ERP, MES, and BMS telemetry sync</li>
                <li>1-click EU DPP Central Registry export (CSV &amp; JSON-LD)</li>
              </ul>
              <p style={{ marginTop: 16, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Battery buyer or consumer? You don&apos;t need an account —{' '}
                <a
                  href="/lookup"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/lookup');
                  }}
                >
                  look up any public battery passport directly →
                </a>
              </p>
              <p style={{ marginTop: 10, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Already registered?{' '}
                <a
                  href="#signin"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLogin();
                  }}
                >
                  Sign in here →
                </a>
              </p>
            </div>

            <form className="audit-form" onSubmit={handleOrgSubmit}>
              {error && <div className="alert-error">{error}</div>}

              <div className="form-group">
                <label htmlFor="signup-company">Company / Legal Entity Name *</label>
                <input
                  id="signup-company"
                  className="form-input"
                  placeholder="NordVolt Mobility GmbH"
                  value={tenantName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  required
                />
              </div>

              <div className="portal-form-grid">
                <div className="form-group">
                  <label htmlFor="signup-slug">Workspace ID (lowercase) *</label>
                  <input
                    id="signup-slug"
                    className="form-input"
                    placeholder="nordvolt-mobility"
                    pattern="[a-z0-9-]{2,80}"
                    value={tenantSlug}
                    onChange={(e) => {
                      setSlugEdited(true);
                      setTenantSlug(e.target.value.toLowerCase());
                    }}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="signup-eori">EU EORI Number (Optional)</label>
                  <input
                    id="signup-eori"
                    className="form-input"
                    placeholder="DE1234567890123"
                    value={eoriNumber}
                    onChange={(e) => setEoriNumber(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="signup-email">Work Email *</label>
                <input
                  id="signup-email"
                  type="email"
                  className="form-input"
                  placeholder="compliance@nordvolt.eu"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="signup-password">Password (min 8 characters) *</label>
                <input
                  id="signup-password"
                  type="password"
                  minLength={8}
                  className="form-input"
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button
                id="btn-submit-signup"
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={submitting}
              >
                {submitting ? 'Creating Workspace…' : 'Create Free Pilot Workspace →'}
              </button>
            </form>
          </div>
        </section>
      ) : (
        <section className="portal-card" style={{ marginTop: 22 }}>
          <div className="audit-lead-grid">
            <div>
              <span className="badge badge--li">EU Art. 77(2) Verified Access</span>
              <h2 style={{ marginTop: 10 }}>Individual or Workshop Accreditation</h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                To protect manufacturer IP and battery safety data, Tier 2 (dismantling guides, spare parts, live BMS
                State of Health) and Tier 3 (accredited lab compliance reports) require one-time verification.
              </p>
              <ul className="audit-checklist">
                <li>
                  <strong>Individual / Sole Trader:</strong> Certified e-bike, EV, or BESS repair technician
                </li>
                <li>
                  <strong>Workshop / Recycler:</strong> Authorized service center, second-life refurbisher, or recycling facility
                </li>
                <li>
                  <strong>Market Surveillance / Customs:</strong> National authority or notified body inspector
                </li>
                <li>Set your password now — once approved by Avizaa compliance review, sign in immediately</li>
              </ul>
              <p style={{ marginTop: 16, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Already approved?{' '}
                <a
                  href="#signin"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLogin();
                  }}
                >
                  Sign in here →
                </a>
              </p>
            </div>

            {reqResult ? (
              <div className="audit-form" style={{ borderLeft: '4px solid var(--accent-emerald)' }}>
                <span className="badge badge--public">Application Received · {reqResult.status}</span>
                <h2 style={{ marginTop: 12 }}>Accreditation Request Submitted</h2>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {reqResult.message}
                </p>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Reference ID: <code>{reqResult.requestId.slice(0, 8)}</code> · Account Email:{' '}
                  <strong>{reqEmail}</strong>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                  <button type="button" className="btn btn-primary" onClick={() => onNavigate('/lookup')}>
                    Browse Public Passports →
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setReqResult(null);
                      setReqEmail('');
                      setReqPassword('');
                      setAccreditationRef('');
                      setNotes('');
                    }}
                  >
                    Submit Another Request
                  </button>
                </div>
              </div>
            ) : (
              <form className="audit-form" onSubmit={handleAccreditedSubmit}>
                {reqError && <div className="alert-error">{reqError}</div>}

                <div className="form-group">
                  <label>Applying As *</label>
                  <div className="batch-mode-toggle" role="radiogroup" aria-label="Applicant type">
                    <button
                      id="btn-applicant-individual"
                      type="button"
                      className={`batch-mode-btn ${applicantType === 'INDIVIDUAL' ? 'batch-mode-btn--active' : ''}`}
                      onClick={() => setApplicantType('INDIVIDUAL')}
                    >
                      Individual / Sole Trader
                    </button>
                    <button
                      id="btn-applicant-organization"
                      type="button"
                      className={`batch-mode-btn ${applicantType === 'ORGANIZATION' ? 'batch-mode-btn--active' : ''}`}
                      onClick={() => setApplicantType('ORGANIZATION')}
                    >
                      Workshop / Recycler / Agency
                    </button>
                  </div>
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="req-full-name">Full Name *</label>
                    <input
                      id="req-full-name"
                      className="form-input"
                      placeholder="Lukas Meyer"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="req-org-name">
                      {applicantType === 'ORGANIZATION'
                        ? 'Workshop / Company / Agency Name *'
                        : 'Trading Name (Optional)'}
                    </label>
                    <input
                      id="req-org-name"
                      className="form-input"
                      placeholder={
                        applicantType === 'ORGANIZATION'
                          ? 'EuroFix EV & E-Bike Service GmbH'
                          : 'Independent EV Technician'
                      }
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      required={applicantType === 'ORGANIZATION'}
                    />
                  </div>
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="req-role">Requested Access Tier *</label>
                    <select
                      id="req-role"
                      className="form-input"
                      value={requestedRole}
                      onChange={(e) =>
                        setRequestedRole(e.target.value as 'LEGITIMATE_INTEREST' | 'AUTHORITIES')
                      }
                    >
                      <option value="LEGITIMATE_INTEREST">
                        Tier 2 — Repairer / Technician / Recycler
                      </option>
                      <option value="AUTHORITIES">
                        Tier 3 — Market Surveillance / Customs Authority
                      </option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="req-country">Country Code</label>
                    <input
                      id="req-country"
                      className="form-input"
                      placeholder="DE, FR, GB, NL…"
                      maxLength={8}
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="req-accreditation">
                    Accreditation, Repair License, VAT / EORI, or Agency Reference *
                  </label>
                  <input
                    id="req-accreditation"
                    className="form-input"
                    placeholder="e.g. DE-HWK-88241 / HV-Level-3 Cert / National MSA ID"
                    value={accreditationRef}
                    onChange={(e) => setAccreditationRef(e.target.value)}
                    required
                  />
                </div>

                <div className="portal-form-grid">
                  <div className="form-group">
                    <label htmlFor="req-email">Work / Professional Email *</label>
                    <input
                      id="req-email"
                      type="email"
                      className="form-input"
                      placeholder="lukas@eurofix-service.de"
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="req-password">Choose Password (min 8 chars) *</label>
                    <input
                      id="req-password"
                      type="password"
                      minLength={8}
                      className="form-input"
                      placeholder="Used once approved"
                      value={reqPassword}
                      onChange={(e) => setReqPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="req-notes">Additional Verification Details (Optional)</label>
                  <textarea
                    id="req-notes"
                    className="form-input"
                    rows={2}
                    placeholder="Website, recycling permit link, or types of batteries you service…"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <button
                  id="btn-submit-access-request"
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submittingReq}
                >
                  {submittingReq ? 'Submitting Application…' : 'Submit Verification Request →'}
                </button>
              </form>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
