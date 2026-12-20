import { useMemo, useState } from 'react';
import { ArrowRight, Github, Menu, Sliders, X } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface LandingViewProps {
  onOpenApp: () => void;
  onOpenAuth: () => void;
  isAuthenticated: boolean;
}

type RegimeKey = 'calm' | 'normal' | 'shock';

const REGIMES: Record<RegimeKey, { label: string; dailyVol: number }> = {
  calm: { label: 'Calm', dailyVol: 0.011 },
  normal: { label: 'Normal', dailyVol: 0.017 },
  shock: { label: 'Shock', dailyVol: 0.031 },
};

const METHODS = [
  {
    num: '01',
    title: 'No directional guesses',
    body: 'Most retail tools sell price-direction forecasts that underperform a random walk. Across 490 S&P 500 stocks, both a 27-feature random forest and LLM headline sentiment failed to beat "tomorrow equals today".',
    stat: 'Center line: last close (naive benchmark)',
  },
  {
    num: '02',
    title: 'Garman-Klass daily variance',
    body: 'Each session’s variance combines the overnight gap with the Garman-Klass intraday range estimator. Zero-range and zero-volume placeholder quotes are removed so stale prints never distort the baseline.',
    stat: 'Input: up to 10 years of daily OHLC data',
  },
  {
    num: '03',
    title: 'Per-stock HAR(1, 5, 22) model',
    body: 'OLS regresses forward log-variance on the prior day, week, and month of realized volatility with lognormal bias correction. Frozen empirical quantiles scale each horizon into calibrated 80% and 95% bounds.',
    stat: '86% beat EWMA on QLIKE (p < 0.005)',
  },
  {
    num: '04',
    title: 'Out-of-sample verified',
    body: 'Model tuning happened on 20 development stocks only. The final test ran once on 474 untouched S&P 500 stocks from Oct 2025 to Oct 2026 under pre-registered rules, with nothing refit afterward.',
    stat: 'Coverage: 81.6% (80% band) · 95.8% (95% band)',
  },
];

