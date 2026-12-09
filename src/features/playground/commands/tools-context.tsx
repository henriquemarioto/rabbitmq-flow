'use client';

import { createContext, useContext } from 'react';

/** Ferramentas de inspeção da área de trabalho (abertas pela barra do topo, pelo inspector ou por atalhos). */
export interface PlaygroundTools {
  /** Abre o testador de roteamento, opcionalmente já com uma exchange escolhida. */
  openRoutingTester(exchange?: string): void;
  /** Abre o painel de saúde (só administradores). */
  openHealth(): void;
  /** Abre o diff de ambientes (só administradores). */
  openDiff(): void;
}

const noop: PlaygroundTools = { openRoutingTester: () => undefined, openHealth: () => undefined, openDiff: () => undefined };

export const ToolsContext = createContext<PlaygroundTools>(noop);

export function useTools(): PlaygroundTools {
  return useContext(ToolsContext);
}
