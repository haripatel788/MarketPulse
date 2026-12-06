import { LogOut } from 'lucide-react';

export type TransitionKind = 'signin' | 'signup' | 'signout';

export interface TransitionState {
  kind: TransitionKind;
  name?: string | null;
  key: number;
  leaving?: boolean;
}

export const TRANSITION_SWAP_MS = 600;
export const TRANSITION_LEAVE_MS = 1650;
export const TRANSITION_MS = 2550;

function Check() {
  return (
    <svg className="t-check" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const COPY: Record<TransitionKind, { title: (name?: string | null) => string; sub: string }> = {
  signin: { title: (n) => (n ? `Welcome back, ${n}` : 'Welcome back'), sub: 'Opening your workspace' },
  signup: { title: () => 'You’re in', sub: 'Account created. Setting up your workspace' },
  signout: { title: () => 'Signed out', sub: 'Your session has ended on this device' },
};

export function TransitionOverlay({ state }: { state: TransitionState }) {
  const c = COPY[state.kind];
  return (
    <div className={`transition${state.leaving ? ' leaving' : ''}`} key={state.key} role="status" aria-live="polite">
      <div className="transition-inner">
        <div className={`t-badge${state.kind === 'signout' ? ' ink' : ''}`}>
          {state.kind === 'signout' ? <LogOut size={28} /> : <Check />}
        </div>
        <h2>{c.title(state.name)}</h2>
        <p>{c.sub}</p>
        <div className="t-bar"><div /></div>
      </div>
    </div>
  );
}
