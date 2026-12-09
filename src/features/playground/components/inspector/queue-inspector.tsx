'use client';

import { useState } from 'react';
import { useI18n } from '@/i18n/react';
import type { Topology } from '@/shared/contracts';
import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import { perSecond } from '../../model/format';
import type { QueueNode } from '../../model/graph-types';
import { QUEUE_ROLE_STYLE } from '../../model/queue-roles';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';
import { CodeDialog } from './code-dialog';
import { QueueInsights } from './queue-insights';
import { QueueMessages } from './queue-messages';

export function QueueInspector({ node, topology }: { node: QueueNode; topology: Topology }) {
  const commands = useCommands();
  const access = useAccess();
  const { t } = useI18n();
  const { queue, role, managed, alerts } = node.data;
  const modifyDenied = access.modify('queue', queue.name);
  const destroyDenied = access.destroy('queue', queue.name);
  const args = Object.entries(queue.arguments);
  const [showCode, setShowCode] = useState(false);

  return (
    <>
      <InspectorHeader kind={t(QUEUE_ROLE_STYLE[role].label)} name={queue.name} color={QUEUE_ROLE_STYLE[role].color} />
      {alerts.length > 0 && (
        <Section title={t('alerts.count', { count: alerts.length })}>
          {alerts.map((kind) => (
            <p key={kind} className={styles.alert}>
              <b>⚠ {t(`alert.${kind}`)}</b> {t(`alert.${kind}.hint`)}
            </p>
          ))}
        </Section>
      )}
      <Section>
        <KeyValue label={t('inspector.origin')} value={t(managed ? 'inspector.originManaged' : 'inspector.originExternal')} />
        <KeyValue label={t('form.type')} value={queue.type} />
        <KeyValue label={t('inspector.state')} value={queue.state} />
        <KeyValue label="Durable" value={queue.durable} />
        <KeyValue label={t('inspector.ready')} value={queue.ready} />
        <KeyValue label={t('inspector.unacked')} value={queue.unacked} />
        <KeyValue label="Consumers" value={queue.consumers} />
        <KeyValue label="Publish" value={`${perSecond(queue.ratePublish)} msg`} />
        <KeyValue label="Deliver" value={`${perSecond(queue.rateDeliver)} msg`} />
        <KeyValue label="Ack" value={`${perSecond(queue.rateAck)} msg`} />
        <KeyValue label="Redeliver" value={`${perSecond(queue.rateRedeliver)} msg`} />
        <KeyValue label="Dead letter exchange" value={queue.deadLetterExchange} />
        <KeyValue label="Dead letter routing key" value={queue.deadLetterRoutingKey} />
        <KeyValue label="Policy" value={queue.policy} />
      </Section>
      <QueueInsights key={`insights:${queue.name}`} queue={queue} role={role} topology={topology} />
      {args.length > 0 && (
        <Section title={t('inspector.arguments')}>
          {args.map(([key, value]) => (
            <KeyValue key={key} label={key} value={String(value)} />
          ))}
        </Section>
      )}
      {(modifyDenied || destroyDenied) && <p className={styles.muted}>{modifyDenied ?? destroyDenied}</p>}
      <div className={styles.actions}>
        <Button variant="primary" block disabled={!!modifyDenied} onClick={() => void commands.queue.publish(queue)}>
          {t('inspector.publishMessage')}
        </Button>
        {/* Em DLQs, reprocessar é a ação principal. */}
        <Button
          variant={role === 'deadLetter' ? 'success' : 'secondary'}
          block
          disabled={!!destroyDenied || queue.ready === 0}
          title={destroyDenied ?? undefined}
          onClick={() => void commands.queue.moveMessages(queue)}
        >
          {t('move.button')}
        </Button>
        <Button block disabled={!!destroyDenied} onClick={() => void commands.queue.purge(queue.name)}>
          {t('inspector.purge')}
        </Button>
        {queue.deadLetterExchange ? (
          <Button block disabled={!!modifyDenied} onClick={() => void commands.queue.removeDeadLetter(queue.name)}>
            {t('removeDeadLetter.confirm')}
          </Button>
        ) : (
          <Button block disabled={!!modifyDenied} onClick={() => void commands.queue.createDeadLetterQueue(queue.name)}>
            {t('inspector.createDlq')}
          </Button>
        )}
        <Button block onClick={() => setShowCode(true)}>
          {t('codegen.open')}
        </Button>
        <Button variant="danger" block disabled={!!destroyDenied} onClick={() => void commands.removeNodes([node])}>
          {t('inspector.removeQueue')}
        </Button>
      </div>
      {showCode && (
        <CodeDialog
          target={{ kind: 'queue', queue, bindings: topology.bindings.filter((b) => b.destinationType === 'queue' && b.destination === queue.name) }}
          onClose={() => setShowCode(false)}
        />
      )}
      <QueueMessages key={queue.name} queue={queue.name} denied={modifyDenied} />
    </>
  );
}
