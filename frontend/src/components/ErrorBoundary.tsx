import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected UI error occurred.' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep UI clean without leaking stack traces in production
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="page-shell">
          <section className="hero-dark">
            <p className="hero-eyebrow">Avizaa DPP</p>
            <h1 className="hero-title">Something went wrong</h1>
            <p className="hero-subtitle" style={{ marginBottom: 18 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn btn-hero"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
            >
              Return Home
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
