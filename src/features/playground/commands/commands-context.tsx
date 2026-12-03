'use client';

import { createContext, useContext } from 'react';
import type { PlaygroundCommands } from './types';

export const CommandsContext = createContext<PlaygroundCommands | null>(null);

/** Comandos disponíveis para nós do canvas e inspector. */
export function useCommands(): PlaygroundCommands {
  const commands = useContext(CommandsContext);
  if (!commands) throw new Error('useCommands precisa estar dentro de <CommandsContext.Provider>');
  return commands;
}
