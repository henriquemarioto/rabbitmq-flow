'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ConnectionsPage } from '@/shared/contracts';
import { connectionsApi } from '../api/connections-api';

/** Lista de conexões da tela inicial; `reload` depois de cada comando. */
export function useConnections() {
  const [page, setPage] = useState<ConnectionsPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setPage(await connectionsApi.page());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    connectionsApi
      .page()
      .then((next) => !cancelled && setPage(next))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  return { page, error, reload };
}
