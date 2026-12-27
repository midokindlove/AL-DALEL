import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#0B0C0E] text-[#F4F1EA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#272930] bg-[#141518] p-8 rounded-xl">
            <h1 className="text-xl font-bold text-[#E89B2D] mb-2">
              AL DALEL — Error / حدث خطأ
            </h1>
            <p className="text-sm text-[#A19E95] leading-relaxed mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#E89B2D] text-[#0B0C0E] font-semibold text-sm rounded-lg hover:bg-[#F2AE4B] transition-colors"
            >
              Reload / إعادة التحميل
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
