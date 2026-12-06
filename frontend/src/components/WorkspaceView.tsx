import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  Clock,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Trash2,
  User,
  X,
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
import { Markdown } from './Markdown';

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
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onUnauthorized: () => void;
  onProfileRefresh: () => Promise<void>;
  onProfileUpdate: (p: UserProfile) => void;
  onClearRecovery: () => void;
  onSignedOut: () => void;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const QUICK_TICKERS = ['SPY', 'AAPL', 'NVDA', 'MSFT', 'QQQ'];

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
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'bot'; text: string }[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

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

  const symbolInputRef = useRef<HTMLInputElement | null>(null);
  const marketStatus = useMemo(() => getMarketStatusLabel(), []);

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
    if (activeTab !== 'account' && !recoveryMode) setPwMsg('');
  }, [activeTab, recoveryMode]);

  // Cmd+K / '/' shortcut to focus ticker search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onTabChange('forecast');
        setTimeout(() => symbolInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTabChange]);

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
        // ignore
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

  async function handleChatSend(preset?: string) {
    const text = (preset ?? chatInput).trim();
    if (!text || chatBusy) return;
    setChatInput('');
    setChatMessages((m) => [...m, { role: 'user', text }]);
    if (!accessToken && !bootstrap.chat?.allow_public) {
      setChatMessages((m) => [...m, { role: 'bot', text: 'Sign in to use the assistant. It’s free.' }]);
      return;
    }
    setChatBusy(true);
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
      setChatMessages((m) => [...m, { role: 'bot', text: j.reply || '(empty reply)' }]);
    } catch (e) {
      const err = e as Error;
      const msg = err.name === 'AbortError' ? 'Request timed out after 25s. Try a shorter question.' : String(err.message || err);
      setChatMessages((m) => [...m, { role: 'bot', text: msg }]);
    } finally {
      clearTimeout(timer);
      setChatBusy(false);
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

  const tierLabel = accessToken && profile ? String(profile.tier || 'free') : 'guest';
  const fmtMoney = (v: number) => `$${Number(v).toFixed(2)}`;
  const displayLabel = profile?.display_name || profile?.email?.split('@')[0] || 'Account';
  const initials = displayLabel.slice(0, 2).toUpperCase();
  const lastIdx = prediction ? prediction.predicted_dates.length - 1 : 0;
  const runsUsed = profile?.forecasts_today ?? 0;
  const runsMax = profile?.limits?.forecasts_per_day ?? 0;

  const NAV: { id: WorkspaceTab; label: string; icon: typeof Activity; locked: boolean }[] = [
    { id: 'forecast', label: 'Forecast', icon: Activity, locked: false },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark, locked: !accessToken },
    { id: 'history', label: 'History', icon: Clock, locked: !accessToken },
    { id: 'account', label: 'Account', icon: User, locked: !accessToken },
  ];
  const pageTitle = NAV.find((n) => n.id === activeTab)?.label ?? 'Forecast';

  const lockedState = (icon: React.ReactNode, title: string, body: string) => (
    <div className="card empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" onClick={() => onOpenAuth('signup')}>Create free account</button>
        <button type="button" className="btn btn-secondary" onClick={() => onOpenAuth('signin')}>Sign in</button>
      </div>
    </div>
  );

  const SUGGESTIONS = [
    `What is ${symbol || 'AAPL'}'s 5-day 80% range?`,
    'Is NVDA more volatile than SPY right now?',
    'Explain what a 95% range means.',
  ];

  return (
    <section className={`view ws${assistantOpen ? ' with-assistant' : ''}`}>
      <aside className="sidebar">
        <button type="button" className="brand" onClick={onOpenLanding} title="Back to home">
          <span className="brand-mark"><Activity size={16} /></span>
          <span>MarketPulse</span>
        </button>
        <div className="nav-section">Workspace</div>
        {NAV.map(({ id, label, icon: Icon, locked }) => (
          <button
            key={id}
            type="button"
            className={`nav-item${activeTab === id ? ' active' : ''}`}
            onClick={() => (id === 'account' && locked ? onOpenAuth('signin') : onTabChange(id))}
          >
            <Icon size={16} />
            {label}
            {locked && <Lock size={12} className="lock" />}
          </button>
        ))}
        <div className="nav-section">Tools</div>
        <button type="button" className={`nav-item${assistantOpen ? ' active' : ''}`} onClick={() => setAssistantOpen((o) => !o)}>
          <Sparkles size={16} />
          Assistant
        </button>

        <div className="sidebar-foot">
          {accessToken && profile ? (
            <button type="button" className="user-chip" onClick={() => onTabChange('account')}>
              <div className="avatar">{initials}</div>
              <div className="user-chip-text">
                <div>{displayLabel}</div>
                <span>{tierLabel} plan</span>
              </div>
            </button>
          ) : (
            <div className="guest-card">
              <p>You’re browsing as a guest. Sign up to save watchlists and forecast up to 14 days ahead.</p>
              <button type="button" className="btn btn-primary btn-sm btn-full" onClick={() => onOpenAuth('signup')}>Create free account</button>
              <button type="button" className="btn btn-ghost btn-sm btn-full" style={{ marginTop: 4 }} onClick={() => onOpenAuth('signin')}>Sign in</button>
            </div>
          )}
        </div>
      </aside>

      <div className="ws-main">
        <header className="topbar">
          <h1>{pageTitle}</h1>
          <div className="topbar-right">
            <span className="badge"><span className="dot" style={{ color: marketStatus === 'US Regular Session' ? 'var(--green)' : 'var(--ink-3)' }} />{marketStatus}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAssistantOpen((o) => !o)}>
              <Sparkles size={14} /> Ask AI
            </button>
          </div>
        </header>

        <div className="ws-content" key={activeTab}>
          {activeTab === 'forecast' && (
            <>
              {quotes.length > 0 && (
                <div className="tape">
                  {quotes.map((q) => {
                    const up = q.change >= 0;
                    return (
                      <button type="button" className="tape-item" key={q.symbol} onClick={() => void runForecast(q.symbol)} title={`Forecast ${q.symbol}`}>
                        <strong>{q.symbol}</strong>
                        <span className="num">{q.price.toFixed(2)}</span>
                        <span className={`num ${up ? 'up' : 'dn'}`}>{up ? '+' : ''}{q.change_pct.toFixed(2)}%</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="card query-card">
                <div className="query-field">
                  <label className="label" htmlFor="tickerInput">Ticker</label>
                  <div className="ticker-input">
                    <input
                      id="tickerInput"
                      ref={symbolInputRef}
                      className="input input-mono"
                      type="text"
                      maxLength={10}
                      placeholder="AAPL"
                      value={symbol}
                      onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                      onBlur={() => setSymbol(normalizeTickerInput(symbol))}
                      onKeyDown={(e) => { if (e.key === 'Enter') void runForecast(); }}
                    />
                    <span className="kbd">⌘K</span>
                  </div>
                </div>
                <div className="query-field">
                  <span className="label">Popular</span>
                  <div className="chips">
                    {QUICK_TICKERS.map((q) => (
                      <button key={q} type="button" className={`chip${symbol === q ? ' active' : ''}`} onClick={() => void runForecast(q)}>{q}</button>
                    ))}
                  </div>
                </div>
                <div className="query-field horizon">
                  <div className="horizon-head">
                    <label className="label" htmlFor="horizonRange">Horizon</label>
                    <span><strong>{horizon} trading days</strong> <span className="subtle">/ max {maxHorizon}</span></span>
                  </div>
                  <input id="horizonRange" type="range" min={1} max={maxHorizon} value={horizon} onChange={(e) => setHorizon(parseInt(e.target.value, 10))} />
                </div>
                <button type="button" className="btn btn-primary" disabled={forecastState === 'loading'} onClick={() => void runForecast()}>
                  <Play size={14} />
                  {forecastState === 'loading' ? 'Running…' : 'Run forecast'}
                </button>
              </div>

              {forecastError && <div className="notice">{forecastError}</div>}

              {forecastState === 'empty' && (
                <div className="card empty">
                  <div className="empty-icon"><Activity size={22} /></div>
                  <h3>Run your first forecast</h3>
                  <p>Enter a ticker above, or pick a popular one, to see its calibrated price range over the coming days.</p>
                  <button type="button" className="btn btn-primary" onClick={() => void runForecast(symbol || 'AAPL')}>
                    Forecast {symbol || 'AAPL'}
                  </button>
                </div>
              )}

              {forecastState === 'loading' && (
                <div className="card empty">
                  <div className="spinner" />
                  <h3>Forecasting {loadingSymbol}…</h3>
                  <p>Fetching 10 years of daily prices and fitting the volatility model.</p>
                </div>
              )}

              {forecastState === 'results' && prediction && (
                <div className="stack">
                  <div className="result-head">
                    <div>
                      <div className="sym">{prediction.symbol}</div>
                      <div className="label">{prediction.data_source} · {prediction.model}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="label">Last close</div>
                      <div className="price">${prediction.last_close.toFixed(2)}</div>
                    </div>
                  </div>

                  <div className="kpi-grid" style={{ marginBottom: 0 }}>
                    <div className="card kpi">
                      <div className="label">Typical daily move</div>
                      <div className="kpi-val" style={{ color: 'var(--accent)' }}>±{prediction.daily_vol_pct.toFixed(2)}%</div>
                    </div>
                    <div className="card kpi">
                      <div className="label">80% range on day {lastIdx + 1}</div>
                      <div className="kpi-val">{fmtMoney(prediction.predicted_price_low[lastIdx])} – {fmtMoney(prediction.predicted_price_high[lastIdx])}</div>
                    </div>
                    <div className="card kpi">
                      <div className="label">95% range on day {lastIdx + 1}</div>
                      <div className="kpi-val">{fmtMoney(prediction.predicted_price_low_95[lastIdx])} – {fmtMoney(prediction.predicted_price_high_95[lastIdx])}</div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-head">
                      <h3>Price cone</h3>
                      <div className="legend">
                        <span><i className="swatch" style={{ background: '#a5b4fc' }} />80% range</span>
                        <span><i className="swatch" style={{ background: '#e0e7ff' }} />95% range</span>
                      </div>
                    </div>
                    <ConeChart
                      lastClose={prediction.last_close}
                      lows={prediction.predicted_price_low}
                      highs={prediction.predicted_price_high}
                      lows95={prediction.predicted_price_low_95}
                      highs95={prediction.predicted_price_high_95}
                      dates={prediction.predicted_dates}
                      moves={prediction.expected_move_pct}
                    />
                  </div>

                  <div className="card card-flush">
                    <div className="card-head" style={{ padding: '16px 20px 0' }}>
                      <h3>Day-by-day ranges</h3>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="data-tbl">
                        <thead>
                          <tr><th>#</th><th>Date</th><th>Typical move</th><th>80% low</th><th>80% high</th><th>95% low</th><th>95% high</th></tr>
                        </thead>
                        <tbody>
                          {prediction.predicted_dates.map((dt, i) => {
                            const d = new Date(`${dt}T12:00:00`);
                            return (
                              <tr key={dt}>
                                <td className="subtle">{i + 1}</td>
                                <td>{DAYS[d.getDay()]}, {d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                                <td className="num" style={{ color: 'var(--accent)' }}>±{Number(prediction.expected_move_pct[i]).toFixed(2)}%</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_low[i])}</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_high[i])}</td>
                                <td className="num muted">{fmtMoney(prediction.predicted_price_low_95[i])}</td>
                                <td className="num muted">{fmtMoney(prediction.predicted_price_high_95[i])}</td>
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
            !accessToken ? lockedState(<Bookmark size={22} />, 'Save tickers to a watchlist', 'Create a free account to keep a list of stocks and forecast any of them in one click.') : (
              <>
                <div className="page-head">
                  <p>Your saved tickers. Click Forecast to jump straight to a range.</p>
                  <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void handleAddWatchlist(); }}>
                    <input className="input input-mono" style={{ width: 130 }} type="text" maxLength={10} placeholder="NVDA"
                      value={wlSymbol} onChange={(e) => setWlSymbol(e.target.value.toUpperCase())} />
                    <button type="submit" className="btn btn-primary"><Plus size={14} /> Add</button>
                  </form>
                </div>
                {wlErr && <div className="notice">{wlErr}</div>}
                {watchlistMsg ? (
                  <div className="notice">{watchlistMsg}</div>
                ) : !watchlist.length ? (
                  <div className="card empty">
                    <div className="empty-icon"><Bookmark size={22} /></div>
                    <h3>Your watchlist is empty</h3>
                    <p>Add a ticker above to start tracking it.</p>
                  </div>
                ) : (
                  <div className="card card-flush">
                    <table className="data-tbl">
                      <thead><tr><th>Symbol</th><th>Added</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
                      <tbody>
                        {watchlist.map((row) => (
                          <tr key={row.id}>
                            <td style={{ fontWeight: 600 }} className="mono">{row.symbol}</td>
                            <td className="muted">{row.added_at ? new Date(row.added_at).toLocaleDateString() : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 8 }}>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { onTabChange('forecast'); void runForecast(row.symbol); }}>Forecast</button>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleRemoveWatchlist(row.symbol)} title="Remove"><Trash2 size={14} /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )
          )}

          {activeTab === 'history' && (
            !accessToken ? lockedState(<Clock size={22} />, 'Keep a history of your forecasts', 'Signed-in users get an automatic log of every forecast they run.') : (
              <>
                <div className="page-head">
                  <p>Every forecast you’ve run while signed in.</p>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadHistory()}><RefreshCw size={14} /> Refresh</button>
                </div>
                {historyMsg ? (
                  <div className="notice">{historyMsg}</div>
                ) : !historyItems.length ? (
                  <div className="card empty">
                    <div className="empty-icon"><Clock size={22} /></div>
                    <h3>No forecasts yet</h3>
                    <p>Run a forecast and it will show up here.</p>
                    <button type="button" className="btn btn-primary" onClick={() => onTabChange('forecast')}>Go to Forecast</button>
                  </div>
                ) : (
                  <div className="card card-flush">
                    <table className="data-tbl">
                      <thead><tr><th>When</th><th>Symbol</th><th>Horizon</th><th>Last close</th><th></th></tr></thead>
                      <tbody>
                        {historyItems.map((row) => (
                          <tr key={row.id}>
                            <td className="muted">{row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</td>
                            <td style={{ fontWeight: 600 }} className="mono">{row.symbol}</td>
                            <td>{row.horizon} days</td>
                            <td className="num">{row.last_close != null ? fmtMoney(row.last_close) : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onTabChange('forecast'); void runForecast(row.symbol); }}>Run again</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )
          )}

          {activeTab === 'account' && accessToken && profile && (
            <>
              {recoveryMode && <div className="notice notice-info">{recoveryBanner || 'Set a new password below.'}</div>}
              <div className="account-grid">
                <div className="card">
                  <div className="card-head"><h3>Profile</h3><span className="badge badge-accent" style={{ textTransform: 'capitalize' }}>{tierLabel} plan</span></div>
                  <div className="field">
                    <label>Email</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span>{profile.email || profile.id}</span>
                      {profile.email_verified
                        ? <span className="badge badge-green">Verified</span>
                        : <button type="button" className="link" onClick={handleResendVerify}>Resend verification</button>}
                    </div>
                  </div>
                  {verifyMsg && <div className="notice notice-info">{verifyMsg}</div>}
                  <div className="field">
                    <label htmlFor="accDisplayName">Display name</label>
                    <input id="accDisplayName" className="input" type="text" maxLength={60} placeholder="Your name"
                      value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                  </div>
                  {profileMsg && <div className="notice notice-success">{profileMsg}</div>}
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveProfile}>Save changes</button>
                </div>

                <div className="card">
                  <div className="card-head"><h3>Usage</h3></div>
                  <div className="label">Forecasts today</div>
                  <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{runsUsed} <span className="subtle" style={{ fontSize: 14 }}>/ {runsMax || '—'}</span></div>
                  <div className="meter"><div style={{ width: `${runsMax ? Math.min(100, (runsUsed / runsMax) * 100) : 0}%` }} /></div>
                  <div style={{ marginTop: 16 }}>
                    <div className="kv"><span>Max horizon</span><span>{profile.limits?.max_horizon ?? '—'} trading days</span></div>
                    <div className="kv"><span>Resets</span><span>{profile.forecasts_today_reset || '—'}</span></div>
                    <div className="kv"><span>Session expires</span><span>{sessionInfo.expiresAt ? new Date(sessionInfo.expiresAt).toLocaleString() : '—'}</span></div>
                  </div>
                </div>

                <div className="card">
                  <div className="card-head"><h3>Password</h3></div>
                  <div className="field">
                    <label htmlFor="accNewPassword">New password</label>
                    <input id="accNewPassword" className="input" type="password" minLength={8} placeholder="At least 8 characters"
                      value={pw1} onChange={(e) => setPw1(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="accConfirmPassword">Confirm new password</label>
                    <input id="accConfirmPassword" className="input" type="password" minLength={8} placeholder="Repeat password"
                      value={pw2} onChange={(e) => setPw2(e.target.value)} />
                  </div>
                  {pwMsg && <div className={`notice ${pwMsg === 'Password updated.' ? 'notice-success' : 'notice-info'}`}>{pwMsg}</div>}
                  <button type="button" className="btn btn-secondary btn-sm" disabled={pwBusy} onClick={handleChangePassword}>
                    <Lock size={14} /> {pwBusy ? 'Updating…' : 'Update password'}
                  </button>
                </div>

                <div className="card">
                  <div className="card-head"><h3>Sessions</h3></div>
                  <p className="muted" style={{ marginBottom: 16 }}>Sign out of this browser, or everywhere you’re signed in.</p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleSignOut()}><LogOut size={14} /> Sign out</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleSignOut('global')}>Sign out all devices</button>
                  </div>
                </div>
              </div>

              {profile.tier === 'admin' && (
                <div className="card" style={{ marginTop: 16 }}>
                  <div className="card-head">
                    <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Shield size={16} color="var(--accent)" /> Admin · user tiers</h3>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={loadAdminUsers}><RefreshCw size={14} /> Load users</button>
                  </div>
                  {adminMsg && <div className="notice notice-info">{adminMsg}</div>}
                  {adminUsers.length > 0 && (
                    <table className="data-tbl">
                      <thead><tr><th>Email</th><th>Tier</th><th></th></tr></thead>
                      <tbody>
                        {adminUsers.map((u) => (
                          <tr key={u.id}>
                            <td>{u.email || u.id}</td>
                            <td>
                              <select className="input" style={{ height: 32, width: 110, fontSize: 13 }}
                                value={adminTiers[u.id] || u.tier || 'free'}
                                onChange={(e) => setAdminTiers((prev) => ({ ...prev, [u.id]: e.target.value }))}>
                                <option value="free">free</option>
                                <option value="pro">pro</option>
                                <option value="admin">admin</option>
                              </select>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void saveUserTier(u.id)}>Save</button>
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
        </div>
      </div>

      {assistantOpen && (
        <aside className="assistant">
          <div className="assistant-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Sparkles size={16} color="var(--accent)" /> Assistant</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssistantOpen(false)} aria-label="Close assistant"><X size={16} /></button>
          </div>
          <div className="assistant-body">
            {!chatMessages.length ? (
              <>
                <p className="muted">Ask about expected moves, volatility, or price ranges for any US ticker.</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((q) => (
                    <button key={q} type="button" className="suggestion" onClick={() => void handleChatSend(q)}>{q}</button>
                  ))}
                </div>
              </>
            ) : (
              chatMessages.map((m, i) => (
                <div key={i} className={`msg ${m.role === 'user' ? 'msg-user' : 'msg-bot'}`}>
                  {m.role === 'bot' ? <Markdown text={m.text} /> : m.text}
                </div>
              ))
            )}
            {chatBusy && <div className="msg msg-bot subtle">Thinking…</div>}
          </div>
          <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); void handleChatSend(); }}>
            <textarea
              placeholder="Ask anything…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleChatSend(); } }}
            />
            <button type="submit" className="btn btn-primary" disabled={chatBusy || !chatInput.trim()} aria-label="Send"><Send size={15} /></button>
          </form>
        </aside>
      )}
    </section>
  );
}
