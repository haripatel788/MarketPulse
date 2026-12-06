import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, Github, LogIn, Sliders, UserPlus } from 'lucide-react';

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

const CHAPTERS = [
  {
    num: '01 / DIRECTIONAL REALITY',
    title: 'Why MarketPulse drops price-direction hype',
    body: 'Most retail stock tools sell directional predictions that fail against a naive random walk. Across 490 S&P 500 stocks, a 27-feature random forest and LLM headline sentiment both failed to beat "tomorrow = today" on price direction.',
  },
  {
    num: '02 / GARMAN-KLASS VARIANCE',
    title: 'Filtering noise from daily OHLC bars',
    body: 'Each day’s variance combines the overnight gap with the Garman-Klass intraday range estimator. Zero-volume placeholder quotes are stripped so stale prints never distort the volatility baseline.',
  },
  {
    num: '03 / HAR(1, 5, 22) CONES',
    title: 'Calibrated 80% and 95% bounds',
    body: 'OLS regresses forward log-variance on daily, weekly, and monthly volatility regimes with lognormal bias correction. Frozen empirical quantiles convert variance into honest 80% and 95% cones—achieving 81.6% / 95.8% coverage on 474 untouched S&P 500 stocks.',
  },
  {
    num: '04 / HARI PATEL',
    title: 'Built for risk clarity, not guesswork',
    body: 'Created by Hari Patel as a transparent quantitative workspace—combining per-stock HAR volatility, saved watchlists, forecast audit history, and a Groq assistant wired directly to the forecast engine.',
  },
];

