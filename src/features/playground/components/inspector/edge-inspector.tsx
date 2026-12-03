'use client';

import { parseNodeId } from '@/domain/layout';
import type { MessageKey } from '@/i18n';
import { useI18n } from '@/i18n/react';
import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import type { EdgeKind, FlowEdge } from '../../model/graph-types';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

const TITLES: Record<EdgeKind, MessageKey> = {
  publish: 'edge.publish',
  binding: 'edge.binding',
  consume: 'edge.consume',
  deadLetter: 'edge.deadLetter',
  alternate: 'edge.alternate',
  client: 'edge.client',
};

export function EdgeInspector({ edge }: { edge: FlowEdge }) {
  const { removeEdges } = useCommands();
  const { t } = useI18n();
  const { readOnly } = useAccess();
  const data = edge.data;
  if (!data) return null;
  const { link } = data;

  return (
    <>
      <InspectorHeader kind={t('edge.connection')} name={t(TITLES[link.kind])} color={data.color} />
      <Section>
        <KeyValue label={t('edge.from')} value={parseNodeId(edge.source).key} />
        <KeyValue label={t('edge.to')} value={parseNodeId(edge.target).key} />
        {link.kind === 'binding' ? (
          <>
            <KeyValue label="Routing key" value={link.binding.routingKey === '' ? t('common.emptyValue') : link.binding.routingKey} />
            <KeyValue label={t('inspector.target')} value={link.binding.destinationType} />
            {Object.keys(link.binding.arguments).length > 0 && <KeyValue label={t('inspector.arguments')} value={JSON.stringify(link.binding.arguments)} />}
          </>
        ) : (
          <KeyValue label="Info" value={data.label} />
        )}
      </Section>
      {link.kind === 'alternate' || link.kind === 'client' ? (
        <p className={styles.muted}>{t(link.kind === 'client' ? 'edge.clientHint' : 'edge.alternateHint')}</p>
      ) : (
        <Button variant="danger" block disabled={!!readOnly} title={readOnly ?? undefined} onClick={() => void removeEdges([edge])}>
          {t('edge.remove')}
        </Button>
      )}
    </>
  );
}
