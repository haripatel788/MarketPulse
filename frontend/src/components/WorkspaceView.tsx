import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  Clock,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Shield,
  User,
} from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiFetch, formatApiError, normalizeTickerInput } from '../api';
import type {
  AdminUserItem,
  BootstrapResponse,
  ForecastHistoryItem,
  PredictionResponse,
  QuoteItem,
  UserProfile,
  WatchlistItem,
  WorkspaceTab,
} from '../types';
import { ConeChart } from './ConeChart';

interface WorkspaceViewProps {
  bootstrap: BootstrapResponse;
  supa: SupabaseClient | null;
  accessToken: string | null;
  profile: UserProfile | null;
  sessionInfo: { issuedAt: string | null; expiresAt: string | null };
  recoveryMode: boolean;
  recoveryBanner: string;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  onOpenLanding: () => void;
  onOpenAuth: () => void;
  onUnauthorized: () => void;
  onProfileRefresh: () => Promise<void>;
  onProfileUpdate: (p: UserProfile) => void;
  onClearRecovery: () => void;
  onSignedOut: () => void;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const QUICK_TICKERS = ['SPY', 'AAPL', 'NVDA', 'MSFT', 'QQQ'];
const SIDEBAR_WIDTH_KEY = 'marketpulse.sidebarWidth';

function getMarketStatusLabel(): string {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  if (day === 0 || day === 6) return 'Weekend · Closed';
  const mins = et.getHours() * 60 + et.getMinutes();
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return 'US Regular Session';
  return 'After Hours (ET)';
}

export function WorkspaceView({
  bootstrap,
  supa,
  accessToken,
  profile,
  sessionInfo,
  recoveryMode,
  recoveryBanner,
  activeTab,
  onTabChange,
  onOpenLanding,
  onOpenAuth,
  onUnauthorized,
  onProfileRefresh,
  onProfileUpdate,
  onClearRecovery,
  onSignedOut,
}: WorkspaceViewProps) {
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [symbol, setSymbol] = useState('AAPL');
  const [horizon, setHorizon] = useState(7);
  const [forecastState, setForecastState] = useState<'empty' | 'loading' | 'results'>('empty');
  const [loadingSymbol, setLoadingSymbol] = useState('AAPL');
  const [forecastError, setForecastError] = useState('');
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatOutput, setChatOutput] = useState('');

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistMsg, setWatchlistMsg] = useState('');
  const [wlSymbol, setWlSymbol] = useState('');
  const [wlErr, setWlErr] = useState('');

  const [historyItems, setHistoryItems] = useState<ForecastHistoryItem[]>([]);
  const [historyMsg, setHistoryMsg] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const [adminUsers, setAdminUsers] = useState<AdminUserItem[]>([]);
  const [adminMsg, setAdminMsg] = useState('');
  const [adminTiers, setAdminTiers] = useState<Record<string, string>>({});

  const draggingRef = useRef(false);
  const marketStatus = useMemo(() => getMarketStatusLabel(), []);
  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [],
  );

  const maxHorizon = useMemo(() => {
    const lim = profile?.limits || bootstrap.tier_limits?.public || { max_horizon: 7, forecasts_per_day: 3 };
    return Math.min(30, Math.max(1, lim.max_horizon || 7));
  }, [profile, bootstrap]);

  useEffect(() => {
    if (horizon > maxHorizon) setHorizon(maxHorizon);
  }, [horizon, maxHorizon]);

  useEffect(() => {
    setDisplayName(profile?.display_name || '');
  }, [profile]);

  useEffect(() => {
    if (recoveryBanner) setPwMsg(recoveryBanner);
  }, [recoveryBanner]);

  useEffect(() => {
    if (activeTab !== 'account' && !recoveryMode) {
      setPwMsg('');
    }
  }, [activeTab, recoveryMode]);

  // Sidebar width persistence
  useEffect(() => {
    const saved = Number.parseInt(localStorage.getItem(SIDEBAR_WIDTH_KEY) || '', 10);
    if (Number.isFinite(saved)) {
      const clamped = Math.max(280, Math.min(540, Math.round(saved)));
      document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
    }
  }, []);

  function startResize(e: React.PointerEvent<HTMLDivElement>) {
    if (window.matchMedia('(max-width: 860px)').matches) return;
    draggingRef.current = true;
    e.preventDefault();
    const onMove = (ev: PointerEvent) => {
      if (!draggingRef.current) return;
      const clamped = Math.max(280, Math.min(540, Math.round(ev.clientX)));
      document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped));
    };
    const stop = () => {
      draggingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stop);
  }

  // Live quotes tape
  useEffect(() => {
    let active = true;
    async function loadTape() {
      try {
        const res = await fetch('/api/quotes');
        if (res.ok && active) {
          const j = await res.json();
          setQuotes(j.quotes || []);
        }
      } catch {
        // leave tape empty
      }
    }
    void loadTape();
    const id = setInterval(() => void loadTape(), 60000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const loadWatchlist = useCallback(async () => {
    setWatchlistMsg('');
    if (!accessToken) {
      setWatchlist([]);
      setWatchlistMsg('Sign in to manage your saved watchlist.');
      return;
    }
    const r = await apiFetch('/api/watchlist', accessToken, onUnauthorized);
    const j = await r.json().catch(() => null);
    if (r.status === 503) {
      setWatchlistMsg('Watchlist is temporarily unavailable (check Supabase permissions).');
      return;
    }
    if (!r.ok) {
      setWatchlistMsg(formatApiError(j, r.status));
      return;
    }
    setWatchlist(j?.items || []);
  }, [accessToken, onUnauthorized]);

  const loadHistory = useCallback(async () => {
    setHistoryMsg('');
    if (!accessToken) {
      setHistoryItems([]);
      setHistoryMsg('Sign in to view your saved forecast history.');
      return;
    }
    const r = await apiFetch('/api/forecasts/history', accessToken, onUnauthorized);
    const j = await r.json().catch(() => null);
    if (r.status === 503) {
      setHistoryMsg('Forecast history is temporarily unavailable (check Supabase permissions).');
      return;
    }
    if (!r.ok) {
      setHistoryMsg(formatApiError(j, r.status));
      return;
    }
    setHistoryItems(j?.items || []);
  }, [accessToken, onUnauthorized]);

  useEffect(() => {
    if (activeTab === 'watchlist') void loadWatchlist();
    if (activeTab === 'history') void loadHistory();
  }, [activeTab, loadWatchlist, loadHistory]);

  async function runForecast(overrideSym?: string) {
    const sym = normalizeTickerInput(overrideSym ?? symbol);
    setSymbol(sym);
    setForecastError('');
    if (!sym) {
      setForecastError('Enter a ticker symbol to continue.');
      return;
    }
    setLoadingSymbol(sym);
    setForecastState('loading');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const res = await apiFetch('/api/predict', accessToken, onUnauthorized, {
        method: 'POST',
        body: JSON.stringify({ symbol: sym, horizon_days: horizon }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(formatApiError(data, res.status));
      setPrediction(data as PredictionResponse);
      setForecastState('results');
      if (accessToken) void onProfileRefresh();
    } catch (err) {
      setForecastState('empty');
      const e = err as Error;
      setForecastError(
        e.name === 'AbortError'
          ? 'Request timed out after 45s. Try again or shorten the horizon.'
          : e.message,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleChatSend() {
    const text = chatInput.trim();
    if (!text) return;
    if (!accessToken && !bootstrap.chat?.allow_public) {
      setChatOutput('Sign in to use the MarketPulse Assistant.');
      return;
    }
    setChatOutput('Thinking…');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await apiFetch('/api/chat', accessToken, onUnauthorized, {
        method: 'POST',
        body: JSON.stringify({ messages: [{ role: 'user', content: text }] }),
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(formatApiError(j, r.status));
      setChatOutput(j.reply || '(empty reply)');
    } catch (e) {
      const err = e as Error;
      setChatOutput(
        err.name === 'AbortError'
          ? 'Chat request timed out after 25s. Try a shorter prompt.'
          : String(err.message || err),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleAddWatchlist() {
    setWlErr('');
    const sym = normalizeTickerInput(wlSymbol);
    setWlSymbol(sym);
    if (!sym) {
      setWlErr('Enter a symbol.');
      return;
    }
    if (!accessToken) {
      setWlErr('Sign in first to save symbols.');
      return;
    }
    const r = await apiFetch('/api/watchlist', accessToken, onUnauthorized, {
      method: 'POST',
      body: JSON.stringify({ symbol: sym }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      setWlErr(formatApiError(j, r.status));
      return;
    }
    setWlSymbol('');
    void loadWatchlist();
  }

  async function handleRemoveWatchlist(sym: string) {
    await apiFetch(`/api/watchlist?symbol=${encodeURIComponent(sym)}`, accessToken, onUnauthorized, {
      method: 'DELETE',
    });
    void loadWatchlist();
  }

  async function handleSaveProfile() {
    setProfileMsg('');
    const r = await apiFetch('/api/users/me', accessToken, onUnauthorized, {
      method: 'PATCH',
      body: JSON.stringify({ display_name: displayName.trim() || null }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      setProfileMsg(formatApiError(j, r.status));
      return;
    }
    onProfileUpdate(j as UserProfile);
    setProfileMsg('Profile saved.');
  }

  async function handleChangePassword() {
    setPwMsg('');
    if (!supa || !accessToken) return;
    if (pw1.length < 8) {
      setPwMsg('Password must be at least 8 characters.');
      return;
    }
    if (pw1 !== pw2) {
      setPwMsg('Passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      const { error } = await supa.auth.updateUser({ password: pw1 });
      if (error) throw error;
      setPw1('');
      setPw2('');
      onClearRecovery();
      setPwMsg('Password updated.');
    } catch (e) {
      setPwMsg(String((e as Error).message || e));
    } finally {
      setPwBusy(false);
    }
  }

  async function handleResendVerify() {
    setVerifyMsg('');
    if (!supa || !profile?.email) return;
    const { error } = await supa.auth.resend({
      type: 'signup',
      email: profile.email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    setVerifyMsg(error ? error.message : 'Verification email sent.');
  }

  async function handleSignOut(scope?: 'global') {
    if (supa) {
      await supa.auth.signOut(scope ? { scope } : undefined);
    }
    onSignedOut();
  }

  async function loadAdminUsers() {
    setAdminMsg('');
    const r = await apiFetch('/api/admin/users', accessToken, onUnauthorized);
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      setAdminMsg(formatApiError(j, r.status));
      return;
    }
    const items: AdminUserItem[] = j?.items || [];
    setAdminUsers(items);
    const map: Record<string, string> = {};
    items.forEach((u) => { map[u.id] = u.tier || 'free'; });
    setAdminTiers(map);
  }

  async function saveUserTier(uid: string) {
    setAdminMsg('');
    const tier = adminTiers[uid] || 'free';
    const r = await apiFetch(`/api/admin/users/${encodeURIComponent(uid)}/tier`, accessToken, onUnauthorized, {
      method: 'PATCH',
      body: JSON.stringify({ tier }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      setAdminMsg(formatApiError(j, r.status));
      return;
    }
    setAdminMsg('Tier updated.');
  }

  const ticks = useMemo(() => {
    if (maxHorizon <= 10) return Array.from({ length: maxHorizon }, (_, i) => i + 1);
    return [...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(1 + f * (maxHorizon - 1))))];
  }, [maxHorizon]);

  const tierLabel = accessToken && profile ? String(profile.tier || 'free') : 'guest';
  const fmtMoney = (v: number) => `$${Number(v).toFixed(2)}`;

  return (
    <section className="view">
      <div className="ticker-bar">
        <div className="ticker-label">MARKETS</div>
        <div className="ticker-scroll-wrap">
          <div className="ticker-scroll">
            {!quotes.length ? (
              <div className="ticker-item">Live quotes unavailable</div>
            ) : (
              [...quotes, ...quotes].map((q, idx) => {
                const up = q.change >= 0;
                const sign = up ? '+' : '';
                return (
                  <div className="ticker-item" key={`${q.symbol}-${idx}`}>
                    <span className="sym">{q.symbol}</span>
                    <span>{q.price.toFixed(2)}</span>
                    <span className={up ? 'up' : 'dn'}>
                      {sign}{q.change.toFixed(2)} ({sign}{q.change_pct.toFixed(2)}%)
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <header className="app-header">
        <div className="app-header-left">
          <button type="button" className="brand" onClick={onOpenLanding} title="Back to MarketPulse Overview">
            <span className="brand-mark"><Activity size={15} /></span>
            <span className="brand-name">MarketPulse</span>
          </button>

          <nav className="masthead-nav">
            <button type="button" className={`nav-tab${activeTab === 'forecast' ? ' active' : ''}`} onClick={() => onTabChange('forecast')}>
              <Activity size={13} />
              Forecast
            </button>
            <button type="button" className={`nav-tab${activeTab === 'watchlist' ? ' active' : ''}`} onClick={() => onTabChange('watchlist')}>
              <Bookmark size={13} />
              Watchlist
            </button>
            <button type="button" className={`nav-tab${activeTab === 'history' ? ' active' : ''}`} onClick={() => onTabChange('history')}>
              <Clock size={13} />
              History
            </button>
            <button type="button" className={`nav-tab${activeTab === 'account' ? ' active' : ''}`} onClick={() => onTabChange('account')}>
              <User size={13} />
              Account
            </button>
          </nav>
        </div>

        <div className="app-header-right">
          <span className="status-pill">
            <span className="status-dot" />
            <span>{marketStatus}</span>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => (accessToken ? onTabChange('account') : onOpenAuth())}
          >
            {accessToken ? <User size={13} /> : <LogIn size={13} />}
            <span>{accessToken && profile ? profile.display_name || profile.email || 'Account' : 'Sign in'}</span>
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          {activeTab === 'forecast' && (
            <>
              <div>
                <div className="panel-title">Instrument</div>
                <div className="field">
                  <label htmlFor="symbolInput">Ticker Symbol</label>
                  <input
                    id="symbolInput"
                    className="input input-mono"
                    type="text"
                    maxLength={10}
                    placeholder="AAPL"
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    onBlur={() => setSymbol(normalizeTickerInput(symbol))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runForecast();
                    }}
                  />
                  <div className="quick-tickers">
                    {QUICK_TICKERS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="chip-btn"
                        onClick={() => void runForecast(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field" style={{ marginTop: 16 }}>
                  <div className="horizon-head">
                    <label htmlFor="horizonRange" style={{ margin: 0 }}>Horizon</label>
                    <span className="horizon-val">{horizon} trading days</span>
                  </div>
                  <input
                    id="horizonRange"
                    type="range"
                    min={1}
                    max={maxHorizon}
                    value={horizon}
                    onChange={(e) => setHorizon(parseInt(e.target.value, 10))}
                  />
                  <div className="range-ticks">
                    {ticks.map((t) => <span key={t}>{t}</span>)}
                  </div>
                  {maxHorizon < 30 && (
                    <div className="range-note">
                      {accessToken
                        ? `Plan limit: up to ${maxHorizon} days.`
                        : `Guest limit: ${maxHorizon} days. Sign in for longer horizons.`}
                    </div>
                  )}
                </div>

                {forecastError && <div className="notice">{forecastError}</div>}
                <button
                  type="button"
                  className="btn btn-accent btn-full"
                  disabled={forecastState === 'loading'}
                  onClick={() => void runForecast()}
                >
                  <Play size={13} />
                  {forecastState === 'loading' ? 'Running…' : 'Run Forecast'}
                </button>
              </div>

              <hr className="sb-divider" />

              <div className="chat-box">
                <div className="panel-title" style={{ marginBottom: 0 }}>Quant Assistant</div>
                <textarea
                  className="chat-input"
                  placeholder="Ask about a ticker's volatility regime or expected move..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="button" className="btn btn-ghost btn-sm btn-full" onClick={handleChatSend}>
                  <MessageSquare size={13} />
                  Ask Assistant
                </button>
                {chatOutput && <div className="chat-out">{chatOutput}</div>}
              </div>

              <hr className="sb-divider" />

              <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>MODEL</span><span style={{ color: 'var(--ink)' }}>HAR(1,5,22)</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>BANDS</span><span style={{ color: 'var(--ink)' }}>80% / 95%</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>MAX HORIZON</span><span style={{ color: 'var(--ink)' }}>{maxHorizon} days ({tierLabel})</span></div>
              </div>
            </>
          )}

          {activeTab === 'watchlist' && (
            <>
              <div className="panel-title">Add Symbol</div>
              <div className="field">
                <label htmlFor="wlAddInput">Ticker</label>
                <input
                  id="wlAddInput"
                  className="input input-mono"
                  type="text"
                  maxLength={10}
                  placeholder="NVDA"
                  value={wlSymbol}
                  onChange={(e) => setWlSymbol(e.target.value.toUpperCase())}
                  onBlur={() => setWlSymbol(normalizeTickerInput(wlSymbol))}
                />
              </div>
              {wlErr && <div className="notice">{wlErr}</div>}
              <button type="button" className="btn btn-primary btn-full" onClick={handleAddWatchlist}>
                <Plus size={13} />
                Add to Watchlist
              </button>
            </>
          )}

          {activeTab === 'history' && (
            <>
              <div className="panel-title">Saved Runs</div>
              <p className="muted-copy">Forecasts executed while signed in are recorded automatically.</p>
              <button type="button" className="btn btn-ghost btn-full" onClick={() => void loadHistory()}>
                <RefreshCw size={13} />
                Refresh List
              </button>
            </>
          )}

          {activeTab === 'account' && (
            <>
              <div className="panel-title">Session &amp; Access</div>
              <p className="muted-copy">Signed-in users unlock Watchlists, Forecast History, Assistant Q&amp;A, and longer horizons.</p>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)' }}>{todayLabel}</span>
            </>
          )}
        </aside>

        <div className="sidebar-resizer" onPointerDown={startResize} />

        <main className="main-stage">
          {activeTab === 'forecast' && (
            <>
              {forecastState === 'empty' && (
                <div className="state-box">
                  <h2>Volatility &amp; Price-Range Engine</h2>
                  <p>Select a ticker and horizon on the left to compute its HAR volatility forecast and calibrated 80% / 95% cones.</p>
                  <div className="spec-strip">
                    <span>Garman-Klass + Gap Variance</span>
                    <span>HAR(1, 5, 22)</span>
                    <span>Calibrated 80% / 95% Cones</span>
                  </div>
                </div>
              )}

              {forecastState === 'loading' && (
                <div className="state-box">
                  <div className="spinner" />
                  <h2>Computing volatility cone…</h2>
                  <p>Fetching daily OHLC history and fitting HAR regressions for <strong>{loadingSymbol}</strong>.</p>
                </div>
              )}

              {forecastState === 'results' && prediction && (
                <div className="results-stack">
                  <div className="res-header">
                    <div>
                      <div className="res-symbol">{prediction.symbol}</div>
                      <div className="res-source">{prediction.data_source}</div>
                    </div>
                    <div className="res-price-wrap">
                      <div className="kpi-label" style={{ marginBottom: 2 }}>Last Close</div>
                      <div className="res-price">${prediction.last_close.toFixed(2)}</div>
                    </div>
                  </div>

                  <div className="kpi-grid">
                    <div className="kpi-card">
                      <div className="kpi-label">1-Day Expected Move</div>
                      <div className="kpi-val">±{prediction.daily_vol_pct.toFixed(2)}%</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">80% range · day {prediction.predicted_dates.length}</div>
                      <div className="kpi-val">
                        {fmtMoney(prediction.predicted_price_low[prediction.predicted_dates.length - 1])} –{' '}
                        {fmtMoney(prediction.predicted_price_high[prediction.predicted_dates.length - 1])}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">95% range · day {prediction.predicted_dates.length}</div>
                      <div className="kpi-val">
                        {fmtMoney(prediction.predicted_price_low_95[prediction.predicted_dates.length - 1])} –{' '}
                        {fmtMoney(prediction.predicted_price_high_95[prediction.predicted_dates.length - 1])}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">Center Line</div>
                      <div className="kpi-val">Last Close (0% drift)</div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-head">
                      <h3>Calibrated Price Cone</h3>
                      <div className="legend">
                        <span><i style={{ background: 'rgba(15,81,50,0.22)' }} />80% band</span>
                        <span><i style={{ background: 'rgba(15,81,50,0.09)' }} />95% band</span>
                      </div>
                    </div>
                    <ConeChart
                      lastClose={prediction.last_close}
                      lows={prediction.predicted_price_low}
                      highs={prediction.predicted_price_high}
                      lows95={prediction.predicted_price_low_95}
                      highs95={prediction.predicted_price_high_95}
                      dates={prediction.predicted_dates}
                    />
                  </div>

                  <div className="card">
                    <div className="card-head">
                      <h3>{prediction.predicted_dates.length}-day price range for {prediction.symbol}</h3>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="data-tbl">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Date</th>
                            <th>Day</th>
                            <th>1σ Move</th>
                            <th>80% Low</th>
                            <th>80% High</th>
                            <th>95% Low</th>
                            <th>95% High</th>
                          </tr>
                        </thead>
                        <tbody>
                          {prediction.predicted_dates.map((dt, i) => {
                            const d = new Date(`${dt}T12:00:00`);
                            const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                            return (
                              <tr key={dt}>
                                <td className="tbl-num">{String(i + 1).padStart(2, '0')}</td>
                                <td>{label}</td>
                                <td className="tbl-day">{DAYS[d.getDay()]}</td>
                                <td>±{Number(prediction.expected_move_pct[i]).toFixed(2)}%</td>
                                <td>{fmtMoney(prediction.predicted_price_low[i])}</td>
                                <td>{fmtMoney(prediction.predicted_price_high[i])}</td>
                                <td>{fmtMoney(prediction.predicted_price_low_95[i])}</td>
                                <td>{fmtMoney(prediction.predicted_price_high_95[i])}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'watchlist' && (
            <>
              <div className="page-head">
                <h2>Watchlist</h2>
                <p>Track core tickers and jump directly into a HAR forecast.</p>
              </div>
              {watchlistMsg ? (
                <div className="notice notice-muted">{watchlistMsg}</div>
              ) : !watchlist.length ? (
                <div className="card">
                  <p className="muted-copy">Your watchlist is empty. Add a symbol from the left rail.</p>
                </div>
              ) : (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <table className="data-tbl">
                    <thead>
                      <tr><th>Symbol</th><th>Added</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
                    </thead>
                    <tbody>
                      {watchlist.map((row) => (
                        <tr key={row.id}>
                          <td className="sym-cell">{row.symbol}</td>
                          <td>{row.added_at ? new Date(row.added_at).toLocaleString() : '—'}</td>
                          <td style={{ textAlign: 'right', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                onTabChange('forecast');
                                void runForecast(row.symbol);
                              }}
                            >
                              Forecast
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void handleRemoveWatchlist(row.symbol)}
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === 'history' && (
            <>
              <div className="page-head">
                <h2>Forecast History</h2>
                <p>Audit log of volatility runs executed while authenticated.</p>
              </div>
              {historyMsg ? (
                <div className="notice notice-muted">{historyMsg}</div>
              ) : !historyItems.length ? (
                <div className="card">
                  <p className="muted-copy">No saved forecasts yet. Run one from the Forecast tab while signed in.</p>
                </div>
              ) : (
                <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <table className="data-tbl">
                    <thead>
                      <tr><th>Run Time</th><th>Symbol</th><th>Horizon</th><th>Last Close</th><th>Naive 1d MAE</th></tr>
                    </thead>
                    <tbody>
                      {historyItems.map((row) => (
                        <tr key={row.id}>
                          <td>{row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</td>
                          <td className="sym-cell">{row.symbol}</td>
                          <td>{row.horizon}d</td>
                          <td>{row.last_close != null ? `$${Number(row.last_close).toFixed(2)}` : '—'}</td>
                          <td>{row.model_mae != null ? Number(row.model_mae).toFixed(3) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === 'account' && accessToken && profile && (
            <>
              <div className="page-head">
                <h2>Account</h2>
                <p>Manage your profile, password, session, and access tier.</p>
              </div>

              <div className="account-grid">
                <div className="card">
                  <div className="panel-title">Identity &amp; Tier</div>
                  <p style={{ fontFamily: 'var(--mono)', fontSize: 13, fontWeight: 500, marginBottom: 10 }}>
                    {profile.email || profile.id}
                  </p>
                  <div className="auth-row" style={{ marginBottom: 14 }}>
                    <span className="badge badge-accent">Tier · {profile.tier || 'free'}</span>
                    <span className="badge">{profile.email_verified ? 'Email · verified' : 'Email · unverified'}</span>
                    {!profile.email_verified && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={handleResendVerify}>
                        Resend verification
                      </button>
                    )}
                  </div>
                  {verifyMsg && <div className="notice notice-muted">{verifyMsg}</div>}

                  <div className="field" style={{ marginTop: 14 }}>
                    <label htmlFor="accDisplayName">Display name</label>
                    <input
                      id="accDisplayName"
                      className="input"
                      type="text"
                      maxLength={60}
                      placeholder="Your name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </div>
                  {profileMsg && <div className="notice notice-muted">{profileMsg}</div>}
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveProfile}>
                    Save profile
                  </button>

                  <p style={{ marginTop: 18, fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)' }}>
                    Issued: {sessionInfo.issuedAt ? new Date(sessionInfo.issuedAt).toLocaleString() : '—'} · Expires:{' '}
                    {sessionInfo.expiresAt ? new Date(sessionInfo.expiresAt).toLocaleString() : '—'}
                    {recoveryMode ? ' · Recovery session active' : ''}
                  </p>
                  <p style={{ marginTop: 8, fontSize: 12.5, color: 'var(--ink-2)' }}>
                    Runs today: {profile.forecasts_today ?? 0} / {profile.limits?.forecasts_per_day ?? '—'} (reset:{' '}
                    {profile.forecasts_today_reset || '—'}). Max horizon: {profile.limits?.max_horizon ?? '—'} trading days.
                  </p>

                  <div className="auth-row" style={{ marginTop: 18 }}>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleSignOut()}>
                      <LogOut size={13} />
                      Sign out
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleSignOut('global')}>
                      Sign out all devices
                    </button>
                  </div>
                </div>

                <div className="card">
                  <div className="panel-title">Security</div>
                  <div className="field">
                    <label htmlFor="accNewPassword">New password</label>
                    <input
                      id="accNewPassword"
                      className="input"
                      type="password"
                      minLength={8}
                      placeholder="Minimum 8 characters"
                      value={pw1}
                      onChange={(e) => setPw1(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="accConfirmPassword">Confirm new password</label>
                    <input
                      id="accConfirmPassword"
                      className="input"
                      type="password"
                      minLength={8}
                      placeholder="Repeat password"
                      value={pw2}
                      onChange={(e) => setPw2(e.target.value)}
                    />
                  </div>
                  {pwMsg && <div className="notice notice-muted">{pwMsg}</div>}
                  <button type="button" className="btn btn-ghost btn-sm" disabled={pwBusy} onClick={handleChangePassword}>
                    <Lock size={13} />
                    {pwBusy ? 'Updating…' : 'Update password'}
                  </button>
                </div>
              </div>

              {profile.tier === 'admin' && (
                <div className="card" style={{ marginTop: 20, maxWidth: 860 }}>
                  <div className="card-head">
                    <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Shield size={14} />
                      Admin Controls
                    </h3>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={loadAdminUsers}>
                      Refresh users
                    </button>
                  </div>
                  {adminMsg && <div className="notice notice-muted">{adminMsg}</div>}
                  {adminUsers.length > 0 && (
                    <table className="data-tbl">
                      <thead><tr><th>Email</th><th>Tier</th><th>Action</th></tr></thead>
                      <tbody>
                        {adminUsers.map((u) => (
                          <tr key={u.id}>
                            <td>{u.email || u.id}</td>
                            <td>
                              <select
                                className="input"
                                style={{ height: 30, fontSize: 12, padding: '0 8px' }}
                                value={adminTiers[u.id] || u.tier || 'free'}
                                onChange={(e) => setAdminTiers((prev) => ({ ...prev, [u.id]: e.target.value }))}
                              >
                                <option value="free">free</option>
                                <option value="pro">pro</option>
                                <option value="admin">admin</option>
                              </select>
                            </td>
                            <td>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void saveUserTier(u.id)}>
                                Save
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <footer className="app-footer">
        <span>MarketPulse · Built by Hari Patel</span>
        <span>HAR Volatility Engine · Stooq / Yahoo Finance</span>
      </footer>
    </section>
  );
}
