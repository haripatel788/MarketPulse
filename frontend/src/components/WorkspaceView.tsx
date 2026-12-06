import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  Bookmark,
  Clock,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings as SettingsIcon,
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
import { BrandMark, EmptyArt, ThemeToggle } from './ui';
import { CountUp } from '../motion';
import type { ThemePref } from '../theme';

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
  themePref: ThemePref;
  theme: 'dark' | 'light';
  onTheme: (next: ThemePref, origin?: { x: number; y: number }) => void;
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
  themePref,
  theme,
  onTheme,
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
  const [wlToast, setWlToast] = useState('');
  const [watchlistLoaded, setWatchlistLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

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
  const chatBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chatBodyRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [chatMessages, chatBusy]);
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
    setWatchlistLoaded(true);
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
    setHistoryLoaded(true);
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
    const err = await postWatchlist(sym);
    if (err) {
      setWlErr(err);
      return;
    }
    setWlSymbol('');
    void loadWatchlist();
  }

  async function postWatchlist(sym: string): Promise<string | null> {
    const r = await apiFetch('/api/watchlist', accessToken, onUnauthorized, {
      method: 'POST',
      body: JSON.stringify({ symbol: sym }),
    });
    const j = await r.json().catch(() => null);
    return r.ok ? null : formatApiError(j, r.status);
  }

  async function addSymbolToWatchlist(sym: string) {
    const err = await postWatchlist(sym);
    setWlSymbol('');
    setWlToast(err || `${sym} saved to your watchlist.`);
    setTimeout(() => setWlToast(''), 2600);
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
    { id: 'settings', label: 'Settings', icon: SettingsIcon, locked: false },
  ];
  const navIndex = NAV.findIndex((n) => n.id === activeTab);
  const pageTitle = NAV[navIndex]?.label ?? 'Forecast';

  const lockedState = (title: string, body: string) => (
    <div className="card empty page">
      <EmptyArt />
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
  const fillPct = maxHorizon > 1 ? ((horizon - 1) / (maxHorizon - 1)) * 100 : 100;
  const cssVars = (v: Record<string, string | number>) => v as React.CSSProperties;

  return (
    <section className={`view ws${assistantOpen ? ' with-assistant' : ''}`}>
      <aside className="sidebar">
        <button type="button" className="brand" onClick={onOpenLanding} title="Back to home">
          <BrandMark />
          <span>MarketPulse</span>
        </button>
        <div className="nav-group">
          <span className="nav-pill" style={{ transform: `translateY(${navIndex * 38}px)`, opacity: navIndex >= 0 ? 1 : 0 }} />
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
        </div>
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
              <strong>Browsing as a guest</strong>
              <p>Sign up free to save watchlists and forecast up to 14 days ahead.</p>
              <button type="button" className="btn btn-primary btn-sm btn-full" onClick={() => onOpenAuth('signup')}>Create free account</button>
              <button type="button" className="btn btn-ghost btn-sm btn-full" style={{ marginTop: 4 }} onClick={() => onOpenAuth('signin')}>Sign in</button>
            </div>
          )}
        </div>
      </aside>

      <div className="ws-main">
        <header className="topbar">
          <h1 key={pageTitle}>{pageTitle}</h1>
          <div className="topbar-right">
            <span className="badge">
              <span className={`dot${marketStatus === 'US Regular Session' ? ' live' : ''}`} style={{ color: marketStatus === 'US Regular Session' ? 'var(--green)' : 'var(--ink-3)' }} />
              {marketStatus}
            </span>
            <ThemeToggle resolved={theme} onChange={onTheme} />
            <button type="button" className={`btn btn-sm ${assistantOpen ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAssistantOpen((o) => !o)}>
              <Sparkles size={14} /> Ask AI
            </button>
          </div>
        </header>

        <div className="ws-content">
          {activeTab === 'forecast' && (
            <div className="page" key="forecast">
              {quotes.length > 0 && (
                <div className="tape stagger">
                  {quotes.map((q, i) => {
                    const up = q.change >= 0;
                    return (
                      <button type="button" className="tape-item" key={q.symbol} style={cssVars({ '--i': i })} onClick={() => void runForecast(q.symbol)} title={`Forecast ${q.symbol}`}>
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
                    <span><strong className="mono">{horizon}d</strong> <span className="subtle">of {maxHorizon}</span></span>
                  </div>
                  <input id="horizonRange" type="range" min={1} max={maxHorizon} value={horizon} style={cssVars({ '--fill': `${fillPct}%` })} onChange={(e) => setHorizon(parseInt(e.target.value, 10))} />
                </div>
                <button type="button" className={`btn btn-primary${forecastState === 'loading' ? ' btn-loading' : ''}`} disabled={forecastState === 'loading'} onClick={() => void runForecast()}>
                  {forecastState !== 'loading' && <Play size={14} />}
                  {forecastState === 'loading' ? 'Running' : 'Run forecast'}
                </button>
              </div>

              {forecastError && <div className="notice" key={forecastError}>{forecastError}</div>}

              {forecastState === 'empty' && (
                <div className="card empty page">
                  <EmptyArt />
                  <h3>Pick a ticker to see its range</h3>
                  <p>Type any US stock or ETF above, or tap a popular one. You’ll get the 80% and 95% range for every day out to your horizon.</p>
                  <button type="button" className="btn btn-primary" onClick={() => void runForecast(symbol || 'AAPL')}>
                    Forecast {symbol || 'AAPL'} <ArrowRight size={14} className="arrow" />
                  </button>
                </div>
              )}

              {forecastState === 'loading' && (
                <div className="stack page" aria-busy="true" aria-label={`Forecasting ${loadingSymbol}`}>
                  <div className="result-head">
                    <div><div className="skeleton" style={{ width: 120, height: 38 }} /><div className="skeleton" style={{ width: 200, height: 12, marginTop: 10 }} /></div>
                    <div className="skeleton" style={{ width: 150, height: 34 }} />
                  </div>
                  <div className="kpi-grid">{[0, 1, 2].map((i) => <div key={i} className="card kpi"><div className="skeleton" style={{ width: '50%', height: 12 }} /><div className="skeleton" style={{ width: '80%', height: 22, marginTop: 12 }} /></div>)}</div>
                  <div className="card"><div className="skeleton" style={{ height: 260 }} /></div>
                  <p className="subtle" style={{ textAlign: 'center' }}>Fitting the volatility model for <strong className="mono">{loadingSymbol}</strong>…</p>
                </div>
              )}

              {forecastState === 'results' && prediction && (
                <div className="stack stagger" key={`${prediction.symbol}-${prediction.predicted_dates.length}-${prediction.last_close}`}>
                  <div className="result-head" style={cssVars({ '--i': 0 })}>
                    <div>
                      <div className="sym">{prediction.symbol}</div>
                      <div className="label" style={{ marginTop: 8 }}>{prediction.data_source} · {prediction.model}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="label">Last close</div>
                      <div className="price"><CountUp to={prediction.last_close} decimals={2} prefix="$" duration={900} /></div>
                    </div>
                  </div>

                  <div className="kpi-grid" style={cssVars({ '--i': 1 })}>
                    <div className="card kpi">
                      <div className="label">Typical daily move</div>
                      <div className="kpi-val accent">±<CountUp to={prediction.daily_vol_pct} decimals={2} suffix="%" duration={1000} /></div>
                      <div className="kpi-bar"><span style={{ left: `${50 - Math.min(48, prediction.daily_vol_pct * 8)}%`, right: `${50 - Math.min(48, prediction.daily_vol_pct * 8)}%` }} /></div>
                    </div>
                    <div className="card kpi">
                      <div className="label">80% range on day {lastIdx + 1}</div>
                      <div className="kpi-val">{fmtMoney(prediction.predicted_price_low[lastIdx])} – {fmtMoney(prediction.predicted_price_high[lastIdx])}</div>
                      <div className="kpi-bar"><span style={{ left: '22%', right: '22%' }} /></div>
                    </div>
                    <div className="card kpi">
                      <div className="label">95% range on day {lastIdx + 1}</div>
                      <div className="kpi-val">{fmtMoney(prediction.predicted_price_low_95[lastIdx])} – {fmtMoney(prediction.predicted_price_high_95[lastIdx])}</div>
                      <div className="kpi-bar"><span style={{ left: '8%', right: '8%' }} /></div>
                    </div>
                  </div>

                  <div className="card" style={cssVars({ '--i': 2 })}>
                    <div className="card-head">
                      <h3>Price cone</h3>
                      <div className="legend">
                        <span><i className="swatch" style={{ background: 'var(--cone-80)' }} />80% range</span>
                        <span><i className="swatch" style={{ background: 'var(--cone-95)', boxShadow: 'inset 0 0 0 1px var(--border-strong)' }} />95% range</span>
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

                  <div className="card card-flush" style={cssVars({ '--i': 3 })}>
                    <div className="card-head" style={{ padding: '18px 20px 2px' }}>
                      <h3>Day by day</h3>
                      {accessToken && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWlSymbol(prediction.symbol); void addSymbolToWatchlist(prediction.symbol); }}>
                          <Bookmark size={14} /> Save to watchlist
                        </button>
                      )}
                    </div>
                    {wlToast && <div className="notice notice-success" style={{ margin: '8px 20px 0' }} key={wlToast}>{wlToast}</div>}
                    <div style={{ overflowX: 'auto' }}>
                      <table className="data-tbl">
                        <thead>
                          <tr><th>#</th><th>Date</th><th>Typical move</th><th>80% low</th><th>80% high</th><th>95% low</th><th>95% high</th></tr>
                        </thead>
                        <tbody>
                          {prediction.predicted_dates.map((dt, i) => {
                            const d = new Date(`${dt}T12:00:00`);
                            return (
                              <tr key={dt} style={cssVars({ '--i': i + 6 })}>
                                <td className="subtle">{i + 1}</td>
                                <td>{DAYS[d.getDay()]}, {d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                                <td className="num accent">±{Number(prediction.expected_move_pct[i]).toFixed(2)}%</td>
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
            </div>
          )}

          {activeTab === 'watchlist' && (
            !accessToken ? lockedState('Keep the tickers you care about close', 'Create a free account to save a watchlist and forecast any of it in one click.') : (
              <div className="page" key="watchlist">
                <div className="page-head">
                  <p>Your saved tickers. Forecast any of them in one click.</p>
                  <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void handleAddWatchlist(); }}>
                    <input className={`input input-mono${wlErr ? ' shake' : ''}`} key={wlErr} style={{ width: 130 }} type="text" maxLength={10} placeholder="NVDA"
                      value={wlSymbol} onChange={(e) => setWlSymbol(e.target.value.toUpperCase())} aria-label="Ticker to add" />
                    <button type="submit" className="btn btn-primary"><Plus size={14} /> Add</button>
                  </form>
                </div>
                {wlErr && <div className="notice" key={`e${wlErr}`}>{wlErr}</div>}
                {watchlistMsg ? (
                  <div className="notice">{watchlistMsg}</div>
                ) : !watchlistLoaded ? (
                  <div className="card card-flush">{[0, 1, 2].map((i) => <div key={i} style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}><div className="skeleton" style={{ height: 16, width: `${60 - i * 12}%` }} /></div>)}</div>
                ) : !watchlist.length ? (
                  <div className="card empty">
                    <EmptyArt />
                    <h3>Nothing saved yet</h3>
                    <p>Add a ticker above, or save one straight from a forecast.</p>
                  </div>
                ) : (
                  <div className="card card-flush">
                    <table className="data-tbl">
                      <thead><tr><th>Symbol</th><th>Added</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
                      <tbody>
                        {watchlist.map((row, i) => (
                          <tr key={row.id} style={cssVars({ '--i': i })}>
                            <td style={{ fontWeight: 600 }} className="mono">{row.symbol}</td>
                            <td className="muted">{row.added_at ? new Date(row.added_at).toLocaleDateString() : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { onTabChange('forecast'); void runForecast(row.symbol); }}>Forecast <ArrowRight size={13} className="arrow" /></button>
                                <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => void handleRemoveWatchlist(row.symbol)} title={`Remove ${row.symbol}`} aria-label={`Remove ${row.symbol}`}><Trash2 size={14} /></button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          )}

          {activeTab === 'history' && (
            !accessToken ? lockedState('Every forecast, logged for you', 'Signed-in users get an automatic history of every forecast they run.') : (
              <div className="page" key="history">
                <div className="page-head">
                  <p>Every forecast you’ve run while signed in.</p>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadHistory()}><RefreshCw size={14} /> Refresh</button>
                </div>
                {historyMsg ? (
                  <div className="notice">{historyMsg}</div>
                ) : !historyLoaded ? (
                  <div className="card card-flush">{[0, 1, 2, 3].map((i) => <div key={i} style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)' }}><div className="skeleton" style={{ height: 16, width: `${70 - i * 10}%` }} /></div>)}</div>
                ) : !historyItems.length ? (
                  <div className="card empty">
                    <EmptyArt />
                    <h3>No forecasts yet</h3>
                    <p>Run your first forecast and it will show up here automatically.</p>
                    <button type="button" className="btn btn-primary" onClick={() => onTabChange('forecast')}>Go to Forecast <ArrowRight size={14} className="arrow" /></button>
                  </div>
                ) : (
                  <div className="card card-flush">
                    <table className="data-tbl">
                      <thead><tr><th>When</th><th>Symbol</th><th>Horizon</th><th>Last close</th><th></th></tr></thead>
                      <tbody>
                        {historyItems.map((row, i) => (
                          <tr key={row.id} style={cssVars({ '--i': i })}>
                            <td className="muted">{row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</td>
                            <td style={{ fontWeight: 600 }} className="mono">{row.symbol}</td>
                            <td>{row.horizon} days</td>
                            <td className="num">{row.last_close != null ? fmtMoney(row.last_close) : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onTabChange('forecast'); void runForecast(row.symbol); }}>Run again <ArrowRight size={13} className="arrow" /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          )}

          {activeTab === 'account' && accessToken && profile && (
            <div className="page" key="account">
              {recoveryMode && <div className="notice notice-info">{recoveryBanner || 'Set a new password below.'}</div>}
              <div className="account-grid stagger">
                <div className="card" style={cssVars({ '--i': 0 })}>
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
                  {profileMsg && <div className={`notice ${profileMsg === 'Profile saved.' ? 'notice-success' : ''}`} key={profileMsg}>{profileMsg}</div>}
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveProfile}>Save changes</button>
                </div>

                <div className="card" style={cssVars({ '--i': 1 })}>
                  <div className="card-head"><h3>Usage today</h3></div>
                  <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.03em' }}><CountUp to={runsUsed} /> <span className="subtle" style={{ fontSize: 15, fontWeight: 400 }}>of {runsMax || '—'} forecasts</span></div>
                  <div className="meter"><div style={{ width: `${runsMax ? Math.min(100, (runsUsed / runsMax) * 100) : 0}%` }} /></div>
                  <div style={{ marginTop: 16 }}>
                    <div className="kv"><span>Max horizon</span><span>{profile.limits?.max_horizon ?? '—'} trading days</span></div>
                    <div className="kv"><span>Resets</span><span>{profile.forecasts_today_reset || '—'}</span></div>
                    <div className="kv"><span>Session expires</span><span>{sessionInfo.expiresAt ? new Date(sessionInfo.expiresAt).toLocaleString() : '—'}</span></div>
                  </div>
                </div>

                <div className="card" style={cssVars({ '--i': 2 })}>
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
                  {pwMsg && <div className={`notice ${pwMsg === 'Password updated.' ? 'notice-success' : 'notice-info'}`} key={pwMsg}>{pwMsg}</div>}
                  <button type="button" className={`btn btn-secondary btn-sm${pwBusy ? ' btn-loading' : ''}`} disabled={pwBusy} onClick={handleChangePassword}>
                    {!pwBusy && <Lock size={14} />} {pwBusy ? 'Updating' : 'Update password'}
                  </button>
                </div>

                <div className="card" style={cssVars({ '--i': 3 })}>
                  <div className="card-head"><h3>Sessions</h3></div>
                  <p className="muted" style={{ marginBottom: 16 }}>Sign out here, or everywhere you’re signed in.</p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleSignOut()}><LogOut size={14} /> Sign out</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleSignOut('global')}>Sign out everywhere</button>
                  </div>
                </div>
              </div>

              {profile.tier === 'admin' && (
                <div className="card page" style={{ marginTop: 14 }}>
                  <div className="card-head">
                    <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Shield size={16} className="accent" /> Admin · user tiers</h3>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={loadAdminUsers}><RefreshCw size={14} /> Load users</button>
                  </div>
                  {adminMsg && <div className="notice notice-info" key={adminMsg}>{adminMsg}</div>}
                  {adminUsers.length > 0 && (
                    <table className="data-tbl">
                      <thead><tr><th>Email</th><th>Tier</th><th></th></tr></thead>
                      <tbody>
                        {adminUsers.map((u, i) => (
                          <tr key={u.id} style={cssVars({ '--i': i })}>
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
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="page stack" key="settings">
              <div className="card">
                <div className="card-head">
                  <div>
                    <h3>Appearance</h3>
                    <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>Choose how MarketPulse looks on this device.</p>
                  </div>
                </div>
                <div className="theme-options">
                  {([
                    ['dark', 'Dark', <div className="theme-preview tp-dark" key="d"><div className="s"><i /><i /><i /></div><div className="m"><b /><em /></div></div>],
                    ['light', 'Light', <div className="theme-preview tp-light" key="l"><div className="s"><i /><i /><i /></div><div className="m"><b /><em /></div></div>],
                    ['system', 'Match system', <div className="tp-half" key="s"><div className="theme-preview tp-dark"><div className="s"><i /><i /></div><div className="m"><b /></div></div><div className="theme-preview tp-light"><div className="s"><i /><i /></div><div className="m"><b /></div></div></div>],
                  ] as const).map(([id, label, preview]) => (
                    <button key={id} type="button" className={`theme-opt${themePref === id ? ' active' : ''}`} aria-pressed={themePref === id}
                      onClick={(e) => onTheme(id, { x: e.clientX, y: e.clientY })}>
                      {preview}
                      <div className="theme-opt-name">
                        {label}
                        {themePref === id && <span className="check"><Check size={11} strokeWidth={3} /></span>}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="card">
                <div className="card-head"><h3>Keyboard</h3></div>
                <div className="kv"><span>Jump to ticker search</span><span className="kbd" style={{ position: 'static', transform: 'none' }}>⌘K</span></div>
                <div className="kv"><span>Run forecast from the ticker field</span><span className="kbd" style={{ position: 'static', transform: 'none' }}>Enter</span></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {assistantOpen && (
        <aside className="assistant">
          <div className="assistant-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><Sparkles size={16} className="accent" /> Assistant</span>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setAssistantOpen(false)} aria-label="Close assistant"><X size={16} /></button>
          </div>
          <div className="assistant-body" ref={chatBodyRef}>
            {!chatMessages.length ? (
              <div className="assistant-intro">
                <h3>Ask about any ticker.</h3>
                <p className="muted">Ranges, typical moves, comparisons. Answers come straight from the forecast model.</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((q, i) => (
                    <button key={q} type="button" className="suggestion" style={cssVars({ '--i': i })} onClick={() => void handleChatSend(q)}>{q}</button>
                  ))}
                </div>
              </div>
            ) : (
              chatMessages.map((m, i) => (
                <div key={i} className={`msg ${m.role === 'user' ? 'msg-user' : 'msg-bot'}`}>
                  {m.role === 'bot' ? <Markdown text={m.text} /> : m.text}
                </div>
              ))
            )}
            {chatBusy && <div className="msg msg-bot" aria-label="Assistant is typing"><span className="typing" style={{ padding: 0 }}><i /><i /><i /></span></div>}
          </div>
          <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); void handleChatSend(); }}>
            <textarea
              placeholder="Ask anything…"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleChatSend(); } }}
              aria-label="Message the assistant"
            />
            <button type="submit" className="btn btn-primary btn-icon" style={{ height: 42, width: 42 }} disabled={chatBusy || !chatInput.trim()} aria-label="Send"><Send size={15} /></button>
          </form>
        </aside>
      )}
    </section>
  );
}
