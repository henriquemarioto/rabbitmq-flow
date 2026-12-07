'use client';

import { useEffect, useRef } from 'react';
import { setViewedConnection, type ViewedConnection } from '@/shared/api/http-client';
import type { Topology } from '@/shared/contracts';

/**
 * Amarra a tela à conexão (vhost e sessão) da primeira topologia recebida: as escritas seguintes levam
 * essa conexão nos headers, e o servidor as recusa se a ativa tiver mudado (ex.: em outra aba).
 * Se uma topologia de outra conexão ou de outra sessão chegar (a conexão ativa foi editada e
 * recriada), `onChanged` remonta a tela do zero. `onBound` avisa quando a tela se amarrou.
 */
export function useViewedConnection(topology: Topology | null, onChanged: () => void, onBound?: (topology: Topology) => void): void {
  const viewed = useRef<ViewedConnection | null>(null);
  useEffect(() => {
    if (!topology) return;
    const seen = viewedOf(topology);
    if (!viewed.current) {
      viewed.current = seen;
      setViewedConnection(seen);
      onBound?.(topology);
      return;
    }
    const current = viewed.current;
    if (current.id !== seen.id || current.vhost !== seen.vhost || current.epoch !== seen.epoch) onChanged();
  }, [topology, onChanged, onBound]);
}

export const viewedOf = (topology: Topology): ViewedConnection => ({
  id: topology.settings.connection.id,
  vhost: topology.settings.vhost,
  epoch: topology.settings.connection.epoch,
});
