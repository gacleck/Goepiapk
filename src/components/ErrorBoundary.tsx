import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kendala saat memuat data aplikasi.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = `Akses data (${parsed.operationType || 'read'}): ${parsed.error}`;
        }
      } catch {
        // Keep raw message if not JSON
      }

      return (
        <div className="min-h-screen bg-[#FAF6F2] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#4A2E1B]/12 p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-[#4A2E1B]">
              Koneksi Data Perlu Dimuat Ulang
            </h2>
            <p className="mt-2 text-sm text-[#4A2E1B]/75 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full py-2.5 px-4 rounded-xl bg-[#4A2E1B] text-white text-sm font-medium hover:bg-[#3A2314] transition-colors"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
