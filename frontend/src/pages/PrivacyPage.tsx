import { useEffect } from 'react';

interface PrivacyPageProps {
  onNavigate: (path: string) => void;
}

export function PrivacyPage({ onNavigate }: PrivacyPageProps) {
  useEffect(() => {
    document.title = 'Privacy Policy & Support — Avizaa DPP';
  }, []);

  return (
    <main className="page-shell">
      <section className="hero-dark">
        <p className="hero-eyebrow">Avizaa LTD · Legal &amp; App Support</p>
        <h1 className="hero-title">Privacy Policy &amp; Support</h1>
        <p className="hero-subtitle">
          How Avizaa DPP (Web, iOS, and Android) handles camera, NFC, and account data — plus how to contact our
          support team.
        </p>
      </section>

      <div className="portal-stack" style={{ marginTop: 20 }}>
        <section className="portal-card">
          <h2>1. Who We Are</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Avizaa DPP is operated by <strong>Avizaa LTD</strong> (United Kingdom) to provide EU Regulation 2023/1542
            Digital Battery Passports via web (<code>https://dpp.avizaa.com</code>) and our official iOS and Android
            mobile applications (<code>com.avizaa.dpp</code>).
          </p>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 0 }}>
            <strong>Effective Date:</strong> December 2026
          </p>
        </section>

        <section className="portal-card">
          <h2>2. Permissions &amp; Device Data (iOS &amp; Android)</h2>
          <ul className="pricing-features" style={{ marginTop: 10 }}>
            <li>
              <strong>Camera (QR &amp; DataMatrix Scanning):</strong> Used solely in real time to scan GS1 Digital Link
              barcodes printed on battery labels. No photos or video frames are stored or uploaded.
            </li>
            <li>
              <strong>NFC (NTAG Read &amp; Write):</strong> Used solely when you tap a battery NFC tag to read its GS1
              Digital Link or program factory NTAG stickers.
            </li>
            <li>
              <strong>Local Storage &amp; Offline Cache:</strong> Public passport snapshots may be cached on your device
              for offline viewing. When you sign out, any restricted technician or inspector data is immediately purged
              from device storage.
            </li>
            <li>
              <strong>Zero Ad Tracking:</strong> Avizaa DPP does not sell personal data, does not embed third-party
              advertising SDKs, and does not track users across other apps or websites.
            </li>
          </ul>
        </section>

        <section className="portal-card">
          <h2>3. Account, Audit &amp; Compliance Data</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Public battery passport lookups require no account and collect no personal information. If you sign in as
            an authorized manufacturer, repairer, recycler, or market surveillance inspector, we store your work email,
            organization name, role, and encrypted authentication credentials strictly to enforce EU Article 77(2)
            role-based access control and audit logging.
          </p>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 0 }}>
            If you submit a Free Compliance Audit inquiry via our Pricing page, we use your contact details solely to
            deliver your requested readiness report and onboarding support.
          </p>
        </section>

        <section className="portal-card">
          <h2>4. Data Retention, Account Deletion &amp; Support</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            You may request access to, correction of, or deletion of your account and associated contact data at any
            time. For technical support, bug reports, or privacy and account deletion requests, contact Avizaa LTD:
          </p>
          <ul className="pricing-features" style={{ marginTop: 10 }}>
            <li>
              <strong>Support &amp; Privacy Email:</strong>{' '}
              <a href="mailto:support@avizaa.com">support@avizaa.com</a>
            </li>
            <li>
              <strong>Compliance Inquiries:</strong>{' '}
              <a
                href="/pricing"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/pricing');
                }}
              >
                https://dpp.avizaa.com/pricing
              </a>
            </li>
          </ul>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/')}>
              ← Back to Passports
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
