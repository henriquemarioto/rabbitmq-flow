'use client';

import { useEffect, useRef } from 'react';

/**
 * Atalho global Ctrl+<tecla> (ou Cmd+<tecla> no macOS). Vale também dentro de campos de texto,
 * como em editores e navegadores (o atalho do navegador para a mesma tecla é suprimido).
 */
export function useModHotkey(key: string, handler: () => void): void {
  // O handler mais recente, sem reinstalar o listener a cada render.
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  }, [handler]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== key) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [key]);
}
