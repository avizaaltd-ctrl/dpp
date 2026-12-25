import { useState, type FormEvent } from 'react';
import { loginAccount, type AuthSession } from '../api/passportClient';

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (session: AuthSession) => void;
}

export function LoginModal({ onClose, onSuccess }: LoginModalProps) {
  const [email, setEmail] = useState('repairer@eurofix.eu');
  const [password, setPassword] = useState('RepairUser!2027');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await loginAccount(email, password);
      onSuccess(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="login-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="login-modal-title">Authorized Tier Sign-In</h2>
          <button
            id="btn-close-login"
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            aria-label="Close sign in dialog"
          >
            Close
          </button>
        </div>

        <p style={{ marginTop: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          Sign in with accredited <strong>Legitimate Interest</strong> (repairer, recycler, second-life operator) or{' '}
          <strong>Market Surveillance Authority</strong> credentials to unlock restricted EU Battery Passport tiers under Article 77(2).
        </p>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="auth-email">Organization Email</label>
            <input
              id="auth-email"
              type="email"
              className="form-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="form-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            id="btn-submit-login"
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            {submitting ? 'Verifying credentials…' : 'Sign In & Elevate Access'}
          </button>
        </form>

        <div className="demo-hint">
          <strong>Seeded Demo Accounts:</strong>
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              id="btn-fill-admin"
              type="button"
              className="starter-chip"
              onClick={() => {
                setEmail('admin@avizaa.com');
                setPassword('AvizaaAdmin!2027');
              }}
            >
              Manufacturer Admin (Portal)
            </button>
            <button
              id="btn-fill-repairer"
              type="button"
              className="starter-chip"
              onClick={() => {
                setEmail('repairer@eurofix.eu');
                setPassword('RepairUser!2027');
              }}
            >
              Legitimate Interest (Repairer)
            </button>
            <button
              id="btn-fill-authority"
              type="button"
              className="starter-chip"
              onClick={() => {
                setEmail('inspector@msa.europa.eu');
                setPassword('Authority!2027');
              }}
            >
              Authorities (MSA / Notified Body)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
