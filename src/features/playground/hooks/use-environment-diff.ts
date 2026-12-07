'use client';

import { useCallback, useEffect, useState } from 'react';
import { connectionsApi } from '@/features/connections';
import type { ConnectionSummary, TopologyDiffView } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';

export type DiffState = { status: 'idle' } | { status: 'loading' } | { status: 'done'; view: TopologyDiffView } | { status: 'error'; message: string };

/**
 * Diálogo do diff de ambientes: conexões salvas, a escolhida (de início, a primeira que não é a ativa),
 * os vhosts dela (sugestões) e o resultado da comparação.
 */
export function useEnvironmentDiff(activeId: string) {
  const [connections, setConnections] = useState<ConnectionSummary[] | null>(null);
  const [target, setTarget] = useState('');
  const [vhosts, setVhosts] = useState<string[]>([]);
  const [state, setState] = useState<DiffState>({ status: 'idle' });

  // Falhar ao listar vhosts não impede digitar um.
  const loadVhosts = useCallback((id: string) => {
    connectionsApi
      .vhosts({ id })
      .then((list) => setVhosts(list.vhosts))
      .catch(() => setVhosts([]));
  }, []);

  useEffect(() => {
    connectionsApi
      .page()
      .then((page) => {
        setConnections(page.connections);
        const first = page.connections.find((c) => c.id !== activeId) ?? page.connections[0];
        if (first) {
          setTarget(first.id);
          loadVhosts(first.id);
        }
      })
      .catch((error: Error) => {
        setConnections([]);
        setState({ status: 'error', message: error.message });
      });
  }, [activeId, loadVhosts]);

  const choose = useCallback(
    (id: string) => {
      setTarget(id);
      setVhosts([]);
      if (id) loadVhosts(id);
    },
    [loadVhosts],
  );

  const compare = useCallback(async (id: string, vhost: string) => {
    setState({ status: 'loading' });
    try {
      setState({ status: 'done', view: await playgroundApi.diff({ with: id, ...(vhost ? { vhost } : {}) }) });
    } catch (error) {
      setState({ status: 'error', message: (error as Error).message });
    }
  }, []);

  return { connections, target, choose, vhosts, state, compare };
}
