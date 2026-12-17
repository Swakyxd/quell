import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ErrorBoundary from './components/ErrorBoundary';
import App from './App';
import './index.css';
import { applyStoredTheme } from './components/ThemeToggle';

applyStoredTheme(); // before the first paint, so dark-mode users don't see a white flash

const queryClient = new QueryClient({
  defaultOptions: {
    // Don't retry 4xx errors (they won't fix themselves); retry network/5xx once.
    queries: { retry: (count, err) => count < 1 && !(err.status >= 400 && err.status < 500) },
  },
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ToastProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ToastProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
