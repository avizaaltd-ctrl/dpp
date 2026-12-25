interface BatterySchematicProps {
  category: string;
  tone?: 'dark' | 'light';
}

/**
 * Minimal architectural SVG hardware schematic tailored to EU Battery Regulation scope categories.
 */
export function BatterySchematic({ category, tone = 'dark' }: BatterySchematicProps) {
  const stroke = tone === 'dark' ? '#9be7cf' : '#0f6b56';
  const subtle = tone === 'dark' ? 'rgba(255,255,255,0.28)' : 'rgba(15,107,86,0.22)';

  if (category === 'INDUSTRIAL_GT_2KWH') {
    // Stationary BESS multi-rack cabinet schematic
    return (
      <svg width="72" height="48" viewBox="0 0 72 48" fill="none" aria-hidden="true">
        <rect x="6" y="4" width="60" height="40" rx="5" stroke={stroke} strokeWidth="1.6" />
        <rect x="12" y="10" width="48" height="8" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.2" />
        <rect x="12" y="21" width="48" height="8" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.2" />
        <rect x="12" y="32" width="32" height="6" rx="2" stroke={stroke} strokeWidth="1.2" />
        <circle cx="52" cy="35" r="2.2" fill={stroke} />
        <circle cx="58" cy="35" r="2.2" fill={subtle} />
      </svg>
    );
  }

  if (category === 'EV') {
    // EV skateboard traction battery pack schematic
    return (
      <svg width="72" height="48" viewBox="0 0 72 48" fill="none" aria-hidden="true">
        <rect x="6" y="10" width="60" height="28" rx="6" stroke={stroke} strokeWidth="1.6" />
        <rect x="12" y="15" width="10" height="18" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.1" />
        <rect x="25" y="15" width="10" height="18" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.1" />
        <rect x="38" y="15" width="10" height="18" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.1" />
        <rect x="51" y="15" width="9" height="18" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.1" />
        <path d="M28 6H44" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  // LMT e-bike / light mobility modular pack schematic
  return (
    <svg width="72" height="48" viewBox="0 0 72 48" fill="none" aria-hidden="true">
      <rect x="8" y="12" width="52" height="24" rx="5" stroke={stroke} strokeWidth="1.6" />
      <rect x="60" y="18" width="5" height="12" rx="1.5" fill={stroke} />
      <rect x="14" y="17" width="10" height="14" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.2" />
      <rect x="28" y="17" width="10" height="14" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.2" />
      <rect x="42" y="17" width="12" height="14" rx="2" fill={subtle} stroke={stroke} strokeWidth="1.2" />
      <path d="M35 19L31 25H35L33 30L39 23H35L35 19Z" fill={stroke} />
    </svg>
  );
}
