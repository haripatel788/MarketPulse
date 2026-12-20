import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Chrome, Github, KeyRound } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthMode, BootstrapResponse } from '../types';
import { BrandMark } from './BrandMark';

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
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const authEnabled = bootstrap.auth?.enabled;
  const hasGoogle = !!bootstrap.oauth?.google;
  const hasGithub = !!bootstrap.oauth?.github;

  function validate(): { email: string; password: string } | null {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Enter a valid email address.');
      return null;
    }
    if (!password) {
      setErrorMsg('Enter your password.');
      return null;
    }
    if (mode === 'signup' && password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return null;
    }
    return { email: trimmedEmail, password };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!supa) return;

    const creds = validate();
    if (!creds) return;

    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error } = await supa.auth.signInWithPassword(creds);
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        onAuthenticated();
      } else {
        const { data, error } = await supa.auth.signUp(creds);
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.session) {
          onAuthenticated();
        } else {
          setInfoMsg('Check your inbox to confirm your email address, then sign in.');
        }
      }
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot() {
    setErrorMsg('');
    setInfoMsg('');
    if (!supa) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Enter a valid email address above first, then click Reset password.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supa.auth.resetPasswordForEmail(trimmed, {
        redirectTo: `${window.location.origin}/`,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setInfoMsg('Password reset email sent. Open the link in your inbox to choose a new password.');
    } catch {
      setErrorMsg('Unable to send reset email right now.');
    } finally {
      setBusy(false);
    }
  }

  async function handleOAuth(provider: 'google' | 'github') {
    setErrorMsg('');
    if (!supa) return;
    setBusy(true);
    try {
      const { error } = await supa.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/` },
      });
      if (error) setErrorMsg(error.message);
    } catch {
      setErrorMsg('Unable to start sign-in right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="view">
      <div className="auth-split">
        <div className="auth-left">
          <div>
            <button type="button" className="brand" onClick={onBackLanding}>
              <span className="brand-mark"><BrandMark size={18} /></span>
              <span className="brand-name">MarketPulse</span>
            </button>
          </div>

          <div className="auth-left-mid">
            <h2>Calibrated volatility cones, synced to your account.</h2>
            <p>
              Sign in to unlock saved watchlists, a complete history of every forecast run, extended trading-day horizons, and direct assistant access.
            </p>
            <div className="auth-feature-list">
              <div><CheckCircle2 size={16} className="auth-feature-icon" aria-hidden="true" />Up to 30-day HAR(1, 5, 22) price cones</div>
              <div><CheckCircle2 size={16} className="auth-feature-icon" aria-hidden="true" />Persistent watchlists and forecast history</div>
              <div><CheckCircle2 size={16} className="auth-feature-icon" aria-hidden="true" />Assistant grounded directly in live runs</div>
            </div>
          </div>

          <div className="auth-foot">Sessions managed by Supabase Auth</div>
        </div>

        <main className="auth-right">
          <div className="auth-box">
            <div className="auth-head">
              <h1>{mode === 'signup' ? 'Create account' : 'Sign in'}</h1>
              <p>
                {mode === 'signup'
                  ? 'Save watchlists and unlock longer forecast horizons.'
                  : 'Enter your credentials to open the terminal.'}
              </p>
            </div>

            <div className="auth-mobile-summary">
              Sync watchlists, forecast history, and extended 1–30 day HAR volatility cones.
            </div>

            {!authEnabled ? (
              <div className="notice notice-muted">
                Authentication is not configured on this server. Set <code>SUPABASE_URL</code> and{' '}
                <code>SUPABASE_ANON_KEY</code>, then reload.
              </div>
            ) : (
              <div>
                <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signin'}
                    className={`auth-tab${mode === 'signin' ? ' active' : ''}`}
                    onClick={() => { setMode('signin'); setErrorMsg(''); setInfoMsg(''); }}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    className={`auth-tab${mode === 'signup' ? ' active' : ''}`}
                    onClick={() => { setMode('signup'); setErrorMsg(''); setInfoMsg(''); }}
                  >
                    Create account
                  </button>
                </div>

                <form onSubmit={handleSubmit} noValidate>
                  <div className="field">
                    <label htmlFor="accEmail">Email</label>
                    <input
                      id="accEmail"
                      className="input"
                      type="email"
                      autoComplete="username"
                      placeholder="name@domain.com"
                      value={email}
                      disabled={busy}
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
                      placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Your password'}
                      value={password}
                      disabled={busy}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>

                  {errorMsg && <div className="notice" role="alert">{errorMsg}</div>}
                  {infoMsg && <div className="notice notice-positive" role="status">{infoMsg}</div>}

                  <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                    {busy && <span className="spinner" aria-hidden="true" />}
                    {mode === 'signin'
                      ? (busy ? 'Signing in…' : 'Sign in')
                      : (busy ? 'Creating account…' : 'Create account')}
                  </button>
                </form>

                {(hasGoogle || hasGithub) && (
                  <>
                    <div className="auth-divider">or continue with</div>
                    <div className="auth-oauth-row">
                      {hasGoogle && (
                        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => handleOAuth('google')}>
                          <Chrome size={15} aria-hidden="true" />
                          Google
                        </button>
                      )}
                      {hasGithub && (
                        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => handleOAuth('github')}>
                          <Github size={15} aria-hidden="true" />
                          GitHub
                        </button>
                      )}
                    </div>
                  </>
                )}

                {mode === 'signin' && (
                  <div className="auth-forgot-wrap">
                    <button type="button" className="btn btn-quiet btn-sm btn-full" disabled={busy} onClick={handleForgot}>
                      <KeyRound size={13} aria-hidden="true" />
                      Reset password via email
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="auth-below-links">
            <button type="button" className="btn btn-quiet btn-sm" onClick={onBackLanding}>
              <ArrowLeft size={14} aria-hidden="true" />
              Back to overview
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onContinueGuest}>
              Continue as guest
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
