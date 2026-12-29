export const GOOGLE_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.avizaa.dpp';

interface GooglePlayBadgeProps {
  variant?: 'standard' | 'compact';
  className?: string;
}

export function GooglePlayBadge({
  variant = 'standard',
  className = '',
}: GooglePlayBadgeProps) {
  return (
    <a
      href={GOOGLE_PLAY_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`gplay-badge ${variant === 'compact' ? 'gplay-badge--compact' : ''} ${className}`.trim()}
      aria-label="Get Avizaa DPP on Google Play"
    >
      <svg
        className="gplay-badge-icon"
        viewBox="0 0 24 24"
        width={variant === 'compact' ? 16 : 22}
        height={variant === 'compact' ? 16 : 22}
        aria-hidden="true"
      >
        <path
          fill="#4285F4"
          d="M3.609 1.814L13.792 12 3.61 22.186a1.97 1.97 0 0 1-.61-1.43V3.244c0-.558.231-1.061.609-1.43Z"
        />
        <path
          fill="#34A853"
          d="M17.274 8.518L13.792 12 3.61 1.814A1.99 1.99 0 0 1 5.95 1.5l11.324 7.018Z"
        />
        <path
          fill="#FBBC04"
          d="M20.43 10.474c.76.471.76 1.581 0 2.052l-3.156 1.956L13.792 12l3.482-3.482 3.156 1.956Z"
        />
        <path
          fill="#EA4335"
          d="M17.274 15.482L5.95 22.5a1.99 1.99 0 0 1-2.34-.314L13.792 12l3.482 3.482Z"
        />
      </svg>

      {variant === 'compact' ? (
        <span className="gplay-badge-compact-label">Google Play</span>
      ) : (
        <span className="gplay-badge-text">
          <span className="gplay-badge-eyebrow">GET IT ON</span>
          <span className="gplay-badge-title">Google Play</span>
        </span>
      )}
    </a>
  );
}
