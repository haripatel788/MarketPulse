import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, BarChart3, Bookmark, Github, MessageSquare, ShieldCheck } from 'lucide-react';
import type { AuthMode } from '../types';

interface LandingViewProps {
  onOpenApp: () => void;
  onOpenAuth: (mode: AuthMode) => void;
  isAuthenticated: boolean;
}

type RegimeKey = 'calm' | 'normal' | 'shock';

const REGIMES: Record<RegimeKey, { label: string; dailyVol: number }> = {
  calm: { label: 'Calm', dailyVol: 0.011 },
  normal: { label: 'Normal', dailyVol: 0.017 },
  shock: { label: 'Volatile', dailyVol: 0.031 },
};

const FEATURES = [
  {
    icon: BarChart3,
    title: 'Calibrated price ranges',
    body: 'See where a stock is likely to trade over the next 1–30 trading days, with 80% and 95% ranges that held up on 474 S&P 500 stocks it was never trained on.',
  },
  {
    icon: ShieldCheck,
    title: 'No directional hype',
    body: 'We tested ML models and LLM news sentiment on price direction. Neither beat “tomorrow = today”. So MarketPulse only forecasts what is actually forecastable: volatility.',
  },
  {
    icon: Bookmark,
    title: 'Watchlists & history',
    body: 'Save the tickers you care about and keep an audit log of every forecast you run, synced to your account.',
  },
  {
    icon: MessageSquare,
    title: 'Grounded AI assistant',
    body: 'Ask questions in plain English. The assistant calls the same forecast engine, so answers come from real numbers rather than guesses.',
  },
];

const STEPS = [
  { title: 'Pick a ticker', body: 'Any US stock or ETF, from AAPL to SPY.' },
  { title: 'Choose a horizon', body: 'From 1 to 30 trading days, depending on your plan.' },
  { title: 'Read the cone', body: 'Daily 80% and 95% ranges, charted and tabulated.' },
];

