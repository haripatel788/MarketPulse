import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Chrome, Eye, EyeOff, Github, MailCheck } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthMode, BootstrapResponse } from '../types';
import type { ThemePref } from '../theme';
import { ConeScene } from './ConeScene';
import { BrandMark, ThemeToggle } from './ui';

type Origin = { x: number; y: number };

interface AuthViewProps {
  bootstrap: BootstrapResponse;
  supa: SupabaseClient | null;
  initialMode: AuthMode;
  onBackLanding: () => void;
  onContinueGuest: (origin: Origin) => void;
  onAuthenticated: (kind: 'signin' | 'signup', email: string) => void;
  theme: 'dark' | 'light';
  onTheme: (p: ThemePref, origin: Origin) => void;
}

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) s++;
  return pw ? Math.max(1, s) : 0;
}

export function AuthView({ bootstrap, supa, initialMode, onBackLanding, onContinueGuest, onAuthenticated, theme, onTheme }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [confirmSent, setConfirmSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const authEnabled = bootstrap.auth?.enabled;
  const hasGoogle = !!bootstrap.oauth?.google;
  const hasGithub = !!bootstrap.oauth?.github;
  const isSignup = mode === 'signup';
  const pwScore = strength(password);

  function switchMode(next: AuthMode) {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  }

  function fail(msg: string) {
    setErrorMsg(msg);
    setShakeKey((k) => k + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!supa) return;
    const trimmed = email.trim();
    if (!trimmed || !password) return fail('Enter your email and password.');
    if (isSignup && password.length < 8) return fail('Use at least 8 characters for your password.');
    setBusy(true);
    try {
      if (isSignup) {
        const { data, error } = await supa.auth.signUp({ email: trimmed, password });
        if (error) return fail(error.message);
        if (data.session) onAuthenticated('signup', trimmed);
        else setConfirmSent(true);
      } else {
        const { error } = await supa.auth.signInWithPassword({ email: trimmed, password });
        if (error) return fail(error.message);
        onAuthenticated('signin', trimmed);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot() {
    setErrorMsg('');
    setInfoMsg('');
    if (!supa) return;
    const trimmed = email.trim();
    if (!trimmed) return fail('Enter your email first, then press “Forgot password?”.');
    const { error } = await supa.auth.resetPasswordForEmail(trimmed, { redirectTo: `${window.location.origin}/` });
    if (error) fail(error.message);
    else setInfoMsg('Check your inbox for a reset link.');
  }

  async function handleOAuth(provider: 'google' | 'github') {
    if (!supa) return;
    const { error } = await supa.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/` } });
    if (error) fail(error.message);
  }

  return (
    <section className="view auth">
      <aside className="auth-aside">
        <button type="button" className="brand" onClick={onBackLanding} style={{ position: 'relative', zIndex: 1 }}>
          <BrandMark /> MarketPulse
        </button>
        <div className="auth-aside-art"><ConeScene animateIn showLabels={false} seed={13} dailyVol={0.02} /></div>
        <div className="auth-aside-copy">
          <h2>Your ranges, saved and waiting.</h2>
          <p>A free account keeps your watchlist, your forecast history, and longer horizons in one place.</p>
          <ul className="auth-list">
            {['Forecast up to 14 trading days ahead', 'Watchlists that follow you across devices', 'An assistant that answers with real numbers'].map((t, i) => (
              <li key={t} style={{ '--i': i } as React.CSSProperties}><Check size={16} /> {t}</li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="auth-main">
        <div className="auth-top">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBackLanding}><ArrowLeft size={14} /> Home</button>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <ThemeToggle resolved={theme} onChange={onTheme} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={(e) => onContinueGuest({ x: e.clientX, y: e.clientY })}>
              Continue as guest <ArrowRight size={14} className="arrow" />
            </button>
          </div>
        </div>

        <div className="auth-center">
          <div className="auth-box">
            {confirmSent ? (
              <div className="swap" style={{ textAlign: 'center' }}>
                <div className="t-badge" style={{ width: 64, height: 64 }}><MailCheck size={26} /></div>
                <h1>Check your inbox</h1>
                <p className="auth-sub">We sent a confirmation link to <strong>{email.trim()}</strong>. Open it, then come back and sign in.</p>
                <button type="button" className="btn btn-primary btn-lg btn-full" onClick={() => { setConfirmSent(false); switchMode('signin'); }}>
                  Back to sign in
                </button>
              </div>
            ) : (
              <>
                <div key={mode} className="swap">
                  <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
                  <p className="auth-sub">{isSignup ? 'Free, and it takes about ten seconds.' : 'Sign in to pick up where you left off.'}</p>
                </div>

                {!authEnabled ? (
                  <div className="notice notice-info">
                    Accounts aren’t switched on for this server yet. You can still use the terminal as a guest.
                    <button type="button" className="btn btn-primary btn-full" style={{ marginTop: 12 }} onClick={(e) => onContinueGuest({ x: e.clientX, y: e.clientY })}>
                      Continue as guest <ArrowRight size={14} className="arrow" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate>
                    <div className={`seg${isSignup ? ' right' : ''}`} role="tablist">
                      <span className="seg-pill" />
                      <button type="button" role="tab" aria-selected={!isSignup} className={!isSignup ? 'active' : ''} onClick={() => switchMode('signin')}>Sign in</button>
                      <button type="button" role="tab" aria-selected={isSignup} className={isSignup ? 'active' : ''} onClick={() => switchMode('signup')}>Create account</button>
                    </div>

                    {(hasGoogle || hasGithub) && (
                      <>
                        <div className="oauth-row">
                          {hasGoogle && <button type="button" className="btn btn-secondary" onClick={() => handleOAuth('google')}><Chrome size={15} /> Google</button>}
                          {hasGithub && <button type="button" className="btn btn-secondary" onClick={() => handleOAuth('github')}><Github size={15} /> GitHub</button>}
                        </div>
                        <div className="divider">or with email</div>
                      </>
                    )}

                    <div className="field">
                      <label htmlFor="accEmail">Email</label>
                      <input id="accEmail" key={`e${shakeKey}`} className={`input${errorMsg && !email.trim() ? ' shake' : ''}`} type="email" autoComplete="username"
                        placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                    </div>
                    <div className="field">
                      <div className="field-row">
                        <label htmlFor="accPassword">Password</label>
                        {!isSignup && <button type="button" className="link" onClick={handleForgot}>Forgot password?</button>}
                      </div>
                      <div className="pw-wrap">
                        <input id="accPassword" key={`p${shakeKey}`} className={`input${errorMsg && email.trim() ? ' shake' : ''}`} type={showPw ? 'text' : 'password'}
                          autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder={isSignup ? 'At least 8 characters' : '••••••••'}
                          value={password} onChange={(e) => setPassword(e.target.value)} />
                        <button type="button" className="pw-eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                          {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {isSignup && <div className={`strength s${pwScore}`} aria-hidden="true"><span /><span /><span /><span /></div>}
                    </div>

                    {errorMsg && <div className="notice" key={`err${shakeKey}`}>{errorMsg}</div>}
                    {infoMsg && <div className="notice notice-success">{infoMsg}</div>}

                    <button type="submit" className={`btn btn-primary btn-lg btn-full${busy ? ' btn-loading' : ''}`} disabled={busy}>
                      {busy ? (isSignup ? 'Creating account' : 'Signing in') : (isSignup ? 'Create account' : 'Sign in')}
                      {!busy && <ArrowRight size={16} className="arrow" />}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
