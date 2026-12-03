'use client';

import { useEffect, useState } from 'react';
import { EMPTY_FILTER, loadFilter, saveFilter, type ViewFilter } from '../model/view-filter';

const DEBOUNCE_MS = 300;

const initial = (): ViewFilter => (typeof window === 'undefined' ? EMPTY_FILTER : loadFilter());

/**
 * Filtro do canvas: `filter` acompanha o que o usuário digita;
 * `applied` é a versão (com debounce) enviada ao servidor.
 */
export function useViewFilter() {
  // No servidor não há localStorage. Nada do filtro é renderizado antes da primeira topologia
  // (a barra só aparece depois), então ler aqui não causa diferença de hidratação.
  const [filter, setFilter] = useState<ViewFilter>(initial);
  const [applied, setApplied] = useState<ViewFilter>(initial);

  useEffect(() => {
    const handle = setTimeout(() => {
      setApplied(filter);
      saveFilter(filter);
    }, DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [filter]);

  return { filter, applied, setFilter };
}