export function LandingView({ onOpenApp, onOpenAuth, isAuthenticated }: LandingViewProps) {
  const [scrolled, setScrolled] = useState(false);
  const [regime, setRegime] = useState<RegimeKey>('normal');
  const [simDays, setSimDays] = useState(14);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
      { threshold: 0.12 },
    );
    document.querySelectorAll('.reveal').forEach((el) => obs.observe(el));
    return () => {
      window.removeEventListener('scroll', onScroll);
      obs.disconnect();
    };
  }, []);

  const sim = useMemo(() => {
    const base = 100;
    const sigma = REGIMES[regime].dailyVol;
    const pts = Array.from({ length: simDays + 1 }, (_, d) => {
      const s = sigma * Math.sqrt(d);
      return { d, hi95: base * Math.exp(1.96 * s), hi80: base * Math.exp(1.28 * s), lo80: base * Math.exp(-1.28 * s), lo95: base * Math.exp(-1.96 * s) };
    });
    const maxV = Math.max(...pts.map((p) => p.hi95), 115);
    const minV = Math.min(...pts.map((p) => p.lo95), 85);
    const px = (d: number) => 12 + (d / Math.max(1, simDays)) * 300;
    const py = (v: number) => 10 + (1 - (v - minV) / (maxV - minV)) * 170;
    const poly = (hi: 'hi95' | 'hi80', lo: 'lo95' | 'lo80') =>
      [...pts.map((p) => `${px(p.d)},${py(p[hi])}`), ...[...pts].reverse().map((p) => `${px(p.d)},${py(p[lo])}`)].join(' ');
    const last = pts[pts.length - 1];
    return {
      poly95: poly('hi95', 'lo95'),
      poly80: poly('hi80', 'lo80'),
      centerY: py(base),
      end80: (((last.hi80 - base) / base) * 100).toFixed(1),
      end95: (((last.hi95 - base) / base) * 100).toFixed(1),
    };
  }, [regime, simDays]);

  return (
    <section className="view">
      <header className={`lp-nav${scrolled ? ' scrolled' : ''}`}>
        <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <span className="brand-mark"><Activity size={16} /></span>
          MarketPulse
        </button>
        <nav className="lp-nav-links">
          <a className="btn btn-ghost btn-sm" href="#features">Features</a>
          <a className="btn btn-ghost btn-sm" href="#how">How it works</a>
          <a className="btn btn-ghost btn-sm" href="#about">About</a>
        </nav>
        <div className="lp-nav-actions">
          {isAuthenticated ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenApp}>
              Go to terminal <ArrowRight size={14} />
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenAuth('signin')}>Sign in</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAuth('signup')}>Get started</button>
            </>
          )}
        </div>
      </header>

      <main className="lp-wrap">
        <section className="lp-hero">
          <div>
            <span className="badge badge-accent lp-eyebrow"><span className="dot" /> Validated on 474 S&amp;P 500 stocks</span>
            <h1 className="lp-h1">Know the <span>range</span>,<br />not just the hype.</h1>
            <p className="lp-sub">
              MarketPulse forecasts how far a stock is likely to move, with calibrated 80% and 95% price ranges for the next 1 to 30 trading days.
            </p>
            <div className="lp-cta">
              <button type="button" className="btn btn-primary btn-lg" onClick={onOpenApp}>
                Open the terminal <ArrowRight size={16} />
              </button>
              {!isAuthenticated && (
                <button type="button" className="btn btn-secondary btn-lg" onClick={() => onOpenAuth('signup')}>
                  Create free account
                </button>
              )}
            </div>
            <div className="lp-stats">
              <div><strong>81.6%</strong><span>80% range hit rate</span></div>
              <div><strong>86%</strong><span>of stocks beat EWMA</span></div>
              <div><strong>1–30</strong><span>day horizons</span></div>
            </div>
          </div>

          <div className="card sim-card">
            <div className="sim-head">
              <div>
                <div style={{ fontWeight: 600 }}>Try it: a {simDays}-day price cone</div>
                <div className="label">Starting price $100</div>
              </div>
              <div className="seg">
                {(Object.keys(REGIMES) as RegimeKey[]).map((k) => (
                  <button key={k} type="button" className={regime === k ? 'active' : ''} onClick={() => setRegime(k)}>
                    {REGIMES[k].label}
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox="0 0 400 190" style={{ width: '100%', height: 'auto', display: 'block' }}>
              {[40, 95, 150].map((y) => <line key={y} x1="12" x2="312" y1={y} y2={y} stroke="#eef0f3" />)}
              <polygon points={sim.poly95} fill="#e0e7ff" style={{ transition: 'all 0.3s' }} />
              <polygon points={sim.poly80} fill="#a5b4fc" fillOpacity="0.7" />
              <line x1="12" x2="312" y1={sim.centerY} y2={sim.centerY} stroke="#4f46e5" strokeDasharray="4 4" strokeWidth="1.2" />
              <circle cx="12" cy={sim.centerY} r="4.5" fill="#4f46e5" />
              <text x="322" y={sim.centerY - 34} fontSize="11" fill="#94a3b8" fontFamily="Inter">95% ±{sim.end95}%</text>
              <text x="322" y={sim.centerY - 14} fontSize="11" fill="#4f46e5" fontWeight="600" fontFamily="Inter">80% ±{sim.end80}%</text>
              <text x="322" y={sim.centerY + 4} fontSize="11" fill="#0f172a" fontFamily="Inter">$100</text>
            </svg>
            <div className="sim-legend">
              <span><i className="swatch" style={{ background: '#a5b4fc' }} />80% range</span>
              <span><i className="swatch" style={{ background: '#e0e7ff' }} />95% range</span>
            </div>
            <div className="sim-foot">
              <label htmlFor="lpSim">Horizon</label>
              <input id="lpSim" type="range" min={1} max={30} value={simDays} onChange={(e) => setSimDays(parseInt(e.target.value, 10))} />
              <strong className="mono" style={{ color: 'var(--ink)', minWidth: 32 }}>{simDays}d</strong>
            </div>
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-section-head reveal">
            <span className="badge badge-accent">Features</span>
            <h2>Built around what actually holds up.</h2>
            <p>Every number in MarketPulse is backed by out-of-sample testing, not marketing.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <article key={title} className="card feature reveal">
                <div className="feature-icon"><Icon size={18} /></div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" id="how">
          <div className="lp-section-head reveal">
            <span className="badge badge-accent">How it works</span>
            <h2>From ticker to forecast in seconds.</h2>
            <p>Under the hood: a per-stock HAR(1, 5, 22) model on 10 years of daily bars, scaled by frozen empirical quantiles.</p>
          </div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className="card reveal">
                <div className="step-num">STEP {i + 1}</div>
                <h3 style={{ fontSize: 16, marginBottom: 6 }}>{s.title}</h3>
                <p className="muted">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section" id="about">
          <div className="card founder reveal">
            <div>
              <div className="avatar">HP</div>
              <div style={{ fontWeight: 600, fontSize: 17 }}>Hari Patel</div>
              <div className="label" style={{ marginBottom: 16 }}>Creator of MarketPulse</div>
              <a className="btn btn-secondary btn-sm" href="https://github.com/haripatel788/MarketPulse" target="_blank" rel="noopener noreferrer">
                <Github size={14} /> View on GitHub
              </a>
            </div>
            <div className="founder-copy">
              <p>
                MarketPulse started as an experiment: could machine learning or LLM news sentiment beat a random walk on next-day stock direction? After pre-registered benchmarks across 474+ S&amp;P 500 stocks showed direction was noise, I rebuilt the engine around what is genuinely forecastable: volatility.
              </p>
              <p>
                Every range you see is fit per stock on historical variance and scaled by out-of-sample quantiles, so you get honest risk bounds instead of guesses.
              </p>
            </div>
          </div>
        </section>

        <section className="cta-band reveal">
          <h2>See the range for any stock.</h2>
          <p>No account needed to start. Sign up when you want more.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={onOpenApp}>Open the terminal <ArrowRight size={16} /></button>
            {!isAuthenticated && (
              <button type="button" className="btn btn-secondary btn-lg" onClick={() => onOpenAuth('signup')}>Create free account</button>
            )}
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© 2026 MarketPulse · Built by Hari Patel</span>
        <span>Not investment advice.</span>
      </footer>
    </section>
  );
}
