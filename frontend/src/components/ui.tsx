import { Moon, Sun } from 'lucide-react';
import type { ThemePref } from '../theme';

export function BrandMark({ size = 16 }: { size?: number }) {
  return (
    <span className="brand-mark">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12h4l2.5-6 4 12 2.5-6h7" />
      </svg>
    </span>
  );
}

export function ThemeToggle({ resolved, onChange }: { resolved: 'dark' | 'light'; onChange: (p: ThemePref, origin: { x: number; y: number }) => void }) {
  const next = resolved === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={(e) => onChange(next, { x: e.clientX, y: e.clientY })}
    >
      {resolved === 'dark' ? <Sun key="sun" size={16} /> : <Moon key="moon" size={16} />}
    </button>
  );
}

export function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 120 64" aria-hidden="true">
      <polygon className="c95" points="8,32 112,4 112,60" />
      <polygon className="c80" points="8,32 112,14 112,50" />
      <line className="mid" x1="8" y1="32" x2="112" y2="32" strokeWidth="1.2" />
      <circle cx="8" cy="32" r="3.5" fill="var(--cone-line)" />
    </svg>
  );
}

/** Splits a headline into words that slide up one after another. */
export function SplitWords({ text, offset = 0 }: { text: string; offset?: number }) {
  return (
    <span className="split-words" aria-label={text}>
      {text.split(' ').map((w, i) => (
        <span className="w" key={i} aria-hidden="true">
          <span style={{ '--i': i + offset } as React.CSSProperties}>{w}&nbsp;</span>
        </span>
      ))}
    </span>
  );
}
