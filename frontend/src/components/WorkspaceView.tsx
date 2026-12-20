import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  Clock,
  Download,
  GitCompare,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Shield,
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
import { BrandMark } from './BrandMark';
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
const CHAT_NUDGE_INTERVAL_MS = 120000; // 2 minutes

function getMarketStatusLabel(): string {
  const now = new Date();
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const day = et.getDay();
  if (day === 0 || day === 6) return 'Weekend · Closed';
  const mins = et.getHours() * 60 + et.getMinutes();
  if (mins >= 9 * 60 + 30 && mins < 16 * 60) return 'US Regular Session';
  return 'After Hours (ET)';
}

function sanitizeChatError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('not allowed by policy') || lower.includes('chat provider error') || lower.includes('api.groq.com')) {
    return 'The assistant service is temporarily unavailable. Please try again later.';
  }
  return raw;
}

function sanitizeForecastError(raw: string, sym: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('unable to load data')) {
    return `Market data for ${sym} is temporarily unavailable from the upstream feed. Try again in a moment.`;
  }
  return raw;
}

function renderInlineBold(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

function renderChatMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // Markdown pipe table
    if (line.startsWith('|') && line.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map((l) => l.slice(1, -1).split('|').map((c) => c.trim()));
      if (rows.length > 0) {
        const [header, ...body] = rows;
        blocks.push(
          <div className="chat-md-table-wrap" key={`tbl-${i}`}>
            <table className="chat-md-table">
              <thead>
                <tr>{header.map((h, hi) => <th key={hi}>{renderInlineBold(h)}</th>)}</tr>
              </thead>
              <tbody>
                {body.map((r, ri) => (
                  <tr key={ri}>{r.map((c, ci) => <td key={ci}>{renderInlineBold(c)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      continue;
    }

    // Bullet list
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`}>
          {items.map((it, idx) => <li key={idx}>{renderInlineBold(it)}</li>)}
        </ul>,
      );
      continue;
    }

    blocks.push(<p key={`p-${i}`}>{renderInlineBold(line)}</p>);
    i += 1;
  }

  return <div className="chat-md">{blocks}</div>;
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
  const [quotesLoading, setQuotesLoading] = useState(true);

  const [symbol, setSymbol] = useState('AAPL');
  const [horizon, setHorizon] = useState(7);
  const [forecastState, setForecastState] = useState<'empty' | 'loading' | 'results'>('empty');
  const [loadingSymbol, setLoadingSymbol] = useState('AAPL');
  const [forecastError, setForecastError] = useState('');
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [compareSymbolA, setCompareSymbolA] = useState('AAPL');
  const [compareSymbolB, setCompareSymbolB] = useState('MSFT');
  const [comparePredA, setComparePredA] = useState<PredictionResponse | null>(null);
  const [comparePredB, setComparePredB] = useState<PredictionResponse | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [compareHoverIdx, setCompareHoverIdx] = useState<number | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatOutput, setChatOutput] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [showNudge, setShowNudge] = useState(false);

  // Periodic nudge tooltip when the assistant bubble is closed
  useEffect(() => {
    if (chatOpen) {
      setShowNudge(false);
      return;
    }
    const id = window.setInterval(() => {
      setShowNudge(true);
    }, CHAT_NUDGE_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [chatOpen]);

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [watchlistMsg, setWatchlistMsg] = useState('');
  const [wlSymbol, setWlSymbol] = useState('');
  const [wlErr, setWlErr] = useState('');
  const [wlAdding, setWlAdding] = useState(false);
  const [wlRemoving, setWlRemoving] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<ForecastHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyMsg, setHistoryMsg] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [signOutBusy, setSignOutBusy] = useState(false);

  const [adminUsers, setAdminUsers] = useState<AdminUserItem[]>([]);
  const [adminMsg, setAdminMsg] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminSavingId, setAdminSavingId] = useState<string | null>(null);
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

  // Cmd/Ctrl+K or '/' focuses ticker search; Escape blurs active field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onTabChange('forecast');
        setTimeout(() => symbolInputRef.current?.focus(), 0);
      } else if (e.key === '/' && !inInput) {
        e.preventDefault();
        onTabChange('forecast');
        setTimeout(() => symbolInputRef.current?.focus(), 0);
      } else if (e.key === 'Escape' && inInput) {
        target?.blur();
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
          setQuotes(Array.isArray(j.quotes) ? j.quotes : []);
        }
      } catch {
        // leave empty state cleanly
      } finally {
        if (active) setQuotesLoading(false);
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
      setWatchlistLoading(false);
      setWatchlistMsg('Sign in to manage your saved watchlist.');
      return;
    }
    setWatchlistLoading(true);
    try {
      const r = await apiFetch('/api/watchlist', accessToken, onUnauthorized);
      const j = await r.json().catch(() => null);
      if (r.status === 503) {
        setWatchlistMsg('Watchlist is temporarily unavailable.');
        return;
      }
      if (!r.ok) {
        setWatchlistMsg(formatApiError(j, r.status));
        return;
      }
      setWatchlist(j?.items || []);
    } catch {
      setWatchlistMsg('Unable to load watchlist. Check your connection.');
    } finally {
      setWatchlistLoading(false);
    }
  }, [accessToken, onUnauthorized]);

  const loadHistory = useCallback(async () => {
    setHistoryMsg('');
    if (!accessToken) {
      setHistoryItems([]);
      setHistoryLoading(false);
      setHistoryMsg('Sign in to view your saved forecast history.');
      return;
    }
    setHistoryLoading(true);
    try {
      const r = await apiFetch('/api/forecasts/history', accessToken, onUnauthorized);
      const j = await r.json().catch(() => null);
      if (r.status === 503) {
        setHistoryMsg('Forecast history is temporarily unavailable.');
        return;
      }
      if (!r.ok) {
        setHistoryMsg(formatApiError(j, r.status));
        return;
      }
      setHistoryItems(j?.items || []);
    } catch {
      setHistoryMsg('Unable to load forecast history. Check your connection.');
    } finally {
      setHistoryLoading(false);
    }
  }, [accessToken, onUnauthorized]);

  useEffect(() => {
    if (activeTab === 'watchlist') void loadWatchlist();
    if (activeTab === 'history') void loadHistory();
  }, [activeTab, loadWatchlist, loadHistory]);

  async function runComparePair(overrideA?: string, overrideB?: string) {
    const symA = normalizeTickerInput(overrideA ?? compareSymbolA);
    const symB = normalizeTickerInput(overrideB ?? compareSymbolB);
    setCompareSymbolA(symA);
    setCompareSymbolB(symB);
    setCompareError('');
    if (!symA || !symB) {
      setCompareError('Enter two ticker symbols to compare.');
      return;
    }
    setCompareLoading(true);
    try {
      const [resA, resB] = await Promise.all([
        apiFetch('/api/predict', accessToken, onUnauthorized, {
          method: 'POST',
          body: JSON.stringify({ symbol: symA, horizon_days: horizon }),
        }),
        apiFetch('/api/predict', accessToken, onUnauthorized, {
          method: 'POST',
          body: JSON.stringify({ symbol: symB, horizon_days: horizon }),
        }),
      ]);
      const [dataA, dataB] = await Promise.all([
        resA.json().catch(() => null),
        resB.json().catch(() => null),
      ]);
      if (!resA.ok || !dataA) throw new Error(sanitizeForecastError(formatApiError(dataA, resA.status), symA));
      if (!resB.ok || !dataB) throw new Error(sanitizeForecastError(formatApiError(dataB, resB.status), symB));
      setComparePredA(dataA as PredictionResponse);
      setComparePredB(dataB as PredictionResponse);
    } catch (err) {
      setCompareError((err as Error).message);
    } finally {
      setCompareLoading(false);
    }
  }

  function openCompareFromForecast() {
    const activeSym = normalizeTickerInput(prediction?.symbol || symbol || 'AAPL');
    if (activeSym) setCompareSymbolA(activeSym);
    if (prediction) setComparePredA(prediction);
    onTabChange('compare');
  }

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
          : sanitizeForecastError(e.message, sym),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleChatSend() {
    const text = chatInput.trim();
    setChatError('');
    if (!text) {
      setChatError('Enter a question first.');
      return;
    }
    if (!accessToken && !bootstrap.chat?.allow_public) {
      setChatError('Sign in to use the MarketPulse Assistant.');
      return;
    }
    if (chatBusy) return;
    setChatBusy(true);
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
      setChatOutput(j.reply || 'No response received.');
    } catch (e) {
      const err = e as Error;
      setChatOutput('');
      setChatError(
        err.name === 'AbortError'
          ? 'Assistant request timed out after 25s. Try a shorter question.'
          : sanitizeChatError(String(err.message || err)),
      );
    } finally {
      clearTimeout(timer);
      setChatBusy(false);
    }
  }

  async function handleAddWatchlist() {
    setWlErr('');
    if (!accessToken) {
      setWlErr('Sign in first to save symbols.');
      return;
    }
    const sym = normalizeTickerInput(wlSymbol);
    setWlSymbol(sym);
    if (!sym) {
      setWlErr('Enter a ticker symbol.');
      return;
    }
    setWlAdding(true);
    try {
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
      await loadWatchlist();
    } catch {
      setWlErr('Unable to save symbol. Check your connection.');
    } finally {
      setWlAdding(false);
    }
  }

  async function handleRemoveWatchlist(sym: string) {
    setWlErr('');
    setWlRemoving(sym);
    try {
      const r = await apiFetch(`/api/watchlist?symbol=${encodeURIComponent(sym)}`, accessToken, onUnauthorized, {
        method: 'DELETE',
      });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        setWlErr(formatApiError(j, r.status));
        return;
      }
      await loadWatchlist();
    } catch {
      setWlErr(`Unable to remove ${sym}. Check your connection.`);
    } finally {
      setWlRemoving(null);
    }
  }

  async function handleSaveProfile() {
    setProfileMsg('');
    setProfileSaving(true);
    try {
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
    } catch {
      setProfileMsg('Unable to save profile right now.');
    } finally {
      setProfileSaving(false);
    }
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
    setVerifyBusy(true);
    try {
      const { error } = await supa.auth.resend({
        type: 'signup',
        email: profile.email,
        options: { emailRedirectTo: `${window.location.origin}/` },
      });
      setVerifyMsg(error ? error.message : 'Verification email sent.');
    } catch {
      setVerifyMsg('Unable to resend verification email right now.');
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleSignOut(scope?: 'global') {
    setSignOutBusy(true);
    try {
      if (supa) {
        await supa.auth.signOut(scope ? { scope } : undefined);
      }
      onSignedOut();
    } finally {
      setSignOutBusy(false);
    }
  }

  async function loadAdminUsers() {
    setAdminMsg('');
    setAdminLoading(true);
    try {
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
    } catch {
      setAdminMsg('Unable to load users right now.');
    } finally {
      setAdminLoading(false);
    }
  }

  async function saveUserTier(uid: string) {
    setAdminMsg('');
    setAdminSavingId(uid);
    try {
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
    } catch {
      setAdminMsg('Unable to update tier right now.');
    } finally {
      setAdminSavingId(null);
    }
  }

  const tierLabel = accessToken && profile ? String(profile.tier || 'free') : 'guest';
  const fmtMoney = (v: number) => `$${Number(v).toFixed(2)}`;
  const quoteBySymbol = useMemo(() => {
    const map: Record<string, QuoteItem> = {};
    quotes.forEach((q) => { map[q.symbol.toUpperCase()] = q; });
    return map;
  }, [quotes]);

  function exportForecastCsv(pred: PredictionResponse) {
    const header = ['Day', 'Date', 'ExpectedMovePct', 'Low80', 'High80', 'Low95', 'High95'];
    const rows = pred.predicted_dates.map((dt, i) => [
      String(i + 1),
      dt,
      Number(pred.expected_move_pct[i]).toFixed(3),
      Number(pred.predicted_price_low[i]).toFixed(2),
      Number(pred.predicted_price_high[i]).toFixed(2),
      Number(pred.predicted_price_low_95[i]).toFixed(2),
      Number(pred.predicted_price_high_95[i]).toFixed(2),
    ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pred.symbol}_${pred.predicted_dates.length}d_forecast.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="view">
      <div className="ticker-bar" aria-label="Market quotes">
        <div className="ticker-label">MARKETS</div>
        {quotesLoading ? (
          <div className="ticker-static">Loading quotes…</div>
        ) : !quotes.length ? (
          <div className="ticker-static">Live quotes unavailable</div>
        ) : (
          <div className="ticker-track">
            <div className="ticker-scroll">
              {[...quotes, ...quotes].map((q, idx) => {
                const up = q.change >= 0;
                const sign = up ? '+' : '';
                return (
                  <div className="ticker-item" key={`${q.symbol}-${idx}`}>
                    <strong>{q.symbol}</strong>
                    <span>{q.price.toFixed(2)}</span>
                    <span className={up ? 'ticker-pos' : 'ticker-neg'}>
                      {sign}{q.change.toFixed(2)} ({sign}{q.change_pct.toFixed(2)}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <header className="ws-header">
        <div className="ws-header-left">
          <button
            type="button"
            className="brand"
            onClick={onOpenLanding}
            title="Back to MarketPulse overview"
            aria-label="Back to MarketPulse overview"
          >
            <span className="brand-mark"><BrandMark size={18} /></span>
            <span className="brand-name">MarketPulse</span>
          </button>

          <nav className="ws-nav" role="tablist" aria-label="Terminal sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'forecast'}
              className={`ws-tab${activeTab === 'forecast' ? ' active' : ''}`}
              onClick={() => onTabChange('forecast')}
            >
              <Activity size={14} aria-hidden="true" />
              Forecast
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'compare'}
              className={`ws-tab${activeTab === 'compare' ? ' active' : ''}`}
              onClick={() => onTabChange('compare')}
            >
              <GitCompare size={14} aria-hidden="true" />
              Compare
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'watchlist'}
              className={`ws-tab${activeTab === 'watchlist' ? ' active' : ''}`}
              onClick={() => onTabChange('watchlist')}
            >
              <Bookmark size={14} aria-hidden="true" />
              Watchlist
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              className={`ws-tab${activeTab === 'history' ? ' active' : ''}`}
              onClick={() => onTabChange('history')}
            >
              <Clock size={14} aria-hidden="true" />
              History
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'account'}
              className={`ws-tab${activeTab === 'account' ? ' active' : ''}`}
              onClick={() => onTabChange('account')}
            >
              <User size={14} aria-hidden="true" />
              Account
            </button>
          </nav>
        </div>

        <div className="ws-header-right">
          <span className="ws-status">{marketStatus}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => (accessToken ? onTabChange('account') : onOpenAuth())}
          >
            {accessToken ? <User size={13} aria-hidden="true" /> : <LogIn size={13} aria-hidden="true" />}
            <span>{accessToken && profile ? profile.display_name || profile.email || 'Account' : 'Sign in'}</span>
          </button>
        </div>
      </header>

      <div className="ws-body">
        <main className="ws-main">
          {activeTab === 'forecast' && (
            <div className="ws-panel-wrap">
              <div className="dock">
                <div className="dock-input-wrap">
                  <label htmlFor="forecastTicker" className="sr-only">Ticker symbol</label>
                  <input
                    id="forecastTicker"
                    ref={symbolInputRef}
                    className="input input-sm dock-input"
                    type="text"
                    maxLength={10}
                    placeholder="AAPL"
                    value={symbol}
                    disabled={forecastState === 'loading'}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    onBlur={() => setSymbol(normalizeTickerInput(symbol))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runForecast();
                    }}
                  />
                  <span className="dock-kbd" aria-hidden="true">⌘K</span>
                </div>

                <div className="dock-chips" role="group" aria-label="Sample tickers">
                  {QUICK_TICKERS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={`chip-btn${symbol === q ? ' active' : ''}`}
                      disabled={forecastState === 'loading'}
                      onClick={() => void runForecast(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="dock-horizon">
                  <label htmlFor="forecastHorizon" className="dock-horizon-label">
                    Horizon: <strong>{horizon}d</strong> / {maxHorizon}d ({tierLabel})
                  </label>
                  <input
                    id="forecastHorizon"
                    type="range"
                    min={1}
                    max={maxHorizon}
                    value={horizon}
                    disabled={forecastState === 'loading'}
                    onChange={(e) => setHorizon(parseInt(e.target.value, 10))}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={forecastState === 'loading'}
                    onClick={() => void runForecast()}
                  >
                    {forecastState === 'loading' ? <span className="spinner" aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                    {forecastState === 'loading' ? 'Running…' : 'Run forecast'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={openCompareFromForecast}
                  >
                    <GitCompare size={13} aria-hidden="true" />
                    Compare
                  </button>
                </div>
              </div>

              {forecastError && <div className="notice" role="alert">{forecastError}</div>}

              {forecastState === 'empty' && (
                <div className="state-box">
                  <h3>Run a volatility forecast</h3>
                  <p>
                    Enter any US stock ticker above (or press <code>⌘K</code> / <code>/</code>) to compute calibrated 80% and 95% price ranges using HAR(1, 5, 22).
                  </p>
                  <div className="state-actions">
                    {['AAPL', 'SPY', 'NVDA'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void runForecast(t)}
                      >
                        Try {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {forecastState === 'loading' && (
                <div className="state-box" role="status" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <h3 style={{ marginTop: 12 }}>Computing volatility cone…</h3>
                  <p>Fetching daily OHLC history and fitting HAR regressions for <strong>{loadingSymbol}</strong>.</p>
                </div>
              )}

              {forecastState === 'results' && prediction && (
                <div>
                  <div className="forecast-hero">
                    <div>
                      <div className="forecast-symbol-row">
                        <span className="forecast-symbol">{prediction.symbol}</span>
                        <span className="badge badge-accent">{prediction.predicted_dates.length}d horizon</span>
                        {prediction.vol_regime && (
                          <span
                            className={`badge${
                              prediction.vol_regime === 'Elevated'
                                ? ' badge-danger'
                                : prediction.vol_regime === 'Calm'
                                  ? ' badge-positive'
                                  : ''
                            }`}
                          >
                            {prediction.vol_regime} vol
                            {prediction.vol_percentile != null ? ` · ${Math.round(prediction.vol_percentile)}th pct` : ''}
                          </span>
                        )}
                      </div>
                      <div className="forecast-meta">
                        {prediction.data_source} · {prediction.model}
                      </div>
                    </div>
                    <div className="forecast-price">
                      <div className="kpi-label">Last Close</div>
                      <div className="forecast-price-val">${prediction.last_close.toFixed(2)}</div>
                    </div>
                  </div>

                  <div className="kpi-grid">
                    <div className="kpi-card">
                      <div className="kpi-label">1-Day Expected Move</div>
                      <div className="kpi-val kpi-val-accent">±{prediction.daily_vol_pct.toFixed(2)}%</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">80% Range · Day {prediction.predicted_dates.length}</div>
                      <div className="kpi-val">
                        {fmtMoney(prediction.predicted_price_low[prediction.predicted_dates.length - 1])} –{' '}
                        {fmtMoney(prediction.predicted_price_high[prediction.predicted_dates.length - 1])}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">95% Range · Day {prediction.predicted_dates.length}</div>
                      <div className="kpi-val">
                        {fmtMoney(prediction.predicted_price_low_95[prediction.predicted_dates.length - 1])} –{' '}
                        {fmtMoney(prediction.predicted_price_high_95[prediction.predicted_dates.length - 1])}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">Center Line</div>
                      <div className="kpi-val">Last close (0% drift)</div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-head">
                      <h3 className="card-title">Price range cone</h3>
                      <div className="card-legend">
                        <span><span className="legend-dot" style={{ background: 'var(--accent)' }} />80% band</span>
                        <span><span className="legend-dot" style={{ background: 'var(--ink-3)' }} />95% band</span>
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
                    <div className="card-head" style={{ padding: '16px 20px', marginBottom: 0 }}>
                      <h3 className="card-title">{prediction.predicted_dates.length}-day schedule · {prediction.symbol}</h3>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={openCompareFromForecast}
                        >
                          <GitCompare size={14} aria-hidden="true" />
                          Compare {prediction.symbol}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => exportForecastCsv(prediction)}
                        >
                          <Download size={14} aria-hidden="true" />
                          Export CSV
                        </button>
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table className="data-tbl">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Date</th>
                            <th>Day</th>
                            <th className="num">1σ Move</th>
                            <th className="num">80% Low</th>
                            <th className="num">80% High</th>
                            <th className="num">95% Low</th>
                            <th className="num">95% High</th>
                          </tr>
                        </thead>
                        <tbody>
                          {prediction.predicted_dates.map((dt, i) => {
                            const d = new Date(`${dt}T12:00:00`);
                            const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                            return (
                              <tr key={dt}>
                                <td className="mono subtle">{String(i + 1).padStart(2, '0')}</td>
                                <td>{label}</td>
                                <td className="subtle">{DAYS[d.getDay()]}</td>
                                <td className="num" style={{ color: 'var(--accent)' }}>±{Number(prediction.expected_move_pct[i]).toFixed(2)}%</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_low[i])}</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_high[i])}</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_low_95[i])}</td>
                                <td className="num">{fmtMoney(prediction.predicted_price_high_95[i])}</td>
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

          {activeTab === 'compare' && (
            <div className="ws-panel-wrap" style={{ maxWidth: 1400 }}>
              <div className="ws-panel-header">
                <div>
                  <h2 className="ws-panel-title">Compare Tickers</h2>
                  <p className="ws-panel-sub">Compare volatility regimes and calibrated price ranges side by side.</p>
                </div>
              </div>

              <div className="dock">
                <div className="watchlist-add-row">
                  <label htmlFor="cmpA" className="sr-only">First ticker</label>
                  <input
                    id="cmpA"
                    className="input input-sm"
                    type="text"
                    maxLength={10}
                    placeholder="AAPL"
                    value={compareSymbolA}
                    disabled={compareLoading}
                    onChange={(e) => setCompareSymbolA(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === 'Enter') void runComparePair(); }}
                  />
                  <span className="muted" style={{ fontSize: 13 }}>vs</span>
                  <label htmlFor="cmpB" className="sr-only">Second ticker</label>
                  <input
                    id="cmpB"
                    className="input input-sm"
                    type="text"
                    maxLength={10}
                    placeholder="MSFT"
                    value={compareSymbolB}
                    disabled={compareLoading}
                    onChange={(e) => setCompareSymbolB(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === 'Enter') void runComparePair(); }}
                  />
                </div>

                <div className="dock-horizon">
                  <label htmlFor="compareHorizon" className="dock-horizon-label">
                    Horizon: <strong>{horizon}d</strong> / {maxHorizon}d ({tierLabel})
                  </label>
                  <input
                    id="compareHorizon"
                    type="range"
                    min={1}
                    max={maxHorizon}
                    value={horizon}
                    disabled={compareLoading}
                    onChange={(e) => setHorizon(parseInt(e.target.value, 10))}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={compareLoading}
                    onClick={() => void runComparePair()}
                  >
                    {compareLoading ? <span className="spinner" aria-hidden="true" /> : <GitCompare size={13} aria-hidden="true" />}
                    {compareLoading ? 'Comparing…' : 'Compare'}
                  </button>
                </div>
              </div>

              {compareError && <div className="notice" role="alert">{compareError}</div>}

              {!comparePredA || !comparePredB ? (
                <div className="state-box">
                  <h3>Side-by-side volatility comparison</h3>
                  <p>Enter two tickers above and click Compare to view their HAR volatility cones and calibrated ranges together.</p>
                  <div className="state-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void runComparePair('AAPL', 'MSFT')}
                    >
                      AAPL vs MSFT
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void runComparePair('SPY', 'QQQ')}
                    >
                      SPY vs QQQ
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card card-flush">
                    <div className="table-scroll">
                      <table className="data-tbl">
                        <thead>
                          <tr>
                            <th>Metric</th>
                            <th className="num">{comparePredA.symbol}</th>
                            <th className="num">{comparePredB.symbol}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="muted">Last Close</td>
                            <td className="num">{fmtMoney(comparePredA.last_close)}</td>
                            <td className="num">{fmtMoney(comparePredB.last_close)}</td>
                          </tr>
                          <tr>
                            <td className="muted">1-Day Expected Move (1σ)</td>
                            <td className="num" style={{ color: 'var(--accent)' }}>±{comparePredA.daily_vol_pct.toFixed(2)}%</td>
                            <td className="num" style={{ color: 'var(--accent)' }}>±{comparePredB.daily_vol_pct.toFixed(2)}%</td>
                          </tr>
                          <tr>
                            <td className="muted">Volatility Regime (1Y)</td>
                            <td className="num">
                              {comparePredA.vol_regime ? `${comparePredA.vol_regime} (${Math.round(comparePredA.vol_percentile ?? 0)}th)` : '—'}
                            </td>
                            <td className="num">
                              {comparePredB.vol_regime ? `${comparePredB.vol_regime} (${Math.round(comparePredB.vol_percentile ?? 0)}th)` : '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="muted">80% Range · Day {comparePredA.predicted_dates.length}</td>
                            <td className="num">
                              {fmtMoney(comparePredA.predicted_price_low[comparePredA.predicted_dates.length - 1])} – {fmtMoney(comparePredA.predicted_price_high[comparePredA.predicted_dates.length - 1])}
                            </td>
                            <td className="num">
                              {fmtMoney(comparePredB.predicted_price_low[comparePredB.predicted_dates.length - 1])} – {fmtMoney(comparePredB.predicted_price_high[comparePredB.predicted_dates.length - 1])}
                            </td>
                          </tr>
                          <tr>
                            <td className="muted">95% Range · Day {comparePredA.predicted_dates.length}</td>
                            <td className="num">
                              {fmtMoney(comparePredA.predicted_price_low_95[comparePredA.predicted_dates.length - 1])} – {fmtMoney(comparePredA.predicted_price_high_95[comparePredA.predicted_dates.length - 1])}
                            </td>
                            <td className="num">
                              {fmtMoney(comparePredB.predicted_price_low_95[comparePredB.predicted_dates.length - 1])} – {fmtMoney(comparePredB.predicted_price_high_95[comparePredB.predicted_dates.length - 1])}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="compare-grid">
                    <div className="card">
                      <div className="card-head">
                        <h3 className="card-title">{comparePredA.symbol} · {comparePredA.predicted_dates.length}d cone</h3>
                        <span className="badge badge-accent">±{comparePredA.daily_vol_pct.toFixed(2)}% / day</span>
                      </div>
                      <ConeChart
                        lastClose={comparePredA.last_close}
                        lows={comparePredA.predicted_price_low}
                        highs={comparePredA.predicted_price_high}
                        lows95={comparePredA.predicted_price_low_95}
                        highs95={comparePredA.predicted_price_high_95}
                        dates={comparePredA.predicted_dates}
                        moves={comparePredA.expected_move_pct}
                        activeDayIdx={compareHoverIdx}
                        onHoverDay={setCompareHoverIdx}
                      />
                    </div>
                    <div className="card">
                      <div className="card-head">
                        <h3 className="card-title">{comparePredB.symbol} · {comparePredB.predicted_dates.length}d cone</h3>
                        <span className="badge badge-accent">±{comparePredB.daily_vol_pct.toFixed(2)}% / day</span>
                      </div>
                      <ConeChart
                        lastClose={comparePredB.last_close}
                        lows={comparePredB.predicted_price_low}
                        highs={comparePredB.predicted_price_high}
                        lows95={comparePredB.predicted_price_low_95}
                        highs95={comparePredB.predicted_price_high_95}
                        dates={comparePredB.predicted_dates}
                        moves={comparePredB.expected_move_pct}
                        activeDayIdx={compareHoverIdx}
                        onHoverDay={setCompareHoverIdx}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'watchlist' && (
            <div className="ws-panel-wrap">
              <div className="ws-panel-header">
                <div>
                  <h2 className="ws-panel-title">Watchlist</h2>
                  <p className="ws-panel-sub">Track tickers and jump directly into a HAR volatility forecast.</p>
                </div>
                <div className="watchlist-add-row">
                  <label htmlFor="wlTickerInput" className="sr-only">Add ticker to watchlist</label>
                  <input
                    id="wlTickerInput"
                    className="input input-sm"
                    type="text"
                    maxLength={10}
                    placeholder="NVDA"
                    value={wlSymbol}
                    disabled={!accessToken || wlAdding}
                    onChange={(e) => setWlSymbol(e.target.value.toUpperCase())}
                    onBlur={() => setWlSymbol(normalizeTickerInput(wlSymbol))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAddWatchlist();
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!accessToken || wlAdding}
                    onClick={() => void handleAddWatchlist()}
                  >
                    {wlAdding ? <span className="spinner" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                    Add
                  </button>
                </div>
              </div>

              {wlErr && <div className="notice" role="alert">{wlErr}</div>}

              {!accessToken ? (
                <div className="state-box">
                  <h3>Sign in to use Watchlist</h3>
                  <p>Save tickers across devices and jump straight into volatility forecasts.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>Sign in</button>
                </div>
              ) : watchlistLoading ? (
                <div className="card" role="status"><span className="spinner" aria-hidden="true" /> <span className="muted">Loading watchlist…</span></div>
              ) : watchlistMsg ? (
                <div className="notice notice-muted">{watchlistMsg}</div>
              ) : !watchlist.length ? (
                <div className="card"><p className="muted">Your watchlist is empty. Add a symbol above.</p></div>
              ) : (
                <div className="card card-flush">
                  <div className="table-scroll">
                    <table className="data-tbl">
                      <thead>
                        <tr>
                          <th>Symbol</th>
                          <th className="num">Last</th>
                          <th className="num">Day %</th>
                          <th>Added</th>
                          <th style={{ textAlign: 'right' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {watchlist.map((row) => {
                          const q = quoteBySymbol[row.symbol.toUpperCase()];
                          return (
                          <tr key={row.id}>
                            <td className="mono" style={{ fontWeight: 500 }}>{row.symbol}</td>
                            <td className="num">{q ? fmtMoney(q.price) : '—'}</td>
                            <td className={`num${q ? (q.change >= 0 ? ' ticker-pos' : ' ticker-neg') : ''}`}>
                              {q ? `${q.change >= 0 ? '+' : ''}${q.change_pct.toFixed(2)}%` : '—'}
                            </td>
                            <td className="muted">{row.added_at ? new Date(row.added_at).toLocaleString() : '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="cell-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => { onTabChange('forecast'); void runForecast(row.symbol); }}
                                >
                                  Forecast
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={wlRemoving === row.symbol}
                                  onClick={() => void handleRemoveWatchlist(row.symbol)}
                                >
                                  {wlRemoving === row.symbol ? 'Removing…' : 'Remove'}
                                </button>
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="ws-panel-wrap">
              <div className="ws-panel-header">
                <div>
                  <h2 className="ws-panel-title">Forecast History</h2>
                  <p className="ws-panel-sub">Log of volatility forecasts executed while signed in.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!accessToken || historyLoading}
                  onClick={() => void loadHistory()}
                >
                  {historyLoading ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}
                  Refresh
                </button>
              </div>

              {!accessToken ? (
                <div className="state-box">
                  <h3>Sign in to view History</h3>
                  <p>Every forecast you run while signed in is logged here for future review.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>Sign in</button>
                </div>
              ) : historyLoading ? (
                <div className="card" role="status"><span className="spinner" aria-hidden="true" /> <span className="muted">Loading forecast history…</span></div>
              ) : historyMsg ? (
                <div className="notice notice-muted">{historyMsg}</div>
              ) : !historyItems.length ? (
                <div className="card"><p className="muted">No saved forecasts yet. Run one from the Forecast tab.</p></div>
              ) : (
                <div className="card card-flush">
                  <div className="table-scroll">
                    <table className="data-tbl">
                      <thead>
                        <tr>
                          <th>Run Time</th>
                          <th>Symbol</th>
                          <th className="num">Horizon</th>
                          <th className="num">Last Close</th>
                          <th className="num">Naive 1d MAE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyItems.map((row) => (
                          <tr key={row.id}>
                            <td className="muted">{row.created_at ? new Date(row.created_at).toLocaleString() : '—'}</td>
                            <td className="mono" style={{ fontWeight: 500 }}>{row.symbol}</td>
                            <td className="num">{row.horizon}d</td>
                            <td className="num">{row.last_close != null ? `$${Number(row.last_close).toFixed(2)}` : '—'}</td>
                            <td className="num">{row.model_mae != null ? Number(row.model_mae).toFixed(3) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'account' && (
            <div className="ws-panel-wrap">
              <div className="ws-panel-header">
                <div>
                  <h2 className="ws-panel-title">Account</h2>
                  <p className="ws-panel-sub">Manage your profile, password, session, and access tier.</p>
                </div>
              </div>

              {!accessToken || !profile ? (
                <div className="state-box">
                  <h3>You’re browsing as a guest</h3>
                  <p>Sign in to unlock saved watchlists, forecast history, longer trading-day horizons, and account settings.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>Sign in or create account</button>
                </div>
              ) : (
                <>
                  <div className="account-grid">
                    <div className="card">
                      <div className="kpi-label">Identity &amp; Tier</div>
                      <p className="mono" style={{ fontSize: 13, fontWeight: 500, marginBottom: 12 }}>
                        {profile.email || profile.id}
                      </p>
                      <div className="state-actions" style={{ justifyContent: 'flex-start', marginBottom: 16 }}>
                        <span className="badge badge-accent">Tier · {profile.tier || 'free'}</span>
                        <span className={`badge${profile.email_verified ? ' badge-positive' : ''}`}>
                          {profile.email_verified ? 'Email verified' : 'Email unverified'}
                        </span>
                        {!profile.email_verified && (
                          <button type="button" className="btn btn-secondary btn-sm" disabled={verifyBusy} onClick={() => void handleResendVerify()}>
                            {verifyBusy ? 'Sending…' : 'Resend verification'}
                          </button>
                        )}
                      </div>
                      {verifyMsg && <div className="notice notice-muted">{verifyMsg}</div>}

                      <div className="field">
                        <label htmlFor="accDisplayName">Display name</label>
                        <input
                          id="accDisplayName"
                          className="input"
                          type="text"
                          maxLength={60}
                          placeholder="Your name"
                          value={displayName}
                          disabled={profileSaving}
                          onChange={(e) => setDisplayName(e.target.value)}
                        />
                      </div>
                      {profileMsg && <div className="notice notice-muted">{profileMsg}</div>}
                      <button type="button" className="btn btn-primary btn-sm" disabled={profileSaving} onClick={() => void handleSaveProfile()}>
                        {profileSaving ? 'Saving…' : 'Save profile'}
                      </button>

                      <p className="mono subtle" style={{ marginTop: 16, fontSize: 11 }}>
                        Issued: {sessionInfo.issuedAt ? new Date(sessionInfo.issuedAt).toLocaleString() : '—'} · Expires:{' '}
                        {sessionInfo.expiresAt ? new Date(sessionInfo.expiresAt).toLocaleString() : '—'}
                        {recoveryMode ? ' · Recovery active' : ''}
                      </p>
                      <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
                        Runs today: {profile.forecasts_today ?? 0} / {profile.limits?.forecasts_per_day ?? '—'} (reset:{' '}
                        {profile.forecasts_today_reset || '—'}). Max horizon: {profile.limits?.max_horizon ?? '—'} trading days.
                      </p>

                      <div className="state-actions" style={{ justifyContent: 'flex-start', marginTop: 16 }}>
                        <button type="button" className="btn btn-danger btn-sm" disabled={signOutBusy} onClick={() => void handleSignOut()}>
                          <LogOut size={13} aria-hidden="true" />
                          {signOutBusy ? 'Signing out…' : 'Sign out'}
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" disabled={signOutBusy} onClick={() => void handleSignOut('global')}>
                          Sign out all devices
                        </button>
                      </div>
                    </div>

                    <div className="card">
                      <div className="kpi-label">Security</div>
                      <div className="field">
                        <label htmlFor="accNewPassword">New password</label>
                        <input
                          id="accNewPassword"
                          className="input"
                          type="password"
                          minLength={8}
                          placeholder="Minimum 8 characters"
                          value={pw1}
                          disabled={pwBusy}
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
                          disabled={pwBusy}
                          onChange={(e) => setPw2(e.target.value)}
                        />
                      </div>
                      {pwMsg && <div className="notice notice-muted">{pwMsg}</div>}
                      <button type="button" className="btn btn-secondary btn-sm" disabled={pwBusy} onClick={() => void handleChangePassword()}>
                        <Lock size={13} aria-hidden="true" />
                        {pwBusy ? 'Updating…' : 'Update password'}
                      </button>
                    </div>
                  </div>

                  {profile.tier === 'admin' && (
                    <div className="card" style={{ marginTop: 16 }}>
                      <div className="card-head">
                        <h3 className="card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Shield size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                          Admin Controls
                        </h3>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={adminLoading} onClick={() => void loadAdminUsers()}>
                          {adminLoading ? 'Loading…' : 'Refresh users'}
                        </button>
                      </div>
                      {adminMsg && <div className="notice notice-muted">{adminMsg}</div>}
                      {adminUsers.length > 0 && (
                        <div className="table-scroll">
                          <table className="data-tbl">
                            <thead>
                              <tr>
                                <th>Email</th>
                                <th>Tier</th>
                                <th style={{ textAlign: 'right' }}>Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {adminUsers.map((u) => (
                                <tr key={u.id}>
                                  <td>{u.email || u.id}</td>
                                  <td>
                                    <label htmlFor={`tier-${u.id}`} className="sr-only">Tier for {u.email || u.id}</label>
                                    <select
                                      id={`tier-${u.id}`}
                                      className="input inline-select"
                                      value={adminTiers[u.id] || u.tier || 'free'}
                                      disabled={adminSavingId === u.id}
                                      onChange={(e) => setAdminTiers((prev) => ({ ...prev, [u.id]: e.target.value }))}
                                    >
                                      <option value="free">free</option>
                                      <option value="pro">pro</option>
                                      <option value="admin">admin</option>
                                    </select>
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      disabled={adminSavingId === u.id}
                                      onClick={() => void saveUserTier(u.id)}
                                    >
                                      {adminSavingId === u.id ? 'Saving…' : 'Save'}
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </main>
      </div>

      <div className="chat-fab-wrap">
        {chatOpen && (
          <section className="chat-popover" aria-label="Quant assistant">
            <div className="card-head" style={{ marginBottom: 0 }}>
              <span className="ws-drawer-title">
                <MessageSquare size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                Assistant
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="badge">Tool-calling</span>
                <button
                  type="button"
                  className="chat-close-btn"
                  aria-label="Close assistant"
                  onClick={() => setChatOpen(false)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="ws-drawer-desc">
              Ask about expected moves, volatility regimes, or calibrated ranges for any US ticker.
            </p>
            <label htmlFor="assistantInput" className="sr-only">Question for assistant</label>
            <textarea
              id="assistantInput"
              className="chat-input"
              placeholder="What is AAPL's 5-day 80% price range?"
              value={chatInput}
              disabled={chatBusy}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleChatSend();
                }
              }}
            />
            {chatError && <div className="notice" role="alert" style={{ marginBottom: 0 }}>{chatError}</div>}
            <button
              type="button"
              className="btn btn-primary btn-sm btn-full"
              disabled={chatBusy}
              onClick={() => void handleChatSend()}
            >
              {chatBusy && <span className="spinner" aria-hidden="true" />}
              {chatBusy ? 'Thinking…' : 'Ask assistant'}
            </button>
            {chatOutput && <div className="chat-out" role="status">{renderChatMarkdown(chatOutput)}</div>}
          </section>
        )}

        <div className="chat-fab-row">
          {!chatOpen && showNudge && (
            <button
              type="button"
              className="chat-nudge"
              onClick={() => { setShowNudge(false); setChatOpen(true); }}
            >
              Click me to ask about a stock
            </button>
          )}
          <button
            type="button"
            className="chat-fab"
            aria-label={chatOpen ? 'Close assistant' : 'Open assistant'}
            aria-expanded={chatOpen}
            onClick={() => { setShowNudge(false); setChatOpen((v) => !v); }}
          >
            {chatOpen ? <X size={20} aria-hidden="true" /> : <MessageSquare size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
}
