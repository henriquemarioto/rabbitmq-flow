'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/react';
import styles from './tools-menu.module.css';

export interface ToolItem {
  key: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  /** Link de download (ex.: definitions.json): o item vira um `<a download>` em vez de chamar `onSelect`. */
  href?: string;
  onSelect?(): void;
}

/** Menu "Ferramentas": agrupa ações de inspeção sem lotar a barra do topo. */
export function ToolsMenu({ items }: { items: readonly ToolItem[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Fecha ao clicar fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={styles.wrap} ref={ref}>
      <button type="button" className={styles.button} aria-haspopup="menu" aria-expanded={open} title={t('topbar.toolsTitle')} onClick={() => setOpen(!open)}>
        {t('topbar.tools')} ▾
      </button>
      {open && (
        <ul className={styles.menu} role="menu">
          {items.map((item) => (
            <li key={item.key} role="none">
              {item.href && !item.disabled ? (
                <a role="menuitem" className={styles.item} href={item.href} download onClick={() => setOpen(false)}>
                  <b>{item.label}</b>
                  {item.hint && <span className={styles.hint}>{item.hint}</span>}
                </a>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className={styles.item}
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect?.();
                  }}
                >
                  <b>{item.label}</b>
                  {item.hint && <span className={styles.hint}>{item.hint}</span>}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
