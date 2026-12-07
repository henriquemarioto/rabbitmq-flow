'use client';

import { useEffect, useRef } from 'react';
import { setViewedConnection } from '@/shared/api/http-client';
import type { Topology } from '@/shared/contracts';

/**
 * Amarra a tela à conexão (e vhost) da primeira topologia recebida: as escritas seguintes levam
 * essa conexão nos headers, e o servidor as recusa se a ativa tiver mudado (ex.: em outra aba).
 * Se uma topologia de outra conexão chegar, `onChanged` remonta a tela do zero.
 */
export function useViewedConnection(topology: Topology | null, onChanged: () => void): void {
  const viewed = useRef<{ id: string; vhost: string } | null>(null);
  useEffect(() => {
    if (!topology) return;
    const seen = { id: topology.settings.connection.id, vhost: topology.settings.vhost };
    if (!viewed.current) {
      viewed.current = seen;
      setViewedConnection(seen);
      return;
    }
    if (viewed.current.id !== seen.id || viewed.current.vhost !== seen.vhost) onChanged();
  }, [topology, onChanged]);
}
