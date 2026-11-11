'use client';

import { createContext, useContext } from 'react';

export interface ConnectionStatus {
  openai_configured: boolean;
  mapbox_configured: boolean;
  parallel_configured: boolean;
  mapbox_token: string;
}

export const EMPTY_CONNECTIONS: ConnectionStatus = {
  openai_configured: false,
  mapbox_configured: false,
  parallel_configured: false,
  mapbox_token: process.env.NEXT_PUBLIC_MAPBOX_TOKEN || '',
};

export const ConnectionSettingsContext = createContext({
  ...EMPTY_CONNECTIONS,
  openSettings: () => {},
});

export const useConnectionSettings = () => useContext(ConnectionSettingsContext);
