import type { Topology } from '@/shared/contracts';
import styles from './broker-stats.module.css';

/** Resumo do broker, flutuando no canto do canvas. */
export function BrokerStats({ topology }: { topology: Topology }) {
  const stats = [
    { label: 'Exchanges', value: topology.exchanges.length },
    { label: 'Filas', value: topology.queues.length },
    { label: 'Mensagens', value: topology.queues.reduce((sum, q) => sum + q.messages, 0) },
    { label: 'Producers', value: topology.producers.length },
    { label: 'Consumers', value: topology.consumers.length },
  ];
  return (
    <section className={styles.card} aria-label="Resumo do broker">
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
