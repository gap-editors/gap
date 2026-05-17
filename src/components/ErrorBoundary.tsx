import { Component, ErrorInfo, ReactNode } from 'react';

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

  public render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div style={{
          width: '100vw',
          height: '100vh',
          backgroundColor: '#09090B',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'system-ui, sans-serif',
          padding: 20
        }}>
          <div style={{ textAlign: 'center', maxWidth: 600 }}>
            <h1 style={{ color: '#EF4444', marginBottom: 16 }}>Something went wrong</h1>
            <pre style={{
              color: '#A1A1AA',
              whiteSpace: 'pre-wrap',
              backgroundColor: '#18181B',
              padding: 16,
              borderRadius: 8,
              overflow: 'auto'
            }}>
              {this.state.error?.toString()}
            </pre>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
