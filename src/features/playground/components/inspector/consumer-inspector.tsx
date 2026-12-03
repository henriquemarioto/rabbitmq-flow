'use client';

import { useI18n } from '@/i18n/react';
import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import type { ConsumerNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

export function ConsumerInspector({ node }: { node: ConsumerNode }) {
  const commands = useCommands();
  const { consumer } = node.data;
  const { t } = useI18n();
  const { readOnly } = useAccess();

  return (
    <>
      <InspectorHeader kind="Consumer" name={consumer.name} color={NODE_COLORS.consumer} />
      <Section>
        <KeyValue label={t('inspector.queue')} value={consumer.queue ?? '—'} />
        <KeyValue label={t('inspector.active')} value={consumer.active} />
        <KeyValue label="Prefetch" value={consumer.prefetch} />
        <KeyValue label="Ack" value={t(consumer.autoAck ? 'inspector.ackAuto' : 'inspector.ackManual')} />
        <KeyValue label={t('inspector.processing')} value={`${consumer.processingMs}ms`} />
        <KeyValue label={t('inspector.failRate')} value={`${consumer.failRate}%`} />
        <KeyValue label={t('inspector.onFailure')} value={consumer.failAction === 'requeue' ? 'nack + requeue' : 'nack → dead-letter'} />
      </Section>
      <Section title={t('inspector.statistics')}>
        <KeyValue label={t('inspector.received')} value={consumer.stats.received} />
        <KeyValue label="Ack" value={consumer.stats.acked} />
        <KeyValue label={t('inspector.rejected')} value={consumer.stats.rejected} />
        <KeyValue label="Requeue" value={consumer.stats.requeued} />
      </Section>
      <div className={styles.actions}>
        <Button variant={consumer.active ? 'dark' : 'success'} block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => commands.consumer.toggle(consumer.id, !consumer.active)}>
          {consumer.active ? `■ ${t('common.stop')}` : `▶ ${t('node.consumer.consume')}`}
        </Button>
        <Button variant="accent" block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => void commands.consumer.edit(consumer)}>
          {t('common.edit')}
        </Button>
        <Button variant="danger" block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => void commands.removeNodes([node])}>
          {t('inspector.removeConsumer')}
        </Button>
      </div>
    </>
  );
}
