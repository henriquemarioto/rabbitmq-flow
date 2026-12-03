'use client';

import { useState } from 'react';
import { EVENT_TYPES, type EventType } from '@/domain/events/app-event';
import { useI18n } from '@/i18n/react';
import type { AppEvent } from '@/shared/contracts';
import { cn } from '@/ui';
import styles from './event-log.module.css';

const EVENT_STYLE: Record<EventType, { label: string; color: string }> = {
  published: { label: 'publish', color: 'var(--orange)' },
  consumed: { label: 'deliver', color: 'var(--blue)' },
  acked: { label: 'ack', color: 'var(--green)' },
  rejected: { label: 'reject', color: 'var(--red)' },
  requeued: { label: 'requeue', color: 'var(--yellow)' },
  returned: { label: 'returned', color: 'var(--violet)' },
  info: { label: 'info', color: 'var(--paper)' },
  error: { label: 'error', color: 'var(--pink)' },
};

const VISIBLE_LIMIT = 200;

interface EventLogProps {
  events: readonly AppEvent[];
  onClear(): void;
}

/** Log de eventos em tempo real, com filtro por tipo. */
export function EventLog({ events, onClear }: EventLogProps) {
  const [open, setOpen] = useState(false); // minimizado por padrão: o canvas é o foco
  const [hidden, setHidden] = useState<ReadonlySet<EventType>>(new Set());
  const { t, f } = useI18n();

  const toggleType = (type: EventType) =>
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });

  const visible = events.filter((event) => !hidden.has(event.type)).slice(-VISIBLE_LIMIT).reverse();

  return (
    <section className={styles.log}>
      <div className={styles.head}>
        <button type="button" className={styles.toggle} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? '▾' : '▸'} {t('log.title')}
        </button>
        <span className={styles.count}>{t('log.count', { count: events.length })}</span>
        <div className={styles.filters}>
          {EVENT_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className={cn(styles.chip, hidden.has(type) && styles.off)}
              style={{ background: EVENT_STYLE[type].color }}
              onClick={() => toggleType(type)}
            >
              {EVENT_STYLE[type].label}
            </button>
          ))}
        </div>
        <button type="button" className={styles.clear} onClick={onClear}>
          {t('log.clear')}
        </button>
      </div>
      {open && (
        <div className={styles.body}>
          {visible.length === 0 && <div className={styles.empty}>{t('log.empty')}</div>}
          {visible.map((event) => (
            <div key={event.id} className={styles.row}>
              <span className={styles.time}>{new Date(event.ts).toLocaleTimeString()}</span>
              <span className={styles.type} style={{ background: EVENT_STYLE[event.type].color }}>
                {EVENT_STYLE[event.type].label}
              </span>
              <span className={styles.source}>{event.source}</span>
              <span>{f(event.message)}</span>
              {event.payload && <code className={styles.payload}>{event.payload}</code>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
