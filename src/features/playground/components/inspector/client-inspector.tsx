'use client';

import { useI18n } from '@/i18n/react';
import { KeyValue, Section } from '@/ui';
import type { ClientNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

export function ClientInspector({ node }: { node: ClientNode }) {
  const { t } = useI18n();
  const { client } = node.data;
  return (
    <>
      <InspectorHeader kind={t('node.client.kind')} name={client.name} color={NODE_COLORS.client} />
      <Section>
        <KeyValue label={t('inspector.client.user')} value={client.user} />
        <KeyValue label={t('inspector.client.product')} value={client.product} />
        <KeyValue label={t('inspector.client.hosts')} value={client.hosts.join(', ')} />
        <KeyValue label={t('inspector.client.connections')} value={client.connections} />
        <KeyValue label={t('inspector.client.publishRate')} value={`${client.publishRate} msg/s`} />
      </Section>
      <Section title={t('inspector.client.consumes', { count: client.consumes.length })}>
        {client.consumes.length === 0 && <p className={styles.muted}>{t('inspector.client.noConsumers')}</p>}
        {client.consumes.map((use) => (
          <KeyValue
            key={use.queue}
            label={use.queue}
            value={`${use.consumers}× · prefetch ${use.prefetch || '∞'} · ${use.manualAck ? t('inspector.ackManual') : t('inspector.ackAuto')}`}
          />
        ))}
      </Section>
      <p className={styles.muted}>{t('inspector.client.readOnly')}</p>
    </>
  );
}
