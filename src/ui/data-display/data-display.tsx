'use client';

import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/react';
import { cn } from '../cn';
import styles from './data-display.module.css';

export function Section({ title, action, children }: { title?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section}>
      {title && (
        <h4 className={styles.sectionTitle}>
          {title}
          {action}
        </h4>
      )}
      {children}
    </section>
  );
}

type Primitive = string | number | boolean | null | undefined;

/** Linha chave/valor. Valores vazios não são renderizados. */
export function KeyValue({ label, value }: { label: ReactNode; value: Primitive }) {
  const { t } = useI18n();
  if (value === null || value === undefined || value === '') return null;
  const display = typeof value === 'boolean' ? t(value ? 'common.yes' : 'common.no') : String(value);
  return (
    <div className={styles.kv}>
      <span className={styles.kvKey}>{label}</span>
      <b className={styles.kvValue}>{display}</b>
    </div>
  );
}

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className={styles.kbd}>{children}</kbd>;

export const CodeBlock = ({ children }: { children: ReactNode }) => <pre className={styles.code}>{children}</pre>;

export function StatusDot({ state, title }: { state: 'on' | 'off' | 'idle'; title?: string }) {
  return <span title={title} className={cn(styles.dot, state === 'on' && styles.dotOn, state === 'off' && styles.dotOff)} />;
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <h2 className={styles.emptyTitle}>{title}</h2>
      {children && <p className={styles.emptyText}>{children}</p>}
    </div>
  );
}
