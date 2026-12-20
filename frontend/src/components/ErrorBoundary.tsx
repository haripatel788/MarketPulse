import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MarketPulse render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-fallback">
          <div className="error-card">
            <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>Something went wrong</h1>
            <p className="muted" style={{ marginBottom: 20 }}>
              An unexpected display error occurred. Reload the page to continue.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload MarketPulse
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
