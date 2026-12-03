'use client';

import { Button, KeyValue, Section } from '@/ui';
import { useCommands } from '../../commands/commands-context';
import type { ConsumerNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

export function ConsumerInspector({ node }: { node: ConsumerNode }) {
  const commands = useCommands();
  const { consumer } = node.data;

  return (
    <>
      <InspectorHeader kind="Consumer" name={consumer.name} color={NODE_COLORS.consumer} />
      <Section>
        <KeyValue label="Fila" value={consumer.queue ?? '—'} />
        <KeyValue label="Ativo" value={consumer.active} />
        <KeyValue label="Prefetch" value={consumer.prefetch} />
        <KeyValue label="Ack" value={consumer.autoAck ? 'automático' : 'manual'} />
        <KeyValue label="Processamento" value={`${consumer.processingMs}ms`} />
        <KeyValue label="Taxa de falha" value={`${consumer.failRate}%`} />
        <KeyValue label="Ao falhar" value={consumer.failAction === 'requeue' ? 'nack + requeue' : 'nack → dead-letter'} />
      </Section>
      <Section title="Estatísticas">
        <KeyValue label="Recebidas" value={consumer.stats.received} />
        <KeyValue label="Ack" value={consumer.stats.acked} />
        <KeyValue label="Rejeitadas" value={consumer.stats.rejected} />
        <KeyValue label="Requeue" value={consumer.stats.requeued} />
      </Section>
      <div className={styles.actions}>
        <Button variant={consumer.active ? 'dark' : 'success'} block onClick={() => commands.consumer.toggle(consumer.id, !consumer.active)}>
          {consumer.active ? '■ Parar' : '▶ Consumir'}
        </Button>
        <Button variant="accent" block onClick={() => void commands.consumer.edit(consumer)}>
          Editar…
        </Button>
        <Button variant="danger" block onClick={() => void commands.removeNodes([node])}>
          Remover consumer
        </Button>
      </div>
    </>
  );
}
