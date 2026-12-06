import { Activity, ArrowRight, Github, LogIn, UserPlus } from 'lucide-react';

interface LandingViewProps {
  onOpenApp: () => void;
  onOpenAuth: () => void;
  isAuthenticated: boolean;
}

export function LandingView({ onOpenApp, onOpenAuth, isAuthenticated }: LandingViewProps) {
  return (
    <section className="view">
      <header className="lp-header">
        <div className="lp-header-inner">
          <button type="button" className="brand" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <span className="brand-mark"><Activity size={15} /></span>
            <span className="brand-name">MarketPulse</span>
          </button>
          <nav className="lp-nav">
            <a href="#methodology">Methodology</a>
            <a href="#about">Who I Am</a>
          </nav>
          <div className="lp-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenAuth}>
              <LogIn size={13} />
              {isAuthenticated ? 'Account' : 'Sign in'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenApp}>
              Open Workspace
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </header>

      <main className="lp-main">
        <section className="lp-hero">
          <div>
            <div className="eyebrow">HAR Volatility Engine</div>
            <h1 className="lp-title">Calibrated price ranges, without directional guesswork.</h1>
            <p className="lp-sub">
              MarketPulse fits a per-stock Heterogeneous Autoregressive (HAR) volatility model on up to 10 years of daily OHLC history to project empirical 80% and 95% price cones over 1 to 30 trading days.
            </p>
            <div className="lp-cta-row">
              <button type="button" className="btn btn-accent" onClick={onOpenApp}>
                <Activity size={15} />
                Launch MarketPulse
              </button>
              <button type="button" className="btn btn-ghost" onClick={onOpenAuth}>
                <UserPlus size={15} />
                {isAuthenticated ? 'Manage Account' : 'Sign in / Create account'}
              </button>
            </div>
            <div className="lp-proof">
              <span><strong>474</strong> S&amp;P 500 stocks out-of-sample</span>
              <span><strong>81.6%</strong> 80% cone coverage</span>
              <span><strong>86%</strong> beat EWMA (p &lt; 0.005)</span>
            </div>
          </div>

          <div className="lp-cone-card">
            <div className="lp-cone-head">
              <strong>CALIBRATED CONE · HAR(1, 5, 22)</strong>
              <span>80% / 95% BANDS</span>
            </div>
            <svg viewBox="0 0 360 175" style={{ width: '100%', height: 'auto', display: 'block' }}>
              <line x1="24" y1="30" x2="320" y2="30" stroke="#e2dfd7" strokeWidth="1" />
              <line x1="24" y1="88" x2="320" y2="88" stroke="#e2dfd7" strokeWidth="1" />
              <line x1="24" y1="146" x2="320" y2="146" stroke="#e2dfd7" strokeWidth="1" />
              <polygon points="36,88 120,62 210,42 308,22 308,154 210,134 120,114 36,88" fill="rgba(15,81,50,0.09)" />
              <polygon points="36,88 120,71 210,58 308,45 308,131 210,118 120,105 36,88" fill="rgba(15,81,50,0.22)" />
              <line x1="36" y1="88" x2="308" y2="88" stroke="#111110" strokeWidth="1.5" strokeDasharray="4 4" />
              <circle cx="36" cy="88" r="4" fill="#0f5132" stroke="#ffffff" strokeWidth="1.5" />
              <text x="314" y="26" fontFamily="DM Mono, monospace" fontSize="9" fill="#8f8c84">95%</text>
              <text x="314" y="49" fontFamily="DM Mono, monospace" fontSize="9" fill="#0f5132">80%</text>
              <text x="314" y="91" fontFamily="DM Mono, monospace" fontSize="9" fill="#111110">t₀</text>
            </svg>
            <div className="lp-cone-meta">
              <div><span>Estimator</span><strong>Garman-Klass</strong></div>
              <div><span>Center Line</span><strong>Last Close</strong></div>
              <div><span>Horizons</span><strong>1–30 Days</strong></div>
            </div>
          </div>
        </section>

        <section className="lp-section" id="methodology">
          <div className="lp-section-head">
            <h2>How MarketPulse works</h2>
            <p>Built on verifiable volatility structure rather than black-box price targets.</p>
          </div>
          <div className="lp-grid-3">
            <div className="lp-card">
              <div className="lp-card-num">01 / VARIANCE</div>
              <h3>Garman-Klass + Overnight Gap</h3>
              <p>Each trading day&apos;s realized variance combines the overnight open-to-close gap with the Garman-Klass OHLC range estimator, filtering out zero-volume placeholder quotes.</p>
            </div>
            <div className="lp-card">
              <div className="lp-card-num">02 / MODEL</div>
              <h3>Per-Stock HAR(1, 5, 22)</h3>
              <p>OLS regresses forward h-day log variance on 1-day, 5-day, and 22-day realized variance with lognormal bias correction—capturing volatility clustering across regimes.</p>
            </div>
            <div className="lp-card">
              <div className="lp-card-num">03 / CALIBRATION</div>
              <h3>Empirical Price Cones</h3>
              <p>Frozen quantiles from out-of-sample development tests scale forecast variance into 80% and 95% price bands around the last close—honest risk bounds, zero hype.</p>
            </div>
          </div>
        </section>

        <section className="lp-section" id="about">
          <div className="lp-section-head">
            <h2>Who I am</h2>
            <p>The person behind MarketPulse and why this exists.</p>
          </div>
          <div className="founder-grid">
            <div>
              <div className="founder-id">
                <div className="founder-avatar">HP</div>
                <div>
                  <div className="founder-name">Hari Patel</div>
                  <div className="founder-role">Creator · MarketPulse</div>
                </div>
              </div>
              <p className="muted-copy">
                Software builder focused on quantitative tooling, statistical validation, and transparent financial interfaces.
              </p>
              <div className="founder-links">
                <a className="btn btn-ghost btn-sm" href="https://github.com/haripatel788/MarketPulse" target="_blank" rel="noopener noreferrer">
                  <Github size={13} />
                  GitHub Repo
                </a>
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenApp}>
                  Open MarketPulse
                </button>
              </div>
            </div>
            <div className="founder-copy">
              <p>
                Most retail stock apps promise directional predictions that fail basic statistical tests against a naive random walk. When I benchmarked a 27-feature random forest and LLM news sentiment across hundreds of S&amp;P 500 tickers, neither beat &ldquo;tomorrow equals today&rdquo; on price direction.
              </p>
              <p>
                Volatility, however, is genuinely forecastable. MarketPulse was built to surface what the data actually supports: calibrated expected-move ranges so you can size risk clearly, track watchlists, and interrogate forecasts through an assistant wired directly to the engine.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>© 2026 MarketPulse · Built by Hari Patel</span>
        <span>FastAPI · scikit-learn · Supabase · Groq</span>
      </footer>
    </section>
  );
}
