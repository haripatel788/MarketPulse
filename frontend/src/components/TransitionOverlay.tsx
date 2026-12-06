import { Activity, LogOut, UserRound } from 'lucide-react';

export type TransitionKind = 'signin' | 'signup' | 'terminal' | 'guest' | 'signout';

export interface TransitionState {
  kind: TransitionKind;
  name?: string | null;
  key: number;
}

export const TRANSITION_MS = 1700;
export const TRANSITION_SWAP_MS = 700;

function Check() {
  return (
    <svg className="t-check" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const COPY: Record<TransitionKind, { title: (name?: string | null) => string; sub: string; tone: '' | 'green' | 'ink' }> = {
  signin: { title: (n) => (n ? `Welcome back, ${n}` : 'Welcome back'), sub: 'Signed in. Loading your workspace…', tone: 'green' },
  signup: { title: () => 'Account created', sub: 'You’re all set. Setting up your workspace…', tone: 'green' },
  terminal: { title: () => 'Opening terminal', sub: 'Preparing the forecast workspace…', tone: '' },
  guest: { title: () => 'Continuing as guest', sub: 'Guest access: 7-day forecasts, 3 runs per day.', tone: '' },
  signout: { title: () => 'Signed out', sub: 'See you next time.', tone: 'ink' },
};

export function TransitionOverlay({ state }: { state: TransitionState }) {
  const c = COPY[state.kind];
  const icon =
    state.kind === 'signin' || state.kind === 'signup' ? <Check /> :
    state.kind === 'signout' ? <LogOut size={28} /> :
    state.kind === 'guest' ? <UserRound size={28} /> :
    <Activity size={30} />;

  return (
    <div className="transition" key={state.key} role="status" aria-live="polite">
      <div className="transition-inner">
        <div className={`t-badge ${c.tone}`}>{icon}</div>
        <h2>{c.title(state.name)}</h2>
        <p>{c.sub}</p>
        <div className="t-bar"><div /></div>
      </div>
    </div>
  );
}
