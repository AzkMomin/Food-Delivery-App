// Last line of defence: a friendly screen instead of a blank page.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/Button.tsx';
import { t } from '../lib/i18n.ts';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui]', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="boot-screen">
        <h1>{t('Something went wrong')}</h1>
        <p>{t('Please reload the page. If it keeps happening, contact support.')}</p>
        <Button onClick={() => window.location.reload()}>{t('Reload')}</Button>
      </div>
    );
  }
}
