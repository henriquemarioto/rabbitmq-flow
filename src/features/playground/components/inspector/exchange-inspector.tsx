'use client';

import { useState } from 'react';
import { exchangeTypeName, type Binding } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { Button, KeyValue, Section } from '@/ui';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import { useTools } from '../../commands/tools-context';
import { perSecond } from '../../model/format';
import type { ExchangeNode } from '../../model/graph-types';
import { NODE_COLORS } from '../../model/theme';
import { CodeDialog } from './code-dialog';
import { InspectorHeader } from './inspector-header';
import styles from './inspector.module.css';

export function ExchangeInspector({ node, bindings }: { node: ExchangeNode; bindings: readonly Binding[] }) {
  const commands = useCommands();
  const tools = useTools();
  const access = useAccess();
  const { t } = useI18n();
  const { exchange, managed } = node.data;
  const modifyDenied = access.modify('exchange', exchange.name);
  const destroyDenied = access.destroy('exchange', exchange.name);
  const outgoing = bindings.filter((b) => b.source === exchange.name);
  const [showCode, setShowCode] = useState(false);
  const describe = (b: Binding) =>
    exchange.type === 'headers' ? JSON.stringify(b.arguments) : exchange.type === 'fanout' ? '*' : b.routingKey || t('common.emptyValue');

  return (
    <>
      <InspectorHeader kind="Exchange" name={exchange.name} color={NODE_COLORS.exchange} />
      <Section>
        <KeyValue label={t('inspector.origin')} value={t(managed ? 'inspector.originManaged' : 'inspector.originExternal')} />
        <KeyValue label={t('form.type')} value={exchangeTypeName(exchange)} />
        <KeyValue label="Durable" value={exchange.durable} />
        <KeyValue label="Auto-delete" value={exchange.autoDelete} />
        <KeyValue label="Internal" value={exchange.internal} />
        <KeyValue label="Alternate exchange" value={exchange.alternateExchange} />
        <KeyValue label={t('inspector.in')} value={`${perSecond(exchange.rateIn)} msg`} />
        <KeyValue label={t('inspector.out')} value={`${perSecond(exchange.rateOut)} msg`} />
      </Section>
      <Section title={`Bindings (${outgoing.length})`}>
        {outgoing.length === 0 && <p className={styles.muted}>{t('inspector.noBindings')}</p>}
        {outgoing.map((b) => (
          <KeyValue key={`${b.destinationType}:${b.destination}:${b.propertiesKey}`} label={`→ ${b.destination}`} value={describe(b)} />
        ))}
      </Section>
      {(modifyDenied || destroyDenied) && <p className={styles.muted}>{modifyDenied ?? destroyDenied}</p>}
      <div className={styles.actions}>
        <Button variant="primary" block disabled={!!modifyDenied} onClick={() => void commands.exchange.publish(exchange)}>
          {t('inspector.publishMessage')}
        </Button>
        <Button block onClick={() => tools.openRoutingTester(exchange.name)}>
          {t('inspector.testRouting')}
        </Button>
        <Button block onClick={() => setShowCode(true)}>
          {t('codegen.open')}
        </Button>
        <Button variant="danger" block disabled={!!destroyDenied} onClick={() => void commands.removeNodes([node])}>
          {t('inspector.removeExchange')}
        </Button>
      </div>
      {showCode && <CodeDialog target={{ kind: 'exchange', exchange, bindings: outgoing }} onClose={() => setShowCode(false)} />}
    </>
  );
}
