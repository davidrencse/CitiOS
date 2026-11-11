'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { ConnectionSetup } from '../lib/components/ConnectionSetup';
import { ConnectionSettingsContext, ConnectionStatus, EMPTY_CONNECTIONS } from '../lib/hooks/useConnectionSettings';

// Module scope: survives client-side navigation, resets on a full page load.
// A refresh therefore always starts a clean session (no PDFs preloaded).
let sessionResetDone = false;

export function Providers({ children }: { children: React.ReactNode }) {
  const [connections, setConnections] = useState<ConnectionStatus>(EMPTY_CONNECTIONS);
  const [checking, setChecking] = useState(true);
  const [setupOpen, setSetupOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const openSettings = useCallback(() => setSetupOpen(true), []);

  const loadConnections = useCallback(async () => {
    setChecking(true);
    setConnectionError('');
    try {
      const response = await fetch('/backend/settings', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('Connection failed');
      const result: ConnectionStatus = await response.json();
      const token = result.mapbox_token || EMPTY_CONNECTIONS.mapbox_token;
      setConnections({ ...result, mapbox_token: token, mapbox_configured: !!token });
      const ready = result.openai_configured && !!token;
      const skipped = localStorage.getItem('citios.setup-skipped') === 'true';
      setSetupOpen(!ready && !skipped);
      setEntered(ready || skipped);
    } catch {
      setConnectionError('The local API is unavailable. Start CitiOS with start.bat, then retry.');
      setSetupOpen(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { loadConnections(); }, [loadConnections]);

  const continueToWorkspace = (saved?: ConnectionStatus) => {
    if (saved) {
      const token = saved.mapbox_token || EMPTY_CONNECTIONS.mapbox_token;
      setConnections({ ...saved, mapbox_token: token, mapbox_configured: !!token });
      localStorage.removeItem('citios.setup-skipped');
    } else {
      localStorage.setItem('citios.setup-skipped', 'true');
    }
    setEntered(true);
    setSetupOpen(false);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  }));

  useEffect(() => {
    if (!entered || sessionResetDone) return;
    sessionResetDone = true;
    fetch('/api?endpoint=reset', { method: 'POST' }).catch(() => {
      // Backend not up yet; nothing to reset.
    });
  }, [entered]);

  return (
    <QueryClientProvider client={queryClient}>
      <ConnectionSettingsContext.Provider value={{ ...connections, openSettings }}>
        {checking && !entered ? (
          <main className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400" role="status">Opening CitiOS…</main>
        ) : setupOpen ? (
          <ConnectionSetup status={connections} initialError={connectionError} returning={entered} onSaved={continueToWorkspace} onSkip={() => continueToWorkspace()} onRetry={loadConnections} />
        ) : null}
        {entered && <div hidden={setupOpen}>{children}</div>}
      </ConnectionSettingsContext.Provider>
    </QueryClientProvider>
  );
}

