'use client';

import { Button, CodeBlock, KeyValue, Section } from '@/ui';
import { useCommands } from '../../commands/commands-context';
import type { ProducerNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

const BURST = 100;

export function ProducerInspector({ node }: { node: ProducerNode }) {
  const commands = useCommands();
  const { producer } = node.data;
  const routingKey = producer.target?.type === 'queue' ? producer.target.name : producer.routingKey || '(vazia)';

  return (
    <>
      <InspectorHeader kind="Producer" name={producer.name} color={NODE_COLORS.producer} />
      <Section>
        <KeyValue label="Destino" value={producer.target ? `${producer.target.type} "${producer.target.name}"` : '—'} />
        <KeyValue label="Routing key" value={routingKey} />
        <KeyValue label="Headers" value={Object.keys(producer.headers).length ? JSON.stringify(producer.headers) : null} />
        <KeyValue label="Taxa" value={`${producer.rate} msg/s`} />
        <KeyValue label="Persistente" value={producer.persistent} />
        <KeyValue label="Prioridade" value={producer.priority} />
        <KeyValue label="Expiration" value={producer.expiration !== null ? `${producer.expiration}ms` : null} />
        <KeyValue label="Publicadas" value={producer.published} />
        <KeyValue label="Rodando" value={producer.running} />
      </Section>
      <Section title="Payload">
        <CodeBlock>{producer.payload}</CodeBlock>
      </Section>
      <div className={styles.actions}>
        <Button variant={producer.running ? 'dark' : 'success'} block onClick={() => commands.producer.toggle(producer.id, !producer.running)}>
          {producer.running ? '■ Parar' : '▶ Publicar continuamente'}
        </Button>
        <Button block onClick={() => commands.producer.publish(producer.id, 1)}>
          Publicar 1
        </Button>
        <Button block onClick={() => commands.producer.publish(producer.id, BURST)}>
          Publicar {BURST} (burst)
        </Button>
        <Button variant="accent" block onClick={() => void commands.producer.edit(producer)}>
          Editar…
        </Button>
        <Button variant="danger" block onClick={() => void commands.removeNodes([node])}>
          Remover producer
        </Button>
      </div>
    </>
  );
}
