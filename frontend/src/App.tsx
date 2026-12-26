import { useEffect, useRef, useState } from 'react';
import type { AuthSession } from './api/passportClient';
import { LoginModal } from './components/LoginModal';
import { DirectoryPage } from './pages/DirectoryPage';
import { ManufacturerPortalPage } from './pages/ManufacturerPortalPage';
import { PassportPage } from './pages/PassportPage';
import { PricingPage } from './pages/PricingPage';

const GS1_PATH_REGEX = /^\/01\/([^/]+)\/10\/([^/]+)\/21\/([^/]+)\/?$/;
const PORTAL_PATH_REGEX = /^\/portal\/?$/;
const PRICING_PATH_REGEX = /^\/pricing\/?$/;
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

  const gs1Match = pathname.match(GS1_PATH_REGEX);
  const isPortal = PORTAL_PATH_REGEX.test(pathname);
  const isPricing = PRICING_PATH_REGEX.test(pathname);
  const activeTier = session?.user.accessTier ?? 'PUBLIC';
  const tierChipClass =
    activeTier === 'AUTHORITIES'
      ? 'tier-chip tier-chip--authorities'
      : activeTier === 'LEGITIMATE_INTEREST'
        ? 'tier-chip tier-chip--legitimate'
        : 'tier-chip tier-chip--public';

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
              <span className="brand-mark" aria-hidden="true">
                AZ
              </span>
              <span className="brand-text-group">
                <span className="brand-name">Avizaa DPP</span>
                <span className="brand-tagline">Avizaa LTD · EU Battery Passport</span>
              </span>
            </a>

            <nav className="topbar-nav" aria-label="Primary">
              <a
                href="/"
                className={`nav-link ${!isPortal && !isPricing && !gs1Match ? 'nav-link--active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
              >
                Public Resolver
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
                Manufacturer Portal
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
                Pricing &amp; Free Audit
              </a>
            </nav>
          </div>

          <div className="topbar-actions">
            <span className={tierChipClass} title="Active EU Article 77(2) Access Tier">
              Tier: {activeTier.replace('_', ' ')}
            </span>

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
              <button
                id="btn-sign-in"
                type="button"
                className="btn btn-ghost-dark"
                onClick={() => setShowLogin(true)}
              >
                Authorized Sign-In
              </button>
            )}
          </div>
        </div>
      </header>

      <div ref={scrollContainerRef} className="app-main-scroll">
        {isPortal ? (
          <ManufacturerPortalPage
            session={session}
            onOpenLogin={() => setShowLogin(true)}
            onNavigate={navigate}
          />
        ) : isPricing ? (
          <PricingPage onNavigate={navigate} />
        ) : gs1Match ? (
          <PassportPage
            gtin={decodeURIComponent(gs1Match[1])}
            batch={decodeURIComponent(gs1Match[2])}
            serial={decodeURIComponent(gs1Match[3])}
            session={session}
            onOpenLogin={() => setShowLogin(true)}
          />
        ) : (
          <DirectoryPage onNavigate={navigate} />
        )}
      </div>

      <footer className="app-footer" aria-label="Avizaa DPP Brand and Regulatory Footer">
        <div className="app-footer-inner">
          <div className="footer-brand">
            <span className="footer-brand-dot" aria-hidden="true" />
            <strong>Avizaa LTD</strong>
            <span className="footer-sep">·</span>
            <span>Avizaa DPP</span>
            <span className="footer-hide-sm footer-sep">·</span>
            <span className="footer-hide-sm">Regulation (EU) 2023/1542 (Guidance v5)</span>
          </div>

          <div className="footer-meta">
            <span className="footer-hide-md">GS1 Digital Link · 71+1 Data Points · Art. 77(2) RBAC</span>
            <span className="footer-deadline-pill">Deadline: 18 Feb 2027</span>
          </div>
        </div>
      </footer>

      {showLogin && (
        <LoginModal onClose={() => setShowLogin(false)} onSuccess={handleLoginSuccess} />
      )}
    </div>
  );
}
