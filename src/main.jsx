import React, { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './base.css';
import './typography.css';
import { initializeTypography } from './typography';
import { initializeTheme, readStoredTheme } from './theme/theme';
import { createTranslator } from './i18n';
import { recoverMissingChunk } from './renderer/chunkRecovery.mjs';

const App = lazy(() => import('./App'));
const SettingsApp = lazy(() => import('./SettingsApp'));
const ReleaseShowcaseCanvas = lazy(() => import('./components/whats-new/ReleaseShowcaseCanvas'));

initializeTypography();
initializeTheme();

window.addEventListener('error', (event) => {
  console.error('[CRITICAL WINDOW ERROR]', event.message, event.filename, event.lineno, event.error?.stack);
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('[UNHANDLED PROMISE REJECTION]', event.reason?.stack || event.reason);
});

class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    if (recoverMissingChunk(error, window)) return;
    console.error('[REACT RENDER CRASH]', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      const savedLang = (() => {
        try { return localStorage.getItem('twocode_lang') || navigator.language || 'en'; }
        catch { return 'en'; }
      })();
      const t = createTranslator(savedLang);
      const isLight = readStoredTheme() === 'light';
      return (
        <div style={{
          width: '100%',
          height: '100%',
          padding: '16px 20px',
          background: isLight ? '#f8fafc' : '#0d0d12',
          color: isLight ? '#dc2626' : '#ff6b6b',
          fontFamily: 'monospace',
          fontSize: '12px',
          overflow: 'auto',
          boxSizing: 'border-box'
        }}>
          <strong style={{ fontSize: '14px', display: 'block', marginBottom: '8px' }}>
            {t('errorBoundary.title')}
          </strong>
          <div style={{ whiteSpace: 'pre-wrap', color: isLight ? '#7f1d1d' : '#ffb4b4', marginBottom: '12px' }}>
            {String(this.state.error?.stack || this.state.error?.message || this.state.error)}
          </div>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: isLight ? '#0f172a' : '#2b2b36',
              color: '#ffffff',
              border: isLight ? '1px solid rgba(15,23,42,0.2)' : '1px solid rgba(255,255,255,0.2)',
              borderRadius: '8px',
              padding: '6px 14px',
              cursor: 'pointer'
            }}
          >
            {t('errorBoundary.reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const isShowcaseWindow = window.location.search.includes('window=showcase');
const isSettingsWindow =
  !isShowcaseWindow &&
  (window.location.search.includes('window=settings') ||
    window.location.hash.includes('settings'));

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <GlobalErrorBoundary>
      <Suspense fallback={null}>
        {isShowcaseWindow ? (
          <ReleaseShowcaseCanvas />
        ) : isSettingsWindow ? (
          <SettingsApp />
        ) : (
          <App />
        )}
      </Suspense>
    </GlobalErrorBoundary>
  </React.StrictMode>
);
