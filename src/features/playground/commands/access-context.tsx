'use client';

import { createContext, useContext } from 'react';
import { buildAccess, type AccessView } from '../model/access';

export const AccessContext = createContext<AccessView>(buildAccess(null));

/** Regras de proteção do broker (o que pode ser alterado/apagado e por quê). */
export function useAccess(): AccessView {
  return useContext(AccessContext);
}
