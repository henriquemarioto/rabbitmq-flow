'use client';

import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import { perSecond } from '../../model/format';
import type { QueueNode } from '../../model/graph-types';
import { QUEUE_ROLE_STYLE } from '../../model/queue-roles';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';
import { QueueMessages } from './queue-messages';

export function QueueInspector({ node }: { node: QueueNode }) {
  const commands = useCommands();
  const access = useAccess();
  const { queue, role, managed } = node.data;
  const modifyDenied = access.modify('queue', queue.name);
  const destroyDenied = access.destroy('queue', queue.name);
  const args = Object.entries(queue.arguments);

  return (
    <>
      <InspectorHeader kind={QUEUE_ROLE_STYLE[role].label} name={queue.name} color={QUEUE_ROLE_STYLE[role].color} />
      <Section>
        <KeyValue label="Origem" value={managed ? 'criada por este dashboard' : 'externa'} />
        <KeyValue label="Tipo" value={queue.type} />
        <KeyValue label="Estado" value={queue.state} />
        <KeyValue label="Durable" value={queue.durable} />
        <KeyValue label="Prontas (ready)" value={queue.ready} />
        <KeyValue label="Sem ack (unacked)" value={queue.unacked} />
        <KeyValue label="Consumers" value={queue.consumers} />
        <KeyValue label="Publish" value={`${perSecond(queue.ratePublish)} msg`} />
        <KeyValue label="Deliver" value={`${perSecond(queue.rateDeliver)} msg`} />
        <KeyValue label="Ack" value={`${perSecond(queue.rateAck)} msg`} />
        <KeyValue label="Redeliver" value={`${perSecond(queue.rateRedeliver)} msg`} />
        <KeyValue label="Dead letter exchange" value={queue.deadLetterExchange} />
        <KeyValue label="Dead letter routing key" value={queue.deadLetterRoutingKey} />
        <KeyValue label="Policy" value={queue.policy} />
      </Section>
      {args.length > 0 && (
        <Section title="Argumentos">
          {args.map(([key, value]) => (
            <KeyValue key={key} label={key} value={String(value)} />
          ))}
        </Section>
      )}
      {(modifyDenied || destroyDenied) && <p className={styles.muted}>{modifyDenied ?? destroyDenied}</p>}
      <div className={styles.actions}>
        <Button variant="primary" block disabled={!!modifyDenied} onClick={() => void commands.queue.publish(queue)}>
          Publicar mensagem…
        </Button>
        <Button block disabled={!!destroyDenied} onClick={() => void commands.queue.purge(queue.name)}>
          Purge (esvaziar)
        </Button>
        {queue.deadLetterExchange ? (
          <Button block disabled={!!modifyDenied} onClick={() => void commands.queue.removeDeadLetter(queue.name)}>
            Remover DLX
          </Button>
        ) : (
          <Button block disabled={!!modifyDenied} onClick={() => void commands.queue.createDeadLetterQueue(queue.name)}>
            Criar DLX + DLQ
          </Button>
        )}
        <Button variant="danger" block disabled={!!destroyDenied} onClick={() => void commands.removeNodes([node])}>
          Remover fila
        </Button>
      </div>
      <QueueMessages key={queue.name} queue={queue.name} denied={modifyDenied} />
    </>
  );
}
