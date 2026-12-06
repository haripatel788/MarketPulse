import { useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, Chrome, Github, KeyRound, LogIn, UserPlus } from 'lucide-react';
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
    <section className="view">
      <div className="auth-shell">
        <div className="auth-topbar">
          <button type="button" className="btn btn-quiet btn-sm" onClick={onBackLanding}>
            <ArrowLeft size={13} />
            Overview
          </button>
          <button type="button" className="brand" onClick={onBackLanding}>
            <span className="brand-mark"><Activity size={15} /></span>
            <span className="brand-name">MarketPulse</span>
          </button>
        </div>

        <div className="auth-card">
          <div className="auth-card-head">
            <h1>{mode === 'signup' ? 'Create your account' : 'Sign in to MarketPulse'}</h1>
            <p>
              {mode === 'signup'
                ? 'Unlock saved watchlists, forecast history, and 14-day horizons.'
                : 'Access saved watchlists, forecast history, and extended horizons.'}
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
              <div className="auth-mode-switch">
                <button
                  type="button"
                  className={`auth-mode-btn${mode === 'signin' ? ' active' : ''}`}
                  onClick={() => { setMode('signin'); setErrorMsg(''); }}
                >
                  <LogIn size={13} />
                  Sign in
                </button>
                <button
                  type="button"
                  className={`auth-mode-btn${mode === 'signup' ? ' active' : ''}`}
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
                <button type="button" className="btn btn-primary btn-full" disabled={busy} onClick={handleSignIn}>
                  <LogIn size={13} />
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              ) : (
                <button type="button" className="btn btn-accent btn-full" disabled={busy} onClick={handleSignUp}>
                  <UserPlus size={13} />
                  {busy ? 'Creating…' : 'Create account'}
                </button>
              )}

              {(hasGoogle || hasGithub) && (
                <div>
                  <div className="auth-divider">or continue with</div>
                  <div className="auth-row">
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
                </div>
              )}

              <button type="button" className="btn btn-quiet btn-sm btn-full" style={{ marginTop: 14 }} onClick={handleForgot}>
                <KeyRound size={13} />
                Reset password via email
              </button>
              {forgotMsg && <div className="notice notice-muted" style={{ marginTop: 10, marginBottom: 0 }}>{forgotMsg}</div>}
            </div>
          )}
        </div>

        <div className="auth-foot">
          <span>Secured by Supabase JWT</span>
          <button type="button" className="btn btn-quiet btn-sm" onClick={onContinueGuest}>
            Continue as guest
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </section>
  );
}
