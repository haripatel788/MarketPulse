interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric volatility cone mark:
 * Solid origin dot, dashed baseline (no directional forecast),
 * and symmetric 80% / 95% horizon cone rays.
 */
export function BrandMark({ size = 20, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <polygon points="4,12 20,5 20,19" fill="currentColor" fillOpacity="0.14" />
      <line x1="4" y1="12" x2="20" y2="5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
      <line x1="4" y1="12" x2="20" y2="19" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
      <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2.2" strokeOpacity="0.45" />
      <circle cx="4" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}
