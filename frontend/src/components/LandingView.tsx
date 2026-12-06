import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Github } from 'lucide-react';
import type { AuthMode } from '../types';
import type { ThemePref } from '../theme';
import { CountUp, useInView, useReveal, useScrollProgress } from '../motion';
import { ConeScene, type ConeHover } from './ConeScene';
import { BrandMark, SplitWords, ThemeToggle } from './ui';

export type Origin = { x: number; y: number };

interface LandingViewProps {
  onOpenApp: (origin: Origin) => void;
  onOpenAuth: (mode: AuthMode) => void;
  isAuthenticated: boolean;
  theme: 'dark' | 'light';
  onTheme: (p: ThemePref, origin: Origin) => void;
}

const TAPE = [
  ['SPY', '±0.9%'], ['AAPL', '±1.4%'], ['NVDA', '±3.1%'], ['MSFT', '±1.2%'], ['TSLA', '±3.8%'], ['QQQ', '±1.1%'],
  ['AMZN', '±1.8%'], ['META', '±2.2%'], ['JPM', '±1.3%'], ['AMD', '±3.0%'], ['GOOGL', '±1.6%'], ['NFLX', '±2.4%'],
];

const STEPS = [
  { n: '01', title: 'Ten years of daily bars', body: 'Every forecast starts from a decade of daily open, high, low and close prices for the stock you pick. Stale zero-volume prints are thrown out.' },
  { n: '02', title: 'Measure how it actually moves', body: 'Daily variance combines the overnight gap with the intraday range, then a HAR(1, 5, 22) model learns how this stock’s day, week and month of volatility feed tomorrow’s.' },
  { n: '03', title: 'Project an honest range', body: 'Variance becomes a price cone that widens with time. Its 80% and 95% edges are scaled by quantiles frozen on data the model never saw.' },
];

const SECTIONS = ['how', 'proof', 'product', 'about'] as const;
const SECTION_LABEL: Record<(typeof SECTIONS)[number], string> = { how: 'How it works', proof: 'Proof', product: 'Product', about: 'About' };

