'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

// Module scope: survives client-side navigation, resets on a full page load.
// A refresh therefore always starts a clean session (no PDFs preloaded).
let sessionResetDone = false;

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  }));

  useEffect(() => {
    if (sessionResetDone) return;
    sessionResetDone = true;
    fetch('/api?endpoint=reset', { method: 'POST' }).catch(() => {
      // Backend not up yet; nothing to reset.
    });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  );
}

