import { useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, CheckCircle2, Chrome, Github, MailCheck } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthMode, BootstrapResponse } from '../types';

interface AuthViewProps {
  bootstrap: BootstrapResponse;
  supa: SupabaseClient | null;
  initialMode: AuthMode;
  onBackLanding: () => void;
  onContinueGuest: () => void;
  onAuthenticated: (kind: 'signin' | 'signup', email: string) => void;
}

export function AuthView({ bootstrap, supa, initialMode, onBackLanding, onContinueGuest, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [confirmSent, setConfirmSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const authEnabled = bootstrap.auth?.enabled;
  const hasGoogle = !!bootstrap.oauth?.google;
  const hasGithub = !!bootstrap.oauth?.github;
  const isSignup = mode === 'signup';

  function switchMode(next: AuthMode) {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!supa) return;
    const trimmed = email.trim();
    if (!trimmed || !password) {
      setErrorMsg('Enter your email and password.');
      return;
    }
    if (isSignup && password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      if (isSignup) {
        const { data, error } = await supa.auth.signUp({ email: trimmed, password });
        if (error) return setErrorMsg(error.message);
        if (data.session) onAuthenticated('signup', trimmed);
        else setConfirmSent(true);
      } else {
        const { error } = await supa.auth.signInWithPassword({ email: trimmed, password });
        if (error) return setErrorMsg(error.message);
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
    if (!trimmed) {
      setErrorMsg('Enter your email first, then click “Forgot password?”.');
      return;
    }
    const { error } = await supa.auth.resetPasswordForEmail(trimmed, { redirectTo: `${window.location.origin}/` });
    if (error) setErrorMsg(error.message);
    else setInfoMsg('Password reset email sent. Open the link in your inbox to set a new password.');
  }

  async function handleOAuth(provider: 'google' | 'github') {
    if (!supa) return;
    const { error } = await supa.auth.signInWithOAuth({ provider, options: { redirectTo: `${window.location.origin}/` } });
    if (error) setErrorMsg(error.message);
  }

  return (
    <section className="view auth">
      <aside className="auth-aside">
        <button type="button" className="brand" onClick={onBackLanding}>
          <span className="brand-mark"><Activity size={16} /></span>
          MarketPulse
        </button>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h2>Honest price ranges, saved to your account.</h2>
          <p>Free accounts unlock longer horizons, saved watchlists, and a history of every forecast you run.</p>
          <div className="auth-points">
            <div><CheckCircle2 size={16} color="#a5b4fc" />Forecast up to 14 trading days ahead</div>
            <div><CheckCircle2 size={16} color="#a5b4fc" />Watchlists that sync across devices</div>
            <div><CheckCircle2 size={16} color="#a5b4fc" />AI assistant grounded in live forecasts</div>
          </div>
        </div>
        <span style={{ fontSize: 12.5, color: '#94a3b8', position: 'relative', zIndex: 1 }}>Secured by Supabase Auth</span>
      </aside>

      <div className="auth-main">
        <div className="auth-top">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBackLanding}>
            <ArrowLeft size={14} /> Back
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onContinueGuest}>
            Skip, continue as guest <ArrowRight size={14} />
          </button>
        </div>

        <div className="auth-center">
          <div className="auth-box">
            {confirmSent ? (
              <div style={{ textAlign: 'center' }}>
                <div className="empty-icon"><MailCheck size={22} /></div>
                <h1>Check your inbox</h1>
                <p className="muted" style={{ margin: '6px 0 24px' }}>
                  We sent a confirmation link to <strong>{email.trim()}</strong>. Click it, then sign in.
                </p>
                <button type="button" className="btn btn-primary btn-full" onClick={() => { setConfirmSent(false); switchMode('signin'); }}>
                  Back to sign in
                </button>
              </div>
            ) : (
              <>
                <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
                <p>{isSignup ? 'Free forever. No credit card needed.' : 'Sign in to pick up where you left off.'}</p>

                {!authEnabled ? (
                  <div className="notice notice-info">
                    Accounts aren’t configured on this server (set <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code>).
                    You can still use the terminal as a guest.
                    <button type="button" className="btn btn-primary btn-full" style={{ marginTop: 12 }} onClick={onContinueGuest}>
                      Continue as guest
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate>
                    {(hasGoogle || hasGithub) && (
                      <>
                        <div className="oauth-row">
                          {hasGoogle && (
                            <button type="button" className="btn btn-secondary" onClick={() => handleOAuth('google')}>
                              <Chrome size={15} /> Google
                            </button>
                          )}
                          {hasGithub && (
                            <button type="button" className="btn btn-secondary" onClick={() => handleOAuth('github')}>
                              <Github size={15} /> GitHub
                            </button>
                          )}
                        </div>
                        <div className="divider">or with email</div>
                      </>
                    )}

                    <div className="field">
                      <label htmlFor="accEmail">Email</label>
                      <input id="accEmail" className="input" type="email" autoComplete="username" placeholder="you@example.com"
                        value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                    </div>
                    <div className="field">
                      <div className="field-row">
                        <label htmlFor="accPassword">Password</label>
                        {!isSignup && <button type="button" className="link" onClick={handleForgot}>Forgot password?</button>}
                      </div>
                      <input id="accPassword" className="input" type="password"
                        autoComplete={isSignup ? 'new-password' : 'current-password'}
                        placeholder={isSignup ? 'At least 8 characters' : '••••••••'}
                        value={password} onChange={(e) => setPassword(e.target.value)} />
                    </div>

                    {errorMsg && <div className="notice">{errorMsg}</div>}
                    {infoMsg && <div className="notice notice-success">{infoMsg}</div>}

                    <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={busy}>
                      {busy ? (isSignup ? 'Creating account…' : 'Signing in…') : (isSignup ? 'Create account' : 'Sign in')}
                    </button>

                    <div className="auth-switch">
                      {isSignup ? 'Already have an account? ' : 'New to MarketPulse? '}
                      <button type="button" className="link" onClick={() => switchMode(isSignup ? 'signin' : 'signup')}>
                        {isSignup ? 'Sign in' : 'Create an account'}
                      </button>
                    </div>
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
