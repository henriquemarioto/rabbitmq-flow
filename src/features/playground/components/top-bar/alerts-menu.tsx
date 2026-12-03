'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/i18n/react';
import { cn } from '@/ui';
import type { QueueAlert } from '../../model/alerts';
import styles from './alerts-menu.module.css';

/** Contador de alertas com a lista das filas afetadas; clicar leva até a fila. */
export function AlertsMenu({ alerts, onFocus }: { alerts: readonly QueueAlert[]; onFocus(nodeId: string): void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Fecha ao clicar fora.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const danger = alerts.some((a) => a.severity === 'danger');
  return (
    <div className={styles.wrap} ref={ref}>
      <button
        type="button"
        className={cn(styles.button, alerts.length === 0 ? styles.ok : danger ? styles.danger : styles.warning)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        disabled={alerts.length === 0}
        title={alerts.length === 0 ? t('alerts.none') : undefined}
      >
        {alerts.length === 0 ? `✓ ${t('alerts.none')}` : `⚠ ${t('alerts.count', { count: alerts.length })}`}
      </button>
      {open && alerts.length > 0 && (
        <ul className={styles.menu}>
          {alerts.map((alert) => (
            <li key={`${alert.nodeId}|${alert.kind}`}>
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  setOpen(false);
                  onFocus(alert.nodeId);
                }}
              >
                <span className={alert.severity === 'danger' ? styles.dotDanger : styles.dotWarning} />
                <b>{alert.queue}</b>
                <span>{t(`alert.${alert.kind}`)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
