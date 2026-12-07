'use client';

import { useCallback, useMemo, useState } from 'react';
import type { RoutingTestResult } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';
import { highlightFromRouting, type RoutingHighlight } from '../model/routing-highlight';

export interface RoutingTestInput {
  exchange: string;
  routingKey: string;
  headers: Record<string, string>;
}

export type RoutingTesterState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; input: RoutingTestInput; result: RoutingTestResult }
  | { status: 'error'; message: string };

/** Estado do testador de roteamento: painel aberto, último resultado e o destaque no canvas. */
export function useRoutingTester() {
  const [open, setOpen] = useState(false);
  /** Exchange sugerida ao abrir (ex.: a do inspector); muda a cada abertura. */
  const [preset, setPreset] = useState<{ exchange: string; at: number } | null>(null);
  const [state, setState] = useState<RoutingTesterState>({ status: 'idle' });

  const show = useCallback((exchange?: string) => {
    setOpen(true);
    if (exchange !== undefined) setPreset({ exchange, at: Date.now() });
  }, []);

  const clear = useCallback(() => setState({ status: 'idle' }), []);

  const close = useCallback(() => {
    setOpen(false);
    setState({ status: 'idle' });
  }, []);

  const test = useCallback(async (input: RoutingTestInput) => {
    setState({ status: 'loading' });
    try {
      const result = await playgroundApi.routing.test({ exchange: input.exchange, routingKey: input.routingKey, headers: JSON.stringify(input.headers) });
      setState({ status: 'done', input, result });
    } catch (error) {
      setState({ status: 'error', message: (error as Error).message });
    }
  }, []);

  const highlight = useMemo<RoutingHighlight | null>(
    () => (open && state.status === 'done' ? highlightFromRouting(state.result, state.input.exchange) : null),
    [open, state],
  );

  return { open, preset, state, show, close, clear, test, highlight };
}
