'use client';

import { useEdgesState, useNodesState } from '@xyflow/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Topology } from '@/shared/contracts';
import { useI18n } from '@/i18n/react';
import { playgroundApi } from '../api/playground-api';
import { buildEdges, buildNodes } from '../model/graph';
import { filterQuery, type ViewFilter } from '../model/view-filter';
import type { FlowEdge, PlaygroundNode } from '../model/graph-types';
import { usePolling } from './use-polling';

const REFRESH_MS = 1500;

/** Sincroniza periodicamente a topologia do servidor com o estado do canvas. */
export function usePlaygroundGraph(filter: ViewFilter) {
  const [topology, setTopology] = useState<Topology | null>(null);
  const [online, setOnline] = useState(true);
  const [nodes, setNodes, onNodesChange] = useNodesState<PlaygroundNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>([]);
  const { t } = useI18n();
  const query = filterQuery(filter);

  const refresh = useCallback(async () => {
    try {
      const next = await playgroundApi.topology(query);
      setOnline(true);
      setTopology(next);
      setNodes((previous) => buildNodes(next, previous));
      setEdges((previous) => buildEdges(next, previous, t));
    } catch {
      setOnline(false);
    }
  }, [setNodes, setEdges, t, query]);

  // Filtro novo: busca na hora, sem esperar o próximo ciclo (a primeira busca fica com o polling).
  const lastQuery = useRef(query);
  useEffect(() => {
    if (lastQuery.current === query) return;
    lastQuery.current = query;
    void refresh();
  }, [query, refresh]);

  /** Seleciona só o nó indicado (abre o inspector dele). */
  const select = useCallback(
    (id: string) => {
      setNodes((current) => current.map((node) => (node.selected === (node.id === id) ? node : { ...node, selected: node.id === id })));
      setEdges((current) => current.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)));
    },
    [setNodes, setEdges],
  );

  /** Esvazia o canvas (antes de recriar tudo, ex.: ao carregar um cenário). */
  const clear = useCallback(() => {
    setNodes([]);
    setEdges([]);
  }, [setNodes, setEdges]);

  usePolling(refresh, REFRESH_MS);

  return { topology, online, nodes, edges, onNodesChange, onEdgesChange, refresh, clear, select };
}
