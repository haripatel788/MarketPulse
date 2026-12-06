import { useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, CheckCircle2, Chrome, Github, KeyRound, LogIn, UserPlus } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthMode, BootstrapResponse } from '../types';

interface AuthViewProps {
  bootstrap: BootstrapResponse;
  supa: SupabaseClient | null;
  onBackLanding: () => void;
  onContinueGuest: () => void;
  onAuthenticated: () => void;
}

export function AuthView({ bootstrap, supa, onBackLanding, onContinueGuest, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const authEnabled = bootstrap.auth?.enabled;
  const hasGoogle = !!bootstrap.oauth?.google;
  const hasGithub = !!bootstrap.oauth?.github;

  async function handleSignIn() {
    setErrorMsg('');
    if (!supa) return;
    setBusy(true);
    try {
      const { error } = await supa.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      onAuthenticated();
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp() {
    setErrorMsg('');
    if (!supa) return;
    setBusy(true);
    try {
      const { data, error } = await supa.auth.signUp({ email: email.trim(), password });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      if (data.session) {
        onAuthenticated();
      } else {
        setErrorMsg('Check your email to confirm the account, then sign in.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot() {
    setForgotMsg('');
    if (!supa) return;
    const trimmed = email.trim();
    if (!trimmed) {
      setForgotMsg('Enter your email above first, then click Reset password.');
      return;
    }
    const { error } = await supa.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/`,
    });
    if (error) {
      setForgotMsg(error.message);
      return;
    }
    setForgotMsg('Password reset email sent. Open the link in your inbox to set a new password.');
  }

  async function handleOAuth(provider: 'google' | 'github') {
    if (!supa) return;
    const { error } = await supa.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) setErrorMsg(error.message);
  }

  return (
    <section className="view grid-backdrop">
      <div className="auth-split">
        <div className="auth-left">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button type="button" className="brand" onClick={onBackLanding}>
              <span className="brand-mark"><Activity size={15} /></span>
              <span className="brand-name">MarketPulse</span>
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onBackLanding}>
              <ArrowLeft size={13} />
              Overview
            </button>
          </div>

          <div className="auth-left-mid">
            <div className="pulse-tag">
              <span className="pulse-dot" />
              TERMINAL ACCESS
            </div>
            <h2>Calibrated volatility cones, synced to your account.</h2>
            <p>
              Sign in to unlock persistent watchlists, an audit log of every HAR forecast run, extended trading-day horizons, and direct Quant Assistant access.
            </p>
            <div className="auth-feature-list">
              <div><CheckCircle2 size={14} color="#34d399" />Up to 30-day HAR(1, 5, 22) price cones</div>
              <div><CheckCircle2 size={14} color="#34d399" />Persistent Supabase watchlists &amp; run history</div>
              <div><CheckCircle2 size={14} color="#34d399" />Groq-powered assistant wired to live forecasts</div>
            </div>
          </div>

          <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)' }}>
            JWT sessions managed by Supabase Auth
          </div>
        </div>

        <div className="auth-right">
          <div className="auth-box">
            <div style={{ marginBottom: 20 }}>
              <h1 style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', marginBottom: 4 }}>
                {mode === 'signup' ? 'Create account' : 'Sign in'}
              </h1>
              <p style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                {mode === 'signup'
                  ? 'Start with saved watchlists and 14-day horizons.'
                  : 'Enter your credentials to open the terminal.'}
              </p>
            </div>

            {!authEnabled ? (
              <div className="notice notice-muted">
                Authentication is not configured on this server. Set{' '}
                <code style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>SUPABASE_URL</code> and{' '}
                <code style={{ fontFamily: 'var(--mono)', fontSize: 11 }}>SUPABASE_ANON_KEY</code>, then reload.
              </div>
            ) : (
              <div>
                <div className="auth-tabs">
                  <button
                    type="button"
                    className={`auth-tab${mode === 'signin' ? ' active' : ''}`}
                    onClick={() => { setMode('signin'); setErrorMsg(''); }}
                  >
                    <LogIn size={13} />
                    Sign in
                  </button>
                  <button
                    type="button"
                    className={`auth-tab${mode === 'signup' ? ' active' : ''}`}
                    onClick={() => { setMode('signup'); setErrorMsg(''); }}
                  >
                    <UserPlus size={13} />
                    Create account
                  </button>
                </div>

                <div className="field">
                  <label htmlFor="accEmail">Email</label>
                  <input
                    id="accEmail"
                    className="input"
                    type="email"
                    autoComplete="username"
                    placeholder="name@domain.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="accPassword">Password</label>
                  <input
                    id="accPassword"
                    className="input"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (mode === 'signin') void handleSignIn();
                        else void handleSignUp();
                      }
                    }}
                  />
                </div>

                {errorMsg && <div className="notice">{errorMsg}</div>}

                {mode === 'signin' ? (
                  <button type="button" className="btn btn-cyan btn-full" disabled={busy} onClick={handleSignIn}>
                    <LogIn size={13} />
                    {busy ? 'Signing in…' : 'Sign in'}
                  </button>
                ) : (
                  <button type="button" className="btn btn-cyan btn-full" disabled={busy} onClick={handleSignUp}>
                    <UserPlus size={13} />
                    {busy ? 'Creating…' : 'Create account'}
                  </button>
                )}

                {(hasGoogle || hasGithub) && (
                  <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                    {hasGoogle && (
                      <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => handleOAuth('google')}>
                        <Chrome size={13} />
                        Google
                      </button>
                    )}
                    {hasGithub && (
                      <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => handleOAuth('github')}>
                        <Github size={13} />
                        GitHub
                      </button>
                    )}
                  </div>
                )}

                <button type="button" className="btn btn-quiet btn-sm btn-full" style={{ marginTop: 12 }} onClick={handleForgot}>
                  <KeyRound size={13} />
                  Reset password via email
                </button>
                {forgotMsg && <div className="notice notice-muted" style={{ marginTop: 10, marginBottom: 0 }}>{forgotMsg}</div>}
              </div>
            )}
          </div>

          <div style={{ width: '100%', maxWidth: 400, marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onBackLanding}>
              <ArrowLeft size={13} />
              Overview
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onContinueGuest}>
              Continue as guest
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
