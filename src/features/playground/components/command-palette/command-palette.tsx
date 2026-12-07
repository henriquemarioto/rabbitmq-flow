'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '@/i18n/react';
import { cn } from '@/ui';
import { searchPalette, type PaletteItem } from '../../model/command-palette';
import styles from './command-palette.module.css';

interface CommandPaletteProps {
  items: readonly PaletteItem[];
  onRun(item: PaletteItem): void;
  onClose(): void;
}

/** Paleta de comandos (Ctrl/Cmd+K): busca filas, exchanges e ações; setas, Enter e Esc. */
export function CommandPalette({ items, onRun, onClose }: CommandPaletteProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const results = useMemo(() => searchPalette(items, query), [items, query]);
  const current = Math.min(active, Math.max(0, results.length - 1));

  // Mantém o item ativo visível ao navegar com as setas.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const run = (item: PaletteItem | undefined) => {
    if (!item || item.disabledReason) return;
    onClose();
    onRun(item);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + results.length) % Math.max(1, results.length));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(results[current]);
    } else if (event.key === 'Escape') {
      // Não deixa o Esc chegar à janela: fecharia também um diálogo aberto por baixo da paleta.
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <div className={styles.backdrop} onMouseDown={onClose}>
      <div role="dialog" aria-modal aria-label={t('palette.title')} className={styles.palette} onMouseDown={(e) => e.stopPropagation()}>
        <input
          className={styles.input}
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={results[current] ? `palette-${current}` : undefined}
          aria-label={t('palette.placeholder')}
          placeholder={t('palette.placeholder')}
          autoFocus
          maxLength={200}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <ul id="palette-list" role="listbox" className={styles.list} ref={list}>
          {results.length === 0 && <li className={styles.empty}>{t('palette.empty')}</li>}
          {results.map((item, index) => (
            <li
              key={item.id}
              id={`palette-${index}`}
              data-index={index}
              role="option"
              aria-selected={index === current}
              aria-disabled={item.disabledReason ? true : undefined}
              title={item.disabledReason}
              className={cn(styles.item, index === current && styles.active, item.disabledReason && styles.disabled)}
              onMouseMove={() => index !== current && setActive(index)}
              onClick={() => run(item)}
            >
              <span className={styles.label}>{item.label}</span>
              <span className={styles.kind}>{item.disabledReason ?? item.hint}</span>
            </li>
          ))}
        </ul>
        <p className={styles.hint}>{t('palette.hint')}</p>
      </div>
    </div>
  );
}
