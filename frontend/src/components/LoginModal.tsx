import { useState, type FormEvent } from 'react';
import { loginAccount, type AuthSession } from '../api/passportClient';

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (session: AuthSession) => void;
  onNavigate?: (path: string) => void;
}

export function LoginModal({ onClose, onSuccess, onNavigate }: LoginModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await loginAccount(email.trim(), password);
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
          <h2 id="login-modal-title">Sign In to Avizaa DPP</h2>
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
          Sign in to your brand workspace to manage battery passports, or unlock restricted technician and inspector compliance data.
        </p>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="auth-email">Work Email</label>
            <input
              id="auth-email"
              type="email"
              className="form-input"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="form-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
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
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            fontSize: '0.84rem',
          }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>New battery brand or importer?</span>
          <a
            href="/signup"
            style={{ fontWeight: 700, color: 'var(--accent)' }}
            onClick={(e) => {
              e.preventDefault();
              onClose();
              if (onNavigate) {
                onNavigate('/signup');
              } else {
                window.location.href = '/signup';
              }
            }}
          >
            Create a Free Pilot workspace →
          </a>
        </div>

        <div className="demo-hint">
          <strong>Read-Only Role Preview (Sample Passports):</strong>
          <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              id="btn-fill-repairer"
              type="button"
              className="starter-chip"
              onClick={() => {
                setEmail('repairer@eurofix.eu');
                setPassword('RepairUser!2027');
              }}
            >
              Demo Technician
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
              Demo Inspector
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
