'use client';

import { parseNodeId } from '@/domain/layout';
import { Button, KeyValue, Section } from '@/ui';
import { useCommands } from '../../commands/commands-context';
import type { EdgeKind, FlowEdge } from '../../model/graph-types';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

const TITLES: Record<EdgeKind, string> = {
  publish: 'Publicação',
  binding: 'Binding',
  consume: 'Consumo',
  deadLetter: 'Dead Letter',
  alternate: 'Alternate Exchange',
};

export function EdgeInspector({ edge }: { edge: FlowEdge }) {
  const { removeEdges } = useCommands();
  const data = edge.data;
  if (!data) return null;
  const { link } = data;

  return (
    <>
      <InspectorHeader kind="Conexão" name={TITLES[link.kind]} color={data.color} />
      <Section>
        <KeyValue label="De" value={parseNodeId(edge.source).key} />
        <KeyValue label="Para" value={parseNodeId(edge.target).key} />
        {link.kind === 'binding' ? (
          <>
            <KeyValue label="Routing key" value={link.binding.routingKey === '' ? '(vazia)' : link.binding.routingKey} />
            <KeyValue label="Destino" value={link.binding.destinationType} />
            {Object.keys(link.binding.arguments).length > 0 && <KeyValue label="Argumentos" value={JSON.stringify(link.binding.arguments)} />}
          </>
        ) : (
          <KeyValue label="Info" value={data.label} />
        )}
      </Section>
      {link.kind === 'alternate' ? (
        <p className={styles.muted}>A alternate exchange é um argumento fixo da exchange; para mudar, recrie a exchange.</p>
      ) : (
        <Button variant="danger" block onClick={() => void removeEdges([edge])}>
          Remover conexão
        </Button>
      )}
    </>
  );
}