function spotlight(e: React.MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

const originOf = (e: React.MouseEvent) => ({ x: e.clientX, y: e.clientY });

export function LandingView({ onOpenApp, onOpenAuth, isAuthenticated, theme, onTheme }: LandingViewProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const storyRef = useRef<HTMLElement | null>(null);
  const finalRef = useRef<HTMLElement | null>(null);
  const linksRef = useRef<HTMLDivElement | null>(null);
  const [scrollY, setScrollY] = useState(0);
  const [docPct, setDocPct] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const [hover, setHover] = useState<ConeHover | null>(null);
  const [proofRef, proofIn] = useInView<HTMLDivElement>(0.35);
  const story = useScrollProgress(storyRef);
  const finalP = useScrollProgress(finalRef);

  useReveal(rootRef);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setScrollY(window.scrollY);
        setDocPct(max > 0 ? window.scrollY / max : 0);
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    const obs = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); }),
      { rootMargin: '-45% 0px -50% 0px' },
    );
    SECTIONS.forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
    return () => { window.removeEventListener('scroll', onScroll); obs.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const wrap = linksRef.current;
    const a = wrap?.querySelector<HTMLAnchorElement>(`a[href="#${active}"]`);
    if (!wrap || !a || scrollY < 200) { setPill(null); return; }
    setPill({ left: a.offsetLeft, width: a.offsetWidth });
  }, [active, scrollY]);

  const tilt = Math.max(0, 1 - scrollY / 520);
  const stepIdx = Math.min(2, Math.floor(story * 3 * 0.999));
  const stepLocal = (i: number) => Math.min(1, Math.max(0, story * 3 - i));
  const histFrac = Math.min(1, stepLocal(0) * 1.15);
  const volFrac = stepIdx === 1 ? Math.min(1, stepLocal(1) * 2.5) : stepIdx > 1 ? Math.max(0, 1 - stepLocal(2) * 3) : 0;
  const coneFrac = stepIdx < 2 ? 0 : Math.max(0.02, stepLocal(2));
  const storyDays = Math.max(1, Math.round(coneFrac * 30));

  const ctaPrimary = (label: string) => (
    <button type="button" className="btn btn-primary btn-lg" onClick={(e) => onOpenApp(originOf(e))}>
      {label} <ArrowRight size={16} className="arrow" />
    </button>
  );

  return (
    <section className="view lp" ref={rootRef}>
      <div className="lp-progress" style={{ transform: `scaleX(${docPct})` }} />

      <header className={`lp-nav${scrollY > 12 ? ' scrolled' : ''}`}>
        <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <BrandMark /> MarketPulse
        </button>
        <nav className="lp-nav-links" ref={linksRef}>
          <span className="lp-nav-pill" style={pill ? { left: pill.left, width: pill.width, opacity: 1 } : { opacity: 0 }} />
          {SECTIONS.map((id) => (
            <a key={id} href={`#${id}`} className={active === id && scrollY > 200 ? 'active' : ''}>{SECTION_LABEL[id]}</a>
          ))}
        </nav>
        <div className="lp-nav-actions">
          <ThemeToggle resolved={theme} onChange={onTheme} />
          {isAuthenticated ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={(e) => onOpenApp(originOf(e))}>
              Open terminal <ArrowRight size={14} className="arrow" />
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenAuth('signin')}>Sign in</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAuth('signup')}>Get started</button>
            </>
          )}
        </div>
      </header>

      <div className="lp-wrap">
        <section className="hero">
          <div className="hero-tag"><span className="badge badge-accent">New</span> Calibrated on 474 S&amp;P 500 stocks it never trained on</div>
          <h1>
            <SplitWords text="Stop guessing where" />
            <br />
            <span className="soft"><SplitWords text="stocks go. Know how far." offset={3} /></span>
          </h1>
          <p className="hero-sub">MarketPulse turns ten years of price history into an honest 80% and 95% range for the next 1 to 30 trading days.</p>
          <div className="hero-cta">
            {ctaPrimary('Open the terminal')}
            {!isAuthenticated && (
              <button type="button" className="btn btn-secondary btn-lg" onClick={() => onOpenAuth('signup')}>Create free account</button>
            )}
          </div>

          <div className="hero-stage">
            <div
              className="hero-chart"
              style={{ transform: `rotateX(${tilt * 22}deg) scale(${0.9 + (1 - tilt) * 0.1}) translateY(${tilt * 10}px)`, opacity: 0.35 + (1 - tilt * 0.65) }}
            >
              <div className="hero-chart-bar">
                <span><span className="sym">AAPL</span> <span className="subtle">· 30-day cone</span></span>
                <span className="badge"><span className="dot live" style={{ color: 'var(--green)' }} /> Live model</span>
              </div>
              <div className="hero-chart-body">
                <div className="hero-readout">
                  {hover ? (
                    <div key={hover.day}>
                      <div className="big">${(hover.lo80 * 2.3).toFixed(2)} – ${(hover.hi80 * 2.3).toFixed(2)}</div>
                      <div className="small">80% range in {hover.day} trading day{hover.day > 1 ? 's' : ''} · typical move ±{hover.move.toFixed(1)}%</div>
                    </div>
                  ) : (
                    <div>
                      <div className="big idle">Hover the cone</div>
                      <div className="small">to see the range for any day</div>
                    </div>
                  )}
                </div>
                <ConeScene animateIn interactive onHover={setHover} dailyVol={0.016} />
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[...TAPE, ...TAPE].map(([s, m], i) => (
            <span className="marquee-item" key={i}><b>{s}</b> 1-day move {m}</span>
          ))}
        </div>
      </div>

      <section className="story" id="how" ref={storyRef} style={{ height: '320vh' }}>
        <div className="lp-wrap story-sticky">
          <div>
            <div className="section-head" style={{ marginBottom: 32 }}>
              <h2 data-reveal>From raw prices to a range you can trust.</h2>
            </div>
            <div className="story-steps">
              {STEPS.map((s, i) => (
                <div key={s.n} className={`story-step${stepIdx === i ? ' active' : ''}`} style={{ '--fill': `${stepLocal(i) * 100}%` } as React.CSSProperties}>
                  <div className="n">{s.n}</div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="story-visual" data-reveal="scale">
            <div className="story-visual-head">
              <span>{['Loading price history', 'Estimating volatility', 'Projecting the cone'][stepIdx]}</span>
              <strong>{stepIdx < 2 ? `${Math.round(histFrac * 2520)} bars` : `+${storyDays}d`}</strong>
            </div>
            <ConeScene histFrac={histFrac} volFrac={volFrac} coneFrac={coneFrac} seed={21} dailyVol={0.019} />
          </div>
        </div>
      </section>

      <section className="section" id="proof">
        <div className="lp-wrap">
          <div className="section-head">
            <h2 data-reveal>Tested where it counts: out of sample.</h2>
            <p data-reveal style={{ '--i': 1 } as React.CSSProperties}>A good 80% range should contain the real price about 80% of the time. On 474 stocks the model never saw, it did.</p>
          </div>
          <div className="proof" ref={proofRef}>
            <div data-reveal style={{ '--i': 0 } as React.CSSProperties}>
              <div className="big"><CountUp to={81.6} decimals={1} suffix="%" start={proofIn} /></div>
              <div className="lbl">of real prices landed inside the 80% range</div>
              <div className="calib"><div className="calib-fill" style={{ width: proofIn ? '81.6%' : 0 }} /><div className="calib-target" data-label="target 80" style={{ left: '80%' }} /></div>
            </div>
            <div data-reveal style={{ '--i': 1 } as React.CSSProperties}>
              <div className="big"><CountUp to={95.8} decimals={1} suffix="%" start={proofIn} /></div>
              <div className="lbl">landed inside the 95% range</div>
              <div className="calib"><div className="calib-fill" style={{ width: proofIn ? '95.8%' : 0 }} /><div className="calib-target" data-label="target 95" style={{ left: '95%' }} /></div>
            </div>
            <div data-reveal style={{ '--i': 2 } as React.CSSProperties}>
              <div className="big"><CountUp to={86} suffix="%" start={proofIn} /></div>
              <div className="lbl">of stocks forecast better than the standard EWMA baseline (p &lt; 0.005)</div>
              <div className="calib"><div className="calib-fill" style={{ width: proofIn ? '86%' : 0 }} /></div>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="product" style={{ paddingTop: 40 }}>
        <div className="lp-wrap">
          <div className="section-head">
            <h2 data-reveal>Everything around the forecast, too.</h2>
          </div>
          <div className="bento">
            <article className="tile t-span-4" data-reveal onMouseMove={spotlight}>
              <h3>Watchlists that show risk at a glance</h3>
              <p>Save tickers and compare how wide each one’s range is before you open a single chart.</p>
              <div className="tile-art mini-rows">
                {[['SPY', '44%', '42%', '±0.9%'], ['NVDA', '18%', '16%', '±3.1%'], ['AAPL', '36%', '34%', '±1.4%']].map(([s, l, r, m]) => (
                  <div className="mini-row" key={s}>
                    <b>{s}</b>
                    <div className="mini-bar"><span style={{ '--l': l, '--r': r } as React.CSSProperties} /></div>
                    <span className="subtle" style={{ textAlign: 'right' }}>{m}</span>
                  </div>
                ))}
              </div>
            </article>
            <article className="tile t-span-2" data-reveal style={{ '--i': 1 } as React.CSSProperties} onMouseMove={spotlight}>
              <h3>Ask in plain English</h3>
              <p>The assistant calls the same model, so answers come with real numbers.</p>
              <div className="tile-art chat-demo">
                <div className="bubble me">NVDA’s 5-day range?</div>
                <div className="bubble ai"><span className="typing"><i /><i /><i /></span></div>
              </div>
            </article>
            <article className="tile t-span-3" data-reveal onMouseMove={spotlight}>
              <h3>1 to 30 trading days</h3>
              <p>Ranges widen the further out you look, exactly as much as the data says they should.</p>
              <div className="tile-art horizon-demo">
                {Array.from({ length: 30 }, (_, i) => <span key={i} style={{ '--h': 18 + Math.sqrt(i + 1) * 15, '--i': i } as React.CSSProperties} />)}
              </div>
            </article>
            <article className="tile t-span-3" data-reveal style={{ '--i': 1 } as React.CSSProperties} onMouseMove={spotlight}>
              <h3>A history of every run</h3>
              <p>Signed-in forecasts are logged automatically, so you can come back and check them.</p>
              <div className="tile-art history-demo">
                <div><span>AAPL · 7d</span><span>$221.40 – $238.90</span></div>
                <div><span>TSLA · 14d</span><span>$302.10 – $371.60</span></div>
                <div><span>SPY · 5d</span><span>$594.20 – $607.80</span></div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="section" id="about">
        <div className="lp-wrap founder">
          <div data-reveal="left">
            <p className="founder-quote">
              “I set out to predict direction. The data said no. <span className="soft">So I built the thing that actually works.</span>”
            </p>
            <div className="founder-meta">
              <div className="avatar">HP</div>
              <div>
                <div style={{ fontWeight: 600 }}>Hari Patel</div>
                <div className="subtle" style={{ fontSize: 13 }}>Creator of MarketPulse</div>
              </div>
            </div>
          </div>
          <div className="founder-body" data-reveal="right">
            <p>MarketPulse began as a test: could machine learning or LLM news sentiment beat a random walk on next-day direction? Across 474+ S&amp;P 500 stocks with pre-registered benchmarks, neither could.</p>
            <p>Volatility, though, is forecastable. So the engine was rebuilt around it: per-stock models, calibrated ranges, and no pretending to know which way a price will go.</p>
            <a className="btn btn-secondary" href="https://github.com/haripatel788/MarketPulse" target="_blank" rel="noopener noreferrer">
              <Github size={15} /> Read the code <ArrowUpRight size={14} className="arrow" />
            </a>
          </div>
        </div>
      </section>

      <section className="final" ref={finalRef} style={{ '--s': 0.5 + finalP * 0.9 } as React.CSSProperties}>
        <h2 data-reveal>See the range.</h2>
        <p data-reveal style={{ '--i': 1 } as React.CSSProperties}>No account needed to start.</p>
        <div className="hero-cta" data-reveal style={{ '--i': 2 } as React.CSSProperties}>
          {ctaPrimary('Open the terminal')}
          {!isAuthenticated && <button type="button" className="btn btn-secondary btn-lg" onClick={() => onOpenAuth('signup')}>Create free account</button>}
        </div>
      </section>

      <footer className="lp-footer">
        <span>© 2026 MarketPulse · Built by Hari Patel</span>
        <span>Ranges describe risk, not direction. Not investment advice.</span>
      </footer>
    </section>
  );
}
