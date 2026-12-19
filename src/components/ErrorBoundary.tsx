import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex h-screen w-screen items-center justify-center bg-background p-6 text-foreground">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl shadow-black/30 ring-1 ring-inset ring-white/5 animate-in fade-in-0 zoom-in-95 duration-200">
            <div className="flex items-start gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-destructive/12 text-destructive ring-1 ring-inset ring-destructive/20">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-[15px] font-semibold tracking-tight">Something went wrong</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  An unexpected error occurred. Reloading usually fixes it.
                </p>
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-border/60 bg-secondary/40 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap break-words">
                  {this.state.error?.toString()}
                </pre>
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={this.handleReload}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-all hover:bg-primary/90 active:scale-[0.98]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reload
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