export function LandingView({ onOpenApp, onOpenAuth, isAuthenticated }: LandingViewProps) {
  const [regime, setRegime] = useState<RegimeKey>('normal');
  const [simDays, setSimDays] = useState(14);
  const [menuOpen, setMenuOpen] = useState(false);

  const simCone = useMemo(() => {
    const base = 100;
    const sigma = REGIMES[regime].dailyVol;
    const pts = Array.from({ length: simDays + 1 }, (_, d) => {
      const s = sigma * Math.sqrt(d);
      return {
        d,
        hi95: base * Math.exp(1.96 * s),
        hi80: base * Math.exp(1.28 * s),
        lo80: base * Math.exp(-1.28 * s),
        lo95: base * Math.exp(-1.96 * s),
      };
    });
    const maxV = Math.max(...pts.map((p) => p.hi95), 112);
    const minV = Math.min(...pts.map((p) => p.lo95), 88);
    const px = (d: number) => 16 + (d / Math.max(1, simDays)) * 276;
    const py = (v: number) => 16 + (1 - (v - minV) / (maxV - minV)) * 140;
    const poly95 = [
      ...pts.map((p) => `${px(p.d)},${py(p.hi95)}`),
      ...[...pts].reverse().map((p) => `${px(p.d)},${py(p.lo95)}`),
    ].join(' ');
    const poly80 = [
      ...pts.map((p) => `${px(p.d)},${py(p.hi80)}`),
      ...[...pts].reverse().map((p) => `${px(p.d)},${py(p.lo80)}`),
    ].join(' ');
    const last = pts[pts.length - 1];
    const centerY = py(base);
    const raw80Y = py(last.hi80);
    const raw95Y = py(last.hi95);
    const end95Y = Math.max(14, raw95Y + 3);
    const end80Y = Math.max(end95Y + 14, raw80Y + 3);
    const centerLabelY = Math.max(end80Y + 14, centerY + 3);

    return {
      poly95,
      poly80,
      hi80Line: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.d)},${py(p.hi80)}`).join(' '),
      lo80Line: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${px(p.d)},${py(p.lo80)}`).join(' '),
      centerY,
      end95Y,
      end80Y,
      centerLabelY,
      endMovePct: (sigma * Math.sqrt(simDays) * 100).toFixed(1),
      end80: `80% ±${(((last.hi80 - base) / base) * 100).toFixed(1)}%`,
      end95: `95% ±${(((last.hi95 - base) / base) * 100).toFixed(1)}%`,
    };
  }, [regime, simDays]);

  return (
    <div className="view">
      <header className="lp-header">
        <div className="lp-header-inner">
          <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <span className="brand-mark"><BrandMark size={18} /></span>
            <span className="brand-name">MarketPulse</span>
          </button>

          <nav className="lp-links" aria-label="Primary navigation">
            <a href="#engine">Methodology</a>
            <a href="#builder">About</a>
          </nav>

          <div className="lp-actions">
            <button type="button" className="btn btn-quiet btn-sm" onClick={onOpenAuth}>
              {isAuthenticated ? 'Account' : 'Sign in'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenApp}>
              Open Terminal
            </button>
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav className="mobile-drawer" aria-label="Mobile navigation">
            <a href="#engine" onClick={() => setMenuOpen(false)}>Methodology</a>
            <a href="#builder" onClick={() => setMenuOpen(false)}>About</a>
            <a
              href="https://github.com/haripatel788/MarketPulse"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenuOpen(false)}
            >
              GitHub
            </a>
          </nav>
        )}
      </header>

      <main>
        <section className="lp-hero-section">
          <div className="lp-hero">
            <div>
              <div className="lp-eyebrow">HAR(1, 5, 22) Volatility Model</div>
              <h1 className="lp-h1">Measure how far a stock can move.</h1>
              <p className="lp-sub">
                Calibrated 80% and 95% price ranges for the next 1 to 30 NYSE trading days, fit per stock on 10 years of daily OHLC data. No directional predictions.
              </p>
              <div className="lp-cta">
                <button type="button" className="btn btn-primary" onClick={onOpenApp}>
                  Open Terminal
                  <ArrowRight size={15} />
                </button>
                <button type="button" className="btn btn-secondary" onClick={onOpenAuth}>
                  {isAuthenticated ? 'Manage Account' : 'Sign in'}
                </button>
              </div>
              <div className="lp-metrics">
                <div className="lp-metric">
                  <strong>81.6%</strong>
                  <span>Realized 80% band hit rate</span>
                </div>
                <div className="lp-metric">
                  <strong>474 stocks</strong>
                  <span>Untouched S&amp;P 500 final test</span>
                </div>
                <div className="lp-metric">
                  <strong>1–30 days</strong>
                  <span>Trading-day forecast horizons</span>
                </div>
              </div>
            </div>

            <div className="sim-panel">
              <div className="sim-top">
                <span className="sim-title">Volatility cone · {simDays}d</span>
                <div className="regime-pills" role="group" aria-label="Volatility regime">
                  {(Object.keys(REGIMES) as RegimeKey[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`regime-pill${regime === k ? ' active' : ''}`}
                      aria-pressed={regime === k}
                      onClick={() => setRegime(k)}
                    >
                      {REGIMES[k].label}
                    </button>
                  ))}
                </div>
              </div>

              <svg
                className="sim-svg"
                viewBox="0 0 388 172"
                role="img"
                aria-label={`Illustrative ${REGIMES[regime].label} volatility cone for a ${simDays}-day horizon`}
              >
                <title>Illustrative {REGIMES[regime].label} volatility cone</title>
                <line x1="16" y1="36" x2="292" y2="36" stroke="#e6e5e0" strokeWidth="1" />
                <line x1="16" y1="86" x2="292" y2="86" stroke="#e6e5e0" strokeWidth="1" />
                <line x1="16" y1="136" x2="292" y2="136" stroke="#e6e5e0" strokeWidth="1" />
                <polygon points={simCone.poly95} fill="rgba(27,73,101,0.07)" />
                <polygon points={simCone.poly80} fill="rgba(27,73,101,0.16)" />
                <path d={simCone.hi80Line} fill="none" stroke="rgba(27,73,101,0.6)" strokeWidth="1.2" />
                <path d={simCone.lo80Line} fill="none" stroke="rgba(27,73,101,0.6)" strokeWidth="1.2" />
                <line x1="16" y1={simCone.centerY} x2="292" y2={simCone.centerY} stroke="#111110" strokeOpacity="0.45" strokeDasharray="4 4" />
                <circle cx="16" cy={simCone.centerY} r="3.5" fill="#111110" />
                <text x="300" y={simCone.end95Y} fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#6e6d68">
                  {simCone.end95}
                </text>
                <text x="300" y={simCone.end80Y} fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#1b4965">
                  {simCone.end80}
                </text>
                <text x="300" y={simCone.centerLabelY} fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#111110">
                  1σ ±{simCone.endMovePct}%
                </text>
              </svg>

              <div className="sim-controls">
                <label htmlFor="lpSimRange">
                  <Sliders size={13} aria-hidden="true" />
                  Horizon
                </label>
                <input
                  id="lpSimRange"
                  type="range"
                  min={1}
                  max={30}
                  value={simDays}
                  onChange={(e) => setSimDays(parseInt(e.target.value, 10))}
                />
                <span className="sim-val">{simDays}d</span>
              </div>
              <p className="sim-caption">Illustrative simulation using constant daily volatility ({(REGIMES[regime].dailyVol * 100).toFixed(1)}%/day).</p>
            </div>
          </div>
        </section>

        <section className="lp-section lp-section-subtle lp-anchor" id="engine">
          <div className="lp-container">
            <div className="section-head">
              <div className="section-label">Methodology</div>
              <h2 className="section-title">Built around what holds out of sample.</h2>
              <p className="section-desc">
                Every design choice in the forecast engine comes from a pre-registered benchmark rather than intuition.
              </p>
            </div>

            <div className="method-grid">
              {METHODS.map((m) => (
                <article key={m.num} className="method-card">
                  <div className="method-num">{m.num}</div>
                  <h3>{m.title}</h3>
                  <p>{m.body}</p>
                  <div className="method-stat">{m.stat}</div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section lp-anchor" id="builder">
          <div className="lp-container">
            <div className="founder-panel">
              <div>
                <div className="founder-head">
                  <div className="founder-badge" aria-hidden="true">HP</div>
                  <div>
                    <div className="founder-name">Hari Patel</div>
                    <div className="founder-role">Creator · MarketPulse</div>
                  </div>
                </div>
                <p className="founder-tagline">
                  Focused on transparent, statistically grounded tools for understanding market risk.
                </p>
                <div className="founder-actions">
                  <a
                    className="btn btn-secondary btn-sm"
                    href="https://github.com/haripatel788/MarketPulse"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Github size={14} aria-hidden="true" />
                    GitHub Repository
                  </a>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onOpenApp}>
                    Open Terminal
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="founder-copy">
                <p>
                  MarketPulse started as an experiment to test whether machine learning or LLM news sentiment could beat a simple random walk on next-day stock direction. After benchmarks across 490 S&amp;P 500 stocks showed direction was indistinguishable from noise, the engine shifted to what is genuinely forecastable: volatility regimes.
                </p>
                <p>
                  Every forecast cone in the terminal is fit per stock on historical variance and scaled by frozen out-of-sample quantiles. Sign in to save watchlists, review past runs, and query the forecast engine through the assistant.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <span>© 2026 MarketPulse · Built by Hari Patel</span>
          <div className="lp-footer-links">
            <a href="#engine">Methodology</a>
            <a href="#builder">About</a>
            <button type="button" onClick={onOpenApp}>Terminal</button>
            <a href="https://github.com/haripatel788/MarketPulse" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
