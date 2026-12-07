import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="bg-white p-8 rounded-xl border border-[#FBEBEA] shadow-xs text-center my-4">
          <div className="w-12 h-12 rounded-full bg-[#FBEBEA] text-[#A8271F] flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[#17202A]">
            {this.props.fallbackTitle || 'Something went wrong displaying this view'}
          </h3>
          <p className="text-xs text-[#5C6670] mt-1 max-w-md mx-auto">
            {this.props.fallbackMessage ||
              'A rendering issue occurred. Stage data or workflow configuration might be incomplete. The rest of the application remains functional.'}
          </p>
          {this.state.error && (
            <div className="mt-3 p-2 bg-[#F3F4F1] text-[11px] font-mono text-[#A8271F] rounded border border-[#E3E5E0] max-w-lg mx-auto overflow-x-auto text-left">
              {this.state.error.message}
            </div>
          )}
          <button
            onClick={this.handleReset}
            className="mt-4 inline-flex items-center px-3.5 py-1.5 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
