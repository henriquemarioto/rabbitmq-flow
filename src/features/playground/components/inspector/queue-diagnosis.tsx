'use client';

import type { QueueDiagnosis as Diagnosis } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { cn, Section } from '@/ui';
import styles from './queue-insights.module.css';

/** Problemas prováveis da fila, cada um com a explicação e o que fazer. */
export function QueueDiagnosis({ items }: { items: readonly Diagnosis[] }) {
  const { t } = useI18n();
  return (
    <Section title={t('diagnosis.title')}>
      {items.length === 0 && <p className={styles.muted}>{t('diagnosis.none')}</p>}
      <ul className={styles.diagnoses}>
        {items.map((item) => (
          <li key={item.kind} className={cn(styles.diagnosis, styles[item.severity])}>
            <b>{t(`diagnosis.${item.kind}.title`)}</b>
            <span>{t(`diagnosis.${item.kind}.hint`)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
