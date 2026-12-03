'use client';

import { useI18n } from '@/i18n/react';
import { Button, CodeBlock, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import type { ProducerNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

const BURST = 100;

export function ProducerInspector({ node }: { node: ProducerNode }) {
  const commands = useCommands();
  const { producer } = node.data;
  const { t } = useI18n();
  const { readOnly } = useAccess();
  const routingKey = producer.target?.type === 'queue' ? producer.target.name : producer.routingKey || t('common.emptyValue');

  return (
    <>
      <InspectorHeader kind="Producer" name={producer.name} color={NODE_COLORS.producer} />
      <Section>
        <KeyValue label={t('inspector.target')} value={producer.target ? `${producer.target.type} "${producer.target.name}"` : '—'} />
        <KeyValue label="Routing key" value={routingKey} />
        <KeyValue label="Headers" value={Object.keys(producer.headers).length ? JSON.stringify(producer.headers) : null} />
        <KeyValue label={t('inspector.rate')} value={`${producer.rate} msg/s`} />
        <KeyValue label={t('inspector.persistent')} value={producer.persistent} />
        <KeyValue label={t('form.priority')} value={producer.priority} />
        <KeyValue label="Expiration" value={producer.expiration !== null ? `${producer.expiration}ms` : null} />
        <KeyValue label={t('inspector.published')} value={producer.published} />
        <KeyValue label={t('inspector.running')} value={producer.running} />
      </Section>
      <Section title="Payload">
        <CodeBlock>{producer.payload}</CodeBlock>
      </Section>
      <div className={styles.actions}>
        <Button variant={producer.running ? 'dark' : 'success'} block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => commands.producer.toggle(producer.id, !producer.running)}>
          {producer.running ? `■ ${t('common.stop')}` : `▶ ${t('node.producer.continuous')}`}
        </Button>
        <Button block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => commands.producer.publish(producer.id, 1)}>
          {t('inspector.publishOne')}
        </Button>
        <Button block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => commands.producer.publish(producer.id, BURST)}>
          {t('inspector.publishBurst', { count: BURST })}
        </Button>
        <Button variant="accent" block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => void commands.producer.edit(producer)}>
          {t('common.edit')}
        </Button>
        <Button variant="danger" block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => void commands.removeNodes([node])}>
          {t('inspector.removeProducer')}
        </Button>
      </div>
    </>
  );
}
