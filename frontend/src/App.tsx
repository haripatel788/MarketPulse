import { useCallback, useEffect, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { apiFetch } from './api';
import { AuthView } from './components/AuthView';
import { LandingView } from './components/LandingView';
import { WorkspaceView } from './components/WorkspaceView';
import type { AppView, BootstrapResponse, UserProfile, WorkspaceTab } from './types';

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

function viewFromHash(): AppView {
  const h = window.location.hash;
  if (h === '#terminal') return 'app';
  if (h === '#auth') return 'auth';
  return 'landing';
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
  const [view, setViewState] = useState<AppView>(() => viewFromHash());
  const [tab, setTab] = useState<WorkspaceTab>('forecast');

  const setView = useCallback((next: AppView) => {
    setViewState(next);
    const targetHash = next === 'app' ? '#terminal' : next === 'auth' ? '#auth' : '';
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash ? `${window.location.pathname}${targetHash}` : window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setViewState(viewFromHash());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleUnauthorized = useCallback(() => {
    setAccessToken(null);
    setProfile(null);
    setRecoveryMode(false);
    setRecoveryBanner('');
    setSessionInfo({ issuedAt: null, expiresAt: null });
    setView('auth');
  }, [setView]);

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
          if (initialToken && viewFromHash() === 'landing') {
            setView('app');
          }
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
    setTab(nextTab);
  }

  if (view === 'landing') {
    return (
      <LandingView
        isAuthenticated={!!accessToken}
        onOpenApp={() => { setView('app'); setTab('forecast'); }}
        onOpenAuth={() => {
          if (accessToken) {
            setView('app');
            setTab('account');
          } else {
            setView('auth');
          }
        }}
      />
    );
  }

  if (view === 'auth') {
    return (
      <AuthView
        bootstrap={bootstrap}
        supa={supa}
        onBackLanding={() => setView('landing')}
        onContinueGuest={() => { setView('app'); setTab('forecast'); }}
        onAuthenticated={() => { setView('app'); setTab('forecast'); }}
      />
    );
  }

  return (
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
      onOpenLanding={() => setView('landing')}
      onOpenAuth={() => setView('auth')}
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
        setView('landing');
      }}
    />
  );
}
