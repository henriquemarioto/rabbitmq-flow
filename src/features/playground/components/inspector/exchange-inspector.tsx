'use client';

import type { Binding } from '@/domain/broker';
import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import { perSecond } from '../../model/format';
import type { ExchangeNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

export function ExchangeInspector({ node, bindings }: { node: ExchangeNode; bindings: readonly Binding[] }) {
  const commands = useCommands();
  const access = useAccess();
  const { exchange, managed } = node.data;
  const modifyDenied = access.modify('exchange', exchange.name);
  const destroyDenied = access.destroy('exchange', exchange.name);
  const outgoing = bindings.filter((b) => b.source === exchange.name);
  const describe = (b: Binding) =>
    exchange.type === 'headers' ? JSON.stringify(b.arguments) : exchange.type === 'fanout' ? '*' : b.routingKey || '(vazia)';

  return (
    <>
      <InspectorHeader kind="Exchange" name={exchange.name} color={NODE_COLORS.exchange} />
      <Section>
        <KeyValue label="Origem" value={managed ? 'criada por este dashboard' : 'externa'} />
        <KeyValue label="Tipo" value={exchange.type} />
        <KeyValue label="Durable" value={exchange.durable} />
        <KeyValue label="Auto-delete" value={exchange.autoDelete} />
        <KeyValue label="Internal" value={exchange.internal} />
        <KeyValue label="Alternate exchange" value={exchange.alternateExchange} />
        <KeyValue label="Entrada" value={`${perSecond(exchange.rateIn)} msg`} />
        <KeyValue label="Saída" value={`${perSecond(exchange.rateOut)} msg`} />
      </Section>
      <Section title={`Bindings (${outgoing.length})`}>
        {outgoing.length === 0 && <p className={styles.muted}>Nenhum. Mensagens publicadas aqui serão descartadas (ou devolvidas, com mandatory).</p>}
        {outgoing.map((b) => (
          <KeyValue key={`${b.destinationType}:${b.destination}:${b.propertiesKey}`} label={`→ ${b.destination}`} value={describe(b)} />
        ))}
      </Section>
      {(modifyDenied || destroyDenied) && <p className={styles.muted}>{modifyDenied ?? destroyDenied}</p>}
      <div className={styles.actions}>
        <Button variant="primary" block disabled={!!modifyDenied} onClick={() => void commands.exchange.publish(exchange)}>
          Publicar mensagem…
        </Button>
        <Button variant="danger" block disabled={!!destroyDenied} onClick={() => void commands.removeNodes([node])}>
          Remover exchange
        </Button>
      </div>
    </>
  );
}
