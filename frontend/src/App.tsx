import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { apiFetch } from './api';
import { AuthView } from './components/AuthView';
import { LandingView } from './components/LandingView';
import { WorkspaceView } from './components/WorkspaceView';
import { irisTransition } from './motion';
import { useTheme } from './theme';
import {
  TRANSITION_LEAVE_MS,
  TRANSITION_MS,
  TRANSITION_SWAP_MS,
  TransitionOverlay,
  type TransitionKind,
  type TransitionState,
} from './components/TransitionOverlay';
import type { AppView, AuthMode, BootstrapResponse, UserProfile, WorkspaceTab } from './types';

const DEFAULT_BOOTSTRAP: BootstrapResponse = {
  auth: { enabled: false, supabase_url: '', supabase_anon_key: '' },
  chat: { allow_public: false },
  tier_limits: { public: { max_horizon: 7, forecasts_per_day: 3 } },
};

function toSessionInfo(session: Session | null) {
  if (!session) return { issuedAt: null, expiresAt: null };
  return {
    issuedAt: session.user?.last_sign_in_at || null,
    expiresAt: session.expires_at ? new Date(session.expires_at * 1000).toISOString() : null,
  };
}

export function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapResponse>(DEFAULT_BOOTSTRAP);
  const [supa, setSupa] = useState<SupabaseClient | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{ issuedAt: string | null; expiresAt: string | null }>({
    issuedAt: null,
    expiresAt: null,
  });
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryBanner, setRecoveryBanner] = useState('');
  const [view, setView] = useState<AppView>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [tab, setTab] = useState<WorkspaceTab>('forecast');
  const [transition, setTransition] = useState<TransitionState | null>(null);
  const timers = useRef<number[]>([]);
  const { pref: themePref, resolved: theme, setTheme } = useTheme();

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const go = useCallback((nextView: AppView, nextTab: WorkspaceTab | null, kind?: TransitionKind, name?: string | null) => {
    const apply = () => {
      setView(nextView);
      if (nextTab) setTab(nextTab);
      window.scrollTo({ top: 0 });
    };
    if (!kind) {
      apply();
      return;
    }
    timers.current.forEach((t) => window.clearTimeout(t));
    const key = Date.now();
    setTransition({ kind, name, key });
    timers.current = [
      window.setTimeout(apply, TRANSITION_SWAP_MS),
      window.setTimeout(() => setTransition({ kind, name, key, leaving: true }), TRANSITION_LEAVE_MS),
      window.setTimeout(() => setTransition(null), TRANSITION_MS),
    ];
  }, []);

  const iris = useCallback((nextView: AppView, nextTab: WorkspaceTab | null, origin: { x: number; y: number }) => {
    irisTransition(() => {
      setView(nextView);
      if (nextTab) setTab(nextTab);
      window.scrollTo({ top: 0 });
    }, origin.x, origin.y);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAccessToken(null);
    setProfile(null);
    setRecoveryMode(false);
    setRecoveryBanner('');
    setSessionInfo({ issuedAt: null, expiresAt: null });
    setView('auth');
  }, []);

  const refreshProfile = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : accessToken;
    if (!token) {
      setProfile(null);
      return;
    }
    try {
      const r = await apiFetch('/api/users/me', token, handleUnauthorized);
      const j = await r.json().catch(() => null);
      if (r.ok && j) setProfile(j as UserProfile);
    } catch {
      setProfile(null);
    }
  }, [accessToken, handleUnauthorized]);

  useEffect(() => {
    let subscription: { unsubscribe: () => void } | null = null;
    let mounted = true;

    async function init() {
      let cfg = DEFAULT_BOOTSTRAP;
      try {
        const br = await fetch('/api/bootstrap', { cache: 'no-store' });
        if (br.ok) {
          const payload = await br.json();
          if (payload && typeof payload === 'object') {
            cfg = {
              ...DEFAULT_BOOTSTRAP,
              ...payload,
              auth: { ...DEFAULT_BOOTSTRAP.auth, ...(payload.auth || {}) },
              tier_limits: payload.tier_limits || DEFAULT_BOOTSTRAP.tier_limits,
            };
          }
        }
      } catch {
        // offline-safe fallback
      }
      if (!mounted) return;
      setBootstrap(cfg);

      if (cfg.auth?.enabled && cfg.auth.supabase_url && cfg.auth.supabase_anon_key) {
        const client = createClient(cfg.auth.supabase_url, cfg.auth.supabase_anon_key, {
          auth: { persistSession: true, autoRefreshToken: true },
        });
        setSupa(client);

        const { data } = client.auth.onAuthStateChange((event, session) => {
          const nextToken = session?.access_token ?? null;
          setAccessToken(nextToken);
          setSessionInfo(toSessionInfo(session));

          if (event === 'PASSWORD_RECOVERY') {
            setRecoveryMode(true);
            setRecoveryBanner('Recovery link verified. Set your new password below.');
            if (window.location.hash && window.location.hash.includes('type=recovery')) {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
            setView('app');
            setTab('account');
          } else if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
            setRecoveryMode(false);
            setRecoveryBanner('');
          }
          void refreshProfile(nextToken);
        });
        subscription = data.subscription;

        const { data: sessData } = await client.auth.getSession();
        const initialToken = sessData.session?.access_token ?? null;
        if (mounted) {
          setAccessToken(initialToken);
          setSessionInfo(toSessionInfo(sessData.session));
          await refreshProfile(initialToken);
          if (initialToken) setView('app');
        }
      }
    }

    void init();
    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function handleTabChange(nextTab: WorkspaceTab) {
    if (nextTab === 'account' && !accessToken) {
      setAuthMode('signin');
      setView('auth');
      return;
    }
    setTab(nextTab);
  }

  let screen;
  if (view === 'landing') {
    screen = (
      <LandingView
        isAuthenticated={!!accessToken}
        onOpenApp={(origin) => iris('app', 'forecast', origin)}
        theme={theme}
        onTheme={setTheme}
        onOpenAuth={(mode) => {
          if (accessToken) go('app', 'account');
          else {
            setAuthMode(mode);
            go('auth', null);
          }
        }}
      />
    );
  } else if (view === 'auth') {
    screen = (
      <AuthView
        key={authMode}
        initialMode={authMode}
        bootstrap={bootstrap}
        supa={supa}
        onBackLanding={() => go('landing', null)}
        onContinueGuest={(origin) => iris('app', 'forecast', origin)}
        theme={theme}
        onTheme={setTheme}
        onAuthenticated={(kind, email) => go('app', 'forecast', kind, email ? email.split('@')[0] : null)}
      />
    );
  } else {
    screen = (
      <WorkspaceView
        bootstrap={bootstrap}
        supa={supa}
        accessToken={accessToken}
        profile={profile}
        sessionInfo={sessionInfo}
        recoveryMode={recoveryMode}
        recoveryBanner={recoveryBanner}
        activeTab={tab}
        onTabChange={handleTabChange}
        onOpenLanding={() => go('landing', null)}
        themePref={themePref}
        theme={theme}
        onTheme={setTheme}
        onOpenAuth={(mode) => {
          setAuthMode(mode);
          go('auth', null);
        }}
        onUnauthorized={handleUnauthorized}
        onProfileRefresh={() => refreshProfile()}
        onProfileUpdate={(p) => setProfile(p)}
        onClearRecovery={() => { setRecoveryMode(false); setRecoveryBanner(''); }}
        onSignedOut={() => {
          setAccessToken(null);
          setProfile(null);
          setRecoveryMode(false);
          setRecoveryBanner('');
          setSessionInfo({ issuedAt: null, expiresAt: null });
          go('landing', null, 'signout');
        }}
      />
    );
  }

  return (
    <>
      {screen}
      {transition && <TransitionOverlay state={transition} />}
    </>
  );
}
