'use client';

import { useEdgesState, useNodesState } from '@xyflow/react';
import { useCallback, useState } from 'react';
import type { Topology } from '@/shared/contracts';
import { useI18n } from '@/i18n/react';
import { playgroundApi } from '../api/playground-api';
import { buildEdges, buildNodes } from '../model/graph';
import type { FlowEdge, PlaygroundNode } from '../model/graph-types';
import { usePolling } from './use-polling';

const REFRESH_MS = 1500;

/** Sincroniza periodicamente a topologia do servidor com o estado do canvas. */
export function usePlaygroundGraph() {
  const [topology, setTopology] = useState<Topology | null>(null);
  const [online, setOnline] = useState(true);
  const [nodes, setNodes, onNodesChange] = useNodesState<PlaygroundNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const { t } = useI18n();

  const refresh = useCallback(async () => {
    try {
      const next = await playgroundApi.topology();
      setOnline(true);
      setTopology(next);
      setNodes((previous) => buildNodes(next, previous));
      setEdges((previous) => buildEdges(next, previous, t));
    } catch {
      setOnline(false);
    }
  }, [setNodes, setEdges, t]);

  /** Esvazia o canvas (antes de recriar tudo, ex.: ao carregar um cenário). */
  const clear = useCallback(() => {
    setNodes([]);
    setEdges([]);
  }, [setNodes, setEdges]);

  usePolling(refresh, REFRESH_MS);

  return { topology, online, nodes, edges, onNodesChange, onEdgesChange, refresh, clear };
}
