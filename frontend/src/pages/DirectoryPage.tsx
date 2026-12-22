import { useEffect, useState, type FormEvent } from 'react';
import {
  fetchPublishedDirectory,
  type PublicPassportDirectoryItem,
} from '../api/passportClient';

interface DirectoryPageProps {
  onNavigate: (path: string) => void;
}

export function DirectoryPage({ onNavigate }: DirectoryPageProps) {
  const [passports, setPassports] = useState<PublicPassportDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
    onNavigate(`/01/${encodeURIComponent(gtin.trim())}/10/${encodeURIComponent(batch.trim())}/21/${encodeURIComponent(serial.trim())}`);
  }

  return (
    <main className="page-shell">
      <section className="passport-hero">
        <p className="passport-eyebrow">Avizaa LTD · Regulation (EU) 2023/1542</p>
        <div className="directory-header">
          <h1>EU Digital Battery Passport Resolver</h1>
          <p>
            Resolve any in-scope EV, LMT, or Industrial (&gt; 2 kWh) battery passport via its canonical GS1 Digital Link
            (<code style={{ fontFamily: 'var(--font-mono)' }}>/01/&#123;gtin&#125;/10/&#123;batch&#125;/21/&#123;serial&#125;</code>).
          </p>
        </div>

        <form onSubmit={handleLookup} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="lookup-gtin">GTIN (01)</label>
            <input
              id="lookup-gtin"
              className="form-input"
              value={gtin}
              onChange={(e) => setGtin(e.target.value)}
              required
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="lookup-batch">Batch / Lot (10)</label>
            <input
              id="lookup-batch"
              className="form-input"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              required
            />
          </div>
          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="lookup-serial">Serial Number (21)</label>
            <input
              id="lookup-serial"
              className="form-input"
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button id="btn-resolve-gs1" type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              Resolve Passport
            </button>
          </div>
        </form>
      </section>

      {error && <div className="alert-error">{error}</div>}

      <section aria-labelledby="published-heading">
        <h2 id="published-heading" style={{ fontSize: '1.05rem', margin: '0 0 8px' }}>
          Published Battery Passports
        </h2>
        {loading ? (
          <p style={{ color: 'var(--text-secondary)' }}>Loading published passports…</p>
        ) : passports.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            No published passports found yet. Run <code>npm run seed</code> in <code>backend/</code> to seed demo batteries.
          </p>
        ) : (
          <div className="directory-grid">
            {passports.map((p) => (
              <article key={p.gs1Path} className="passport-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="badge badge--public">{p.batteryCategory.replace(/_/g, ' ')}</span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    {p.capacityKwh} kWh {p.hasBms ? '· BMS' : ''}
                  </span>
                </div>
                <h2>{p.modelName}</h2>
                <div className="passport-card-path">{p.gs1Path}</div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onNavigate(p.gs1Path)}
                  >
                    Open Public Passport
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
    </main>
  );
}
