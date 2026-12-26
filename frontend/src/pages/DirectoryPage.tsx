import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchPublishedDirectory,
  type PublicPassportDirectoryItem,
} from '../api/passportClient';
import { BatterySchematic } from '../components/BatterySchematic';
import { ScannerModal } from '../components/ScannerModal';

interface DirectoryPageProps {
  onNavigate: (path: string) => void;
}

export function DirectoryPage({ onNavigate }: DirectoryPageProps) {
  const [passports, setPassports] = useState<PublicPassportDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [showScanner, setShowScanner] = useState(false);
  const [gtin, setGtin] = useState('04012345678901');
  const [batch, setBatch] = useState('BATCH2027A');
  const [serial, setSerial] = useState('SN000142');

  useEffect(() => {
    document.title = 'Avizaa DPP — EU Digital Battery Passport Resolver';
    fetchPublishedDirectory()
      .then(setPassports)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load passports.'))
      .finally(() => setLoading(false));
  }, []);

  function handleLookup(e: FormEvent) {
    e.preventDefault();
    if (!gtin.trim() || !batch.trim() || !serial.trim()) return;
    onNavigate(
      `/01/${encodeURIComponent(gtin.trim())}/10/${encodeURIComponent(batch.trim())}/21/${encodeURIComponent(serial.trim())}`,
    );
  }

  const visiblePassports =
    categoryFilter === 'ALL'
      ? passports
      : passports.filter((p) => p.batteryCategory === categoryFilter);

  return (
    <main className="page-shell">
      <section className="hero-dark">
        <div className="hero-layout">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <p className="hero-eyebrow">Avizaa LTD · Regulation (EU) 2023/1542 · Guidance v5</p>
              <h1 className="hero-title">EU Digital Battery Passport Resolver</h1>
              <p className="hero-subtitle">
                Inspect verified lifecycle, safety, and compliance records for EV, LMT, and Industrial (&gt; 2 kWh)
                batteries via standard GS1 Digital Link identifiers.
              </p>
            </div>
            <button
              id="btn-open-scanner"
              type="button"
              className="btn btn-ghost-dark"
              onClick={() => setShowScanner(true)}
            >
              Scan QR / NFC Tag
            </button>
          </div>

          <form className="resolver-form" onSubmit={handleLookup}>
            <div>
              <label htmlFor="lookup-gtin">GTIN (AI 01)</label>
              <input
                id="lookup-gtin"
                className="resolver-input"
                value={gtin}
                onChange={(e) => setGtin(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="lookup-batch">Batch / Lot (AI 10)</label>
              <input
                id="lookup-batch"
                className="resolver-input"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="lookup-serial">Serial Number (AI 21)</label>
              <input
                id="lookup-serial"
                className="resolver-input"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                required
              />
            </div>
            <div>
              <button id="btn-resolve-gs1" type="submit" className="btn btn-hero" style={{ width: '100%' }}>
                Resolve Passport →
              </button>
            </div>
          </form>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      <section aria-labelledby="published-heading">
        <div className="directory-section-header">
          <h2 id="published-heading">Published Battery Passports ({visiblePassports.length})</h2>
          <div className="filter-tabs" role="tablist" aria-label="Filter by battery category">
            {[
              { id: 'ALL', label: 'All Categories' },
              { id: 'LMT', label: 'LMT' },
              { id: 'INDUSTRIAL_GT_2KWH', label: 'Industrial > 2 kWh' },
              { id: 'EV', label: 'EV' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={categoryFilter === tab.id}
                className={`filter-tab ${categoryFilter === tab.id ? 'filter-tab--active' : ''}`}
                onClick={() => setCategoryFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-secondary)' }}>Loading published passports…</p>
        ) : visiblePassports.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            No published passports match this filter.
          </p>
        ) : (
          <div className="directory-grid">
            {visiblePassports.map((p) => (
              <article key={p.gs1Path} className="passport-card">
                <div className="passport-card-head">
                  <div>
                    <span className="badge badge--li">{p.batteryCategory.replace(/_/g, ' ')}</span>
                    <h3>{p.modelName}</h3>
                  </div>
                  <BatterySchematic category={p.batteryCategory} tone="light" />
                </div>

                <div className="passport-card-specs">
                  <span>
                    <strong>{p.capacityKwh} kWh</strong> capacity
                  </span>
                  <span>
                    <strong>{p.hasBms ? 'BMS Active' : 'No BMS'}</strong>
                  </span>
                  <span style={{ textTransform: 'capitalize' }}>Status: {p.batteryStatus}</span>
                </div>

                <div className="passport-card-path">{p.gs1Path}</div>

                <div style={{ display: 'flex', gap: 10, marginTop: 'auto', paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => onNavigate(p.gs1Path)}
                  >
                    Inspect Passport →
                  </button>
                  <a
                    href={`${p.gs1Path}/qr?format=svg`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                  >
                    QR SVG
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="commercial-cta-banner" aria-label="EU Battery Passport commercial onboarding">
        <div>
          <span className="badge badge--public">18 Feb 2027 EU Mandate</span>
          <h3>Selling EV, LMT, or Industrial (&gt; 2 kWh) batteries into the EU?</h3>
          <p>
            Launch compliant GS1 Digital Link passports, bulk QR label ZIPs, and live BMS tracking in 48 hours —
            starting at £199/month.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            id="btn-directory-free-audit"
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('/pricing')}
          >
            Get Free Feb 2027 Gap Audit →
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate('/portal')}
          >
            Manufacturer Portal
          </button>
        </div>
      </section>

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
