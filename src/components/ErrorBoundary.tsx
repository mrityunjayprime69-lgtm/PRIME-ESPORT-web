import React from 'react';
import { PrimeWordmark } from './BrandLogo';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-6 text-center">
          <PrimeWordmark className="mb-8" />
          <div className="max-w-md w-full bg-[#111114] border border-white/10 p-8 chamfer-card">
            <h1
              className="text-3xl font-bold tracking-wide mb-3"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Something Went Wrong
            </h1>
            <p className="text-sm text-[#A1A1AA] mb-6 leading-relaxed">
              We hit an unexpected issue while loading this view. Your data remains safe.
            </p>
            <button
              onClick={() => window.location.assign('/')}
              className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm transition-colors cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
