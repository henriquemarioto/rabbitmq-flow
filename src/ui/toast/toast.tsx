'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import styles from './toast.module.css';

export type ToastKind = 'info' | 'ok' | 'error';

interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

type Notify = (text: string, kind?: ToastKind) => void;

const DURATION_MS: Record<ToastKind, number> = { info: 3000, ok: 3000, error: 6000 };
const ToastContext = createContext<Notify | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const sequence = useRef(0);

  const notify = useCallback<Notify>((text, kind = 'info') => {
    const id = ++sequence.current;
    setItems((current) => [...current, { id, text, kind }]);
    setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), DURATION_MS[kind]);
  }, []);

  const value = useMemo(() => notify, [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={styles.viewport} role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={cn(styles.toast, styles[item.kind])}>
            {item.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): Notify {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error('useToast precisa estar dentro de <ToastProvider>');
  return notify;
}
