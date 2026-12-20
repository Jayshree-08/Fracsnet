import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('ClariDue UI ErrorBoundary caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8F6F1] px-6 text-[#1F241D]">
          <div className="max-w-md rounded-2xl border border-[#DCE1D5] bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-bold text-[#1F241D]">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#525A4D]">
              ClariDue encountered an unexpected display error. Your saved company data is safe.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 rounded-lg bg-[#F5F7F2] px-3 py-2 text-xs text-[#5B6355]">
                {this.state.errorMessage}
              </p>
            )}
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[#3B4A2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2F3B22]"
              >
                Reload Page
              </button>
              <a
                href="/"
                className="rounded-lg border border-[#DCE1D5] bg-white px-4 py-2 text-xs font-semibold text-[#3B4A2B] hover:bg-[#F5F7F2]"
              >
                Go Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
