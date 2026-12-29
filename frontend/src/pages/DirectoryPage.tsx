import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchPublishedDirectory,
  type PublicPassportDirectoryItem,
} from '../api/passportClient';
import { BatterySchematic } from '../components/BatterySchematic';
import { GooglePlayBadge } from '../components/GooglePlayBadge';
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
              <p className="hero-eyebrow">Avizaa DPP · EU Battery Passport Platform</p>
              <h1 className="hero-title">Digital Battery Passports</h1>
              <p className="hero-subtitle">
                Scan a QR code or enter a battery ID to inspect verified safety, lifecycle, and EU compliance records.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                id="btn-open-scanner"
                type="button"
                className="btn btn-ghost-dark"
                onClick={() => setShowScanner(true)}
              >
                Scan QR / NFC
              </button>
              <GooglePlayBadge />
            </div>
          </div>

          <form className="resolver-form" onSubmit={handleLookup}>
            <div>
              <label htmlFor="lookup-gtin">GTIN</label>
              <input
                id="lookup-gtin"
                className="resolver-input"
                value={gtin}
                onChange={(e) => setGtin(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="lookup-batch">Batch / Lot</label>
              <input
                id="lookup-batch"
                className="resolver-input"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="lookup-serial">Serial Number</label>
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
                Find Passport →
              </button>
            </div>
          </form>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      <section aria-labelledby="published-heading">
        <div className="directory-section-header">
          <h2 id="published-heading">Published Passports ({visiblePassports.length})</h2>
          <div className="filter-tabs" role="tablist" aria-label="Filter by battery category">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'LMT', label: 'E-Bike & LMT' },
              { id: 'INDUSTRIAL_GT_2KWH', label: 'Industrial' },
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
          <p style={{ color: 'var(--text-secondary)' }}>Loading passports…</p>
        ) : visiblePassports.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            No passports found in this category.
          </p>
        ) : (
          <div className="directory-grid">
            {visiblePassports.map((p) => (
              <article key={p.gs1Path} className="passport-card">
                <div className="passport-card-head">
                  <div>
                    <span className="badge badge--li">
                      {p.batteryCategory === 'INDUSTRIAL_GT_2KWH'
                        ? 'Industrial'
                        : p.batteryCategory === 'LMT'
                          ? 'E-Bike & LMT'
                          : p.batteryCategory}
                    </span>
                    <h3>{p.modelName}</h3>
                  </div>
                  <BatterySchematic category={p.batteryCategory} tone="light" />
                </div>

                <div className="passport-card-specs">
                  <span>
                    <strong>{p.capacityKwh} kWh</strong>
                  </span>
                  <span>
                    <strong>{p.hasBms ? 'Smart BMS' : 'Standard'}</strong>
                  </span>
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
                    View Passport →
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
        )}
      </section>

      <section className="commercial-cta-banner" aria-label="EU Battery Passport onboarding">
        <div>
          <span className="badge badge--public">EU 2027 Compliance</span>
          <h3>Launch compliant battery passports in 48 hours</h3>
          <p>
            Turn battery datasheets into live QR passports, factory label packs, and BMS health tracking — from
            £199/mo.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            id="btn-directory-free-audit"
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('/pricing')}
          >
            Free Compliance Audit →
          </button>
          <GooglePlayBadge />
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
