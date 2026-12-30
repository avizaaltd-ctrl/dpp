import { useEffect, useState, type FormEvent } from 'react';
import { registerTenantAccount, type AuthSession } from '../api/passportClient';

interface SignupPageProps {
  onSuccess: (session: AuthSession) => void;
  onNavigate: (path: string) => void;
  onOpenLogin: () => void;
}

function slugifyCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function SignupPage({ onSuccess, onNavigate, onOpenLogin }: SignupPageProps) {
  const [tenantName, setTenantName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [eoriNumber, setEoriNumber] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Start Free Pilot Workspace — Avizaa DPP';
  }, []);

  function handleNameChange(value: string) {
    setTenantName(value);
    if (!slugEdited) {
      setTenantSlug(slugifyCompany(value));
    }
  }

  async function handleSubmit(e: FormEvent) {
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

  return (
    <main className="page-shell">
      <section className="hero-dark">
        <p className="hero-eyebrow">Avizaa DPP · Self-Serve Customer Onboarding</p>
        <h1 className="hero-title">Create Your Free Pilot Workspace</h1>
        <p className="hero-subtitle">
          Get your own isolated EU Battery Passport tenant with up to 10 pilot passports, AI PDF datasheet import,
          white-label branding, and permanent ERP/BMS API keys — no credit card required.
        </p>
      </section>

      <section className="portal-card" style={{ marginTop: 22 }}>
        <div className="audit-lead-grid">
          <div>
            <span className="badge badge--public">Free Pilot · 10 Passports</span>
            <h2 style={{ marginTop: 10 }}>What&apos;s Included in Your Workspace</h2>
            <ul className="audit-checklist">
              <li>Strictly isolated multi-tenant workspace under your company&apos;s brand</li>
              <li>White-label public QR pages with your logo, EORI, and brand accent color</li>
              <li>AI PDF datasheet extractor &amp; 18 Feb 2027 compliance gap checker</li>
              <li>Bulk CSV / sequential serial minting + print-ready QR ZIP downloads</li>
              <li>Permanent API keys for ERP, MES, and live BMS telemetry sync</li>
              <li>1-click EU DPP Central Registry export (CSV &amp; JSON-LD)</li>
            </ul>
            <p style={{ marginTop: 18, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              Already have an account?{' '}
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

          <form className="audit-form" onSubmit={handleSubmit}>
            {error && <div className="alert-error">{error}</div>}

            <div className="form-group">
              <label htmlFor="signup-company">Company / Brand Name *</label>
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
    </main>
  );
}
