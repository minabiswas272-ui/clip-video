import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { extractErrorMessage } from '../lib/errorUtils';
import { LOCAL_STORAGE_KEYS } from '../lib/localStorage';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: extractErrorMessage(
        error,
        'An unexpected application error occurred.'
      ),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack);
  }

  private handleResetAndReload = () => {
    try {
      window.localStorage.removeItem(LOCAL_STORAGE_KEYS.WORKSPACE);
      window.localStorage.removeItem(LOCAL_STORAGE_KEYS.VIDEO_PREFS);
    } catch {
      // Ignore storage access restrictions
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0F17] text-[#F1F5F9] flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-md w-full bg-[#111827] border border-[#7F1D1D] rounded-xl p-5 sm:p-6 space-y-4 overflow-hidden">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5 min-w-0 flex-1">
                <h1 className="font-display text-lg font-semibold text-white">
                  Something went wrong
                </h1>
                <p className="text-sm text-[#CBD5E1] leading-relaxed break-words [overflow-wrap:anywhere]">
                  {this.state.errorMessage}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Reload Page</span>
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-[#0B0F17] hover:bg-[#161E2E] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Clear Cache &amp; Reload</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