function handleSpotlight(e: React.MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export function LandingView({ onOpenApp, onOpenAuth, isAuthenticated }: LandingViewProps) {
  const [scrollPct, setScrollPct] = useState(0);
  const [regime, setRegime] = useState<RegimeKey>('normal');
  const [simDays, setSimDays] = useState(14);
  const [activeChapter, setActiveChapter] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setScrollPct(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const revealEls = Array.from(document.querySelectorAll('.reveal'));
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add('in');
        });
      },
      { threshold: 0.14 },
    );
    revealEls.forEach((el) => obs.observe(el));

    const chapterEls = Array.from(document.querySelectorAll('[data-chapter]'));
    const chObs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.getAttribute('data-chapter'));
            if (Number.isFinite(idx)) setActiveChapter(idx);
          }
        });
      },
      { rootMargin: '-35% 0px -45% 0px' },
    );
    chapterEls.forEach((el) => chObs.observe(el));

    return () => {
      obs.disconnect();
      chObs.disconnect();
    };
  }, []);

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
    const px = (d: number) => 24 + (d / Math.max(1, simDays)) * 296;
    const py = (v: number) => 16 + (1 - (v - minV) / (maxV - minV)) * 140;
    const poly95 = [...pts.map((p) => `${px(p.d)},${py(p.hi95)}`), ...[...pts].reverse().map((p) => `${px(p.d)},${py(p.lo95)}`)].join(' ');
    const poly80 = [...pts.map((p) => `${px(p.d)},${py(p.hi80)}`), ...[...pts].reverse().map((p) => `${px(p.d)},${py(p.lo80)}`)].join(' ');
    const last = pts[pts.length - 1];
    return {
      poly95,
      poly80,
      centerY: py(base),
      endMovePct: (sigma * Math.sqrt(simDays) * 100).toFixed(1),
      end80: `±${(((last.hi80 - base) / base) * 100).toFixed(1)}%`,
      end95: `±${(((last.hi95 - base) / base) * 100).toFixed(1)}%`,
    };
  }, [regime, simDays]);

  return (
    <section className="view grid-backdrop">
      <div className="scroll-progress" style={{ transform: `scaleX(${scrollPct})` }} />

      <header className="lp-nav-float">
        <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <span className="brand-mark"><Activity size={15} /></span>
          <span className="brand-name">MarketPulse</span>
        </button>

        <nav className="lp-links">
          <a href="#engine">Engine</a>
          <a href="#builder">Who I Am</a>
        </nav>

        <div className="lp-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenAuth}>
            <LogIn size={13} />
            {isAuthenticated ? 'Account' : 'Sign in'}
          </button>
          <button type="button" className="btn btn-cyan btn-sm" onClick={onOpenApp}>
            Terminal
            <ArrowRight size={13} />
          </button>
        </div>
      </header>

      <main className="lp-wrap">
        <section className="lp-hero">
          <div>
            <div className="pulse-tag">
              <span className="pulse-dot" />
              HAR VOLATILITY · 474 S&amp;P 500 VALIDATED
            </div>
            <h1 className="lp-h1">
              Quantify the <span>price cone</span>, skip the directional fiction.
            </h1>
            <p className="lp-sub">
              MarketPulse fits per-stock HAR(1, 5, 22) volatility on 10 years of daily OHLC bars to project calibrated 80% and 95% price ranges over 1 to 30 trading days.
            </p>
            <div className="lp-cta">
              <button type="button" className="btn btn-cyan" onClick={onOpenApp}>
                <Activity size={15} />
                Open Terminal
              </button>
              <button type="button" className="btn btn-ghost" onClick={onOpenAuth}>
                <UserPlus size={15} />
                {isAuthenticated ? 'Manage Account' : 'Sign in / Create account'}
              </button>
            </div>
            <div className="lp-metrics">
              <div className="lp-metric spotlight" onMouseMove={handleSpotlight}>
                <strong>81.6%</strong>
                <span>80% band hit rate</span>
              </div>
              <div className="lp-metric spotlight" onMouseMove={handleSpotlight}>
                <strong>86%</strong>
                <span>Beat EWMA (p&lt;0.005)</span>
              </div>
              <div className="lp-metric spotlight" onMouseMove={handleSpotlight}>
                <strong>1–30d</strong>
                <span>NYSE trading horizons</span>
              </div>
            </div>
          </div>

          <div className="sim-panel spotlight" onMouseMove={handleSpotlight}>
            <div className="sim-top">
              <span className="sim-title">INTERACTIVE CONE · {simDays}D HORIZON</span>
              <div className="regime-pills">
                {(Object.keys(REGIMES) as RegimeKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`regime-pill${regime === k ? ' active' : ''}`}
                    onClick={() => setRegime(k)}
                  >
                    {REGIMES[k].label}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox="0 0 360 172" style={{ width: '100%', height: 'auto', display: 'block' }}>
              <defs>
                <linearGradient id="lpConeGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0.28" />
                </linearGradient>
              </defs>
              <line x1="24" y1="36" x2="320" y2="36" stroke="rgba(255,255,255,0.06)" />
              <line x1="24" y1="86" x2="320" y2="86" stroke="rgba(255,255,255,0.06)" />
              <line x1="24" y1="136" x2="320" y2="136" stroke="rgba(255,255,255,0.06)" />
              <polygon points={simCone.poly95} fill="rgba(34,211,238,0.08)" />
              <polygon points={simCone.poly80} fill="url(#lpConeGrad)" />
              <line x1="24" y1={simCone.centerY} x2="320" y2={simCone.centerY} stroke="rgba(243,244,246,0.45)" strokeDasharray="4 4" />
              <circle cx="24" cy={simCone.centerY} r="4" fill="#22d3ee" />
              <text x="326" y="34" fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="#9ca3af">{simCone.end95}</text>
              <text x="326" y="64" fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="#22d3ee">{simCone.end80}</text>
              <text x="326" y={simCone.centerY + 3} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="#f3f4f6">1σ ±{simCone.endMovePct}%</text>
            </svg>

            <div className="sim-controls">
              <label htmlFor="lpSimRange"><Sliders size={12} style={{ verticalAlign: -2, marginRight: 6 }} />Scrub horizon</label>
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
          </div>
        </section>

        <section className="story-grid" id="engine">
          <div className="story-sticky reveal">
            <div className="story-sticky-label">Architecture &amp; Proof</div>
            <h2>Built around what actually holds out-of-sample.</h2>
            <p>
              Scroll through the pipeline—from raw OHLC variance estimation to empirical cone calibration and the builder behind it.
            </p>
            <div className="story-index">
              {CHAPTERS.map((c, idx) => (
                <div key={c.num} className={`story-index-item${activeChapter === idx ? ' active' : ''}`}>
                  {c.num}
                </div>
              ))}
            </div>
          </div>

          <div className="story-steps">
            {CHAPTERS.map((c, idx) => (
              <article
                key={c.num}
                data-chapter={idx}
                className={`story-step spotlight reveal${activeChapter === idx ? ' active' : ''}`}
                onMouseMove={handleSpotlight}
              >
                <div className="story-step-num">{c.num}</div>
                <h3>{c.title}</h3>
                <p>{c.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="founder-section reveal" id="builder">
          <div className="founder-panel spotlight" onMouseMove={handleSpotlight}>
            <div>
              <div className="founder-head">
                <div className="founder-badge">HP</div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 600 }}>Hari Patel</div>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)' }}>Creator · MarketPulse</div>
                </div>
              </div>
              <p style={{ color: 'var(--ink-2)', fontSize: 13.5, marginBottom: 18 }}>
                Building statistically grounded market tools with zero black-box hype.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a className="btn btn-ghost btn-sm" href="https://github.com/haripatel788/MarketPulse" target="_blank" rel="noopener noreferrer">
                  <Github size={13} />
                  GitHub Repo
                </a>
                <button type="button" className="btn btn-cyan btn-sm" onClick={onOpenApp}>
                  Open Terminal
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
            <div className="founder-copy">
              <p>
                MarketPulse started as an experiment to test whether machine learning or LLM news sentiment could beat a simple random walk on next-day stock direction. After pre-registered benchmarks across 474+ S&amp;P 500 stocks proved direction was noise, I pivoted the engine entirely to what is genuinely forecastable: volatility regimes.
              </p>
              <p>
                Every forecast cone you see in the terminal is fit per stock on historical variance and scaled by frozen out-of-sample quantiles—so you get honest risk bounds, saved watchlists, and an AI assistant grounded in real numbers.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© 2026 MarketPulse · Built by Hari Patel</span>
        <span>FastAPI · React · TypeScript · Supabase · Groq</span>
      </footer>
    </section>
  );
}
