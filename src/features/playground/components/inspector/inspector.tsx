'use client';

import type { Topology } from '@/shared/contracts';
import type { Selection } from '../../model/selection';
import { ClientInspector } from './client-inspector';
import { ConsumerInspector } from './consumer-inspector';
import { EdgeInspector } from './edge-inspector';
import { ExchangeInspector } from './exchange-inspector';
import styles from './inspector.module.css';
import { ProducerInspector } from './producer-inspector';
import { QueueInspector } from './queue-inspector';

/** Painel de detalhes do item selecionado. */
export function Inspector({ selection, topology }: { selection: Selection; topology: Topology | null }) {
  return <aside className={styles.panel}>{topology && <InspectorContent selection={selection} topology={topology} />}</aside>;
}

function InspectorContent({ selection, topology }: { selection: Selection; topology: Topology }) {
  if (selection.type === 'edge') return <EdgeInspector edge={selection.edge} />;

  const { node } = selection;
  switch (node.type) {
    case 'producer':
      return <ProducerInspector node={node} />;
    case 'exchange':
      return <ExchangeInspector node={node} bindings={topology.bindings} />;
    case 'queue':
      return <QueueInspector node={node} topology={topology} />;
    case 'consumer':
      return <ConsumerInspector node={node} />;
    case 'client':
      return <ClientInspector node={node} />;
  }
}
