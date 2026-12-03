'use client';

import { useI18n } from '@/i18n/react';
import type { Topology } from '@/shared/contracts';
import styles from './broker-stats.module.css';

/** Resumo do que está no canvas, flutuando no canto. */
export function BrokerStats({ topology }: { topology: Topology }) {
  const { t } = useI18n();
  const stats = [
    { label: 'Exchanges', value: topology.exchanges.length },
    { label: t('stats.queues'), value: topology.queues.length },
    { label: t('stats.messages'), value: topology.queues.reduce((sum, q) => sum + q.messages, 0) },
    { label: 'Producers', value: topology.producers.length },
    { label: 'Consumers', value: topology.consumers.length },
    { label: t('stats.applications'), value: topology.clients.length },
  ];
  return (
    <section className={styles.card} aria-label={t('stats.label')}>
      <h3 className={styles.title}>Broker</h3>
      <dl className={styles.list}>
        {stats.map(({ label, value }) => (
          <div key={label} className={styles.row}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
