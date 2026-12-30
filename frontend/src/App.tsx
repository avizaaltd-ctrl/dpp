import { useEffect, useRef, useState } from 'react';
import type { AuthSession } from './api/passportClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GooglePlayBadge } from './components/GooglePlayBadge';
import { LoginModal } from './components/LoginModal';
import { DirectoryPage } from './pages/DirectoryPage';
import { LandingPage } from './pages/LandingPage';
import { ManufacturerPortalPage } from './pages/ManufacturerPortalPage';
import { PassportPage } from './pages/PassportPage';
import { PricingPage } from './pages/PricingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { SignupPage } from './pages/SignupPage';

const HOME_PATH_REGEX = /^\/$/;
const LOOKUP_PATH_REGEX = /^\/lookup\/?$/;
const SIGNUP_PATH_REGEX = /^\/signup\/?$/;
const GS1_PATH_REGEX = /^\/01\/([^/]+)\/10\/([^/]+)\/21\/([^/]+)\/?$/;
const PORTAL_PATH_REGEX = /^\/portal\/?$/;
const PRICING_PATH_REGEX = /^\/pricing\/?$/;
const PRIVACY_PATH_REGEX = /^\/privacy\/?$/;
const SESSION_STORAGE_KEY = 'avizaa_dpp_session';

function loadStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [session, setSession] = useState<AuthSession | null>(loadStoredSession);
  const [showLogin, setShowLogin] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(nextPath: string) {
    window.history.pushState({}, '', nextPath);
    setPathname(nextPath);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLoginSuccess(nextSession: AuthSession) {
    setSession(nextSession);
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
  }

  function handleSignOut() {
    setSession(null);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }

  const isHome = HOME_PATH_REGEX.test(pathname);
  const isLookup = LOOKUP_PATH_REGEX.test(pathname);
  const isSignup = SIGNUP_PATH_REGEX.test(pathname);
  const gs1Match = pathname.match(GS1_PATH_REGEX);
  const isPortal = PORTAL_PATH_REGEX.test(pathname);
  const isPricing = PRICING_PATH_REGEX.test(pathname);
  const isPrivacy = PRIVACY_PATH_REGEX.test(pathname);

  const activeTier = session?.user.accessTier ?? 'PUBLIC';
  const tierChipClass =
    activeTier === 'AUTHORITIES'
      ? 'tier-chip tier-chip--authorities'
      : activeTier === 'LEGITIMATE_INTEREST'
        ? 'tier-chip tier-chip--legitimate'
        : 'tier-chip tier-chip--public';
  const tierDisplayLabel = session?.user.isPlatformAdmin
    ? 'Platform Admin'
    : activeTier === 'AUTHORITIES'
      ? 'Inspector'
      : activeTier === 'LEGITIMATE_INTEREST'
        ? 'Technician'
        : 'Public';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-left">
            <a
              href="/"
              className="brand-link"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
            >
              <img
                src="/favicon.png"
                alt=""
                aria-hidden="true"
                className="brand-mark"
                style={{ padding: 0, objectFit: 'cover' }}
              />
              <span className="brand-text-group">
                <span className="brand-name">Avizaa DPP</span>
                <span className="brand-tagline">EU Battery Passport SaaS</span>
              </span>
            </a>

            <nav className="topbar-nav" aria-label="Primary">
              <a
                id="nav-platform"
                href="/"
                className={`nav-link ${isHome ? 'nav-link--active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
              >
                Platform
              </a>
              <a
                id="nav-lookup"
                href="/lookup"
                className={`nav-link ${isLookup || gs1Match ? 'nav-link--active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/lookup');
                }}
              >
                Lookup
              </a>
              <a
                id="nav-manufacturer-portal"
                href="/portal"
                className={`nav-link ${isPortal ? 'nav-link--active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/portal');
                }}
              >
                Portal
              </a>
              <a
                id="nav-pricing"
                href="/pricing"
                className={`nav-link ${isPricing ? 'nav-link--active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/pricing');
                }}
              >
                Pricing
              </a>
            </nav>
          </div>

          <div className="topbar-actions">
            {session && (
              <span className={tierChipClass} title={`Access Level: ${activeTier.replace('_', ' ')}`}>
                {tierDisplayLabel}
              </span>
            )}

            {session ? (
              <button
                id="btn-sign-out"
                type="button"
                className="btn btn-ghost-dark"
                onClick={handleSignOut}
              >
                Sign Out ({session.user.organizationName.split(' ')[0]})
              </button>
            ) : (
              <>
                <button
                  id="btn-sign-in"
                  type="button"
                  className="btn btn-ghost-dark"
                  onClick={() => setShowLogin(true)}
                >
                  Sign In
                </button>
                <a
                  id="btn-start-free"
                  href="/signup"
                  className="btn btn-hero"
                  style={{ padding: '7px 14px', fontSize: '0.82rem' }}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('/signup');
                  }}
                >
                  Start Free
                </a>
              </>
            )}
          </div>
        </div>
      </header>

      <div ref={scrollContainerRef} className="app-main-scroll">
        <ErrorBoundary>
          {isHome ? (
            <LandingPage onNavigate={navigate} />
          ) : isLookup ? (
            <DirectoryPage onNavigate={navigate} />
          ) : isSignup ? (
            <SignupPage
              onSuccess={handleLoginSuccess}
              onNavigate={navigate}
              onOpenLogin={() => setShowLogin(true)}
            />
          ) : isPortal ? (
            <ManufacturerPortalPage
              session={session}
              onOpenLogin={() => setShowLogin(true)}
              onNavigate={navigate}
            />
          ) : isPricing ? (
            <PricingPage onNavigate={navigate} />
          ) : isPrivacy ? (
            <PrivacyPage onNavigate={navigate} />
          ) : gs1Match ? (
            <PassportPage
              gtin={decodeURIComponent(gs1Match[1])}
              batch={decodeURIComponent(gs1Match[2])}
              serial={decodeURIComponent(gs1Match[3])}
              session={session}
              onOpenLogin={() => setShowLogin(true)}
            />
          ) : (
            <main className="page-shell">
              <section className="hero-dark">
                <p className="hero-eyebrow">404 · Page Not Found</p>
                <h1 className="hero-title">We couldn’t find that page</h1>
                <p className="hero-subtitle" style={{ marginBottom: 18 }}>
                  Check the GS1 Digital Link or return to the Avizaa DPP platform overview.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-hero" onClick={() => navigate('/')}>
                    Platform Home
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost-dark"
                    onClick={() => navigate('/lookup')}
                  >
                    Lookup Passport
                  </button>
                </div>
              </section>
            </main>
          )}
        </ErrorBoundary>
      </div>

      <footer className="app-footer" aria-label="Avizaa DPP Footer">
        <div className="app-footer-inner">
          <div className="footer-brand">
            <span className="footer-brand-dot" aria-hidden="true" />
            <strong>Avizaa LTD</strong>
            <span className="footer-sep">·</span>
            <span>EU Battery Passport Platform</span>
            <span className="footer-sep">·</span>
            <a
              href="/privacy"
              style={{ color: 'var(--text-on-dark-muted)' }}
              onClick={(e) => {
                e.preventDefault();
                navigate('/privacy');
              }}
            >
              Privacy &amp; Support
            </a>
          </div>

          <div className="footer-meta">
            <span className="footer-hide-md">EU 2023/1542 Ready · GS1 Digital Link</span>
            <GooglePlayBadge variant="compact" />
            <span className="footer-deadline-pill">EU Mandate: 18 Feb 2027</span>
          </div>
        </div>
      </footer>

      {showLogin && (
        <LoginModal
          onClose={() => setShowLogin(false)}
          onSuccess={handleLoginSuccess}
          onNavigate={navigate}
        />
      )}
    </div>
  );
}
