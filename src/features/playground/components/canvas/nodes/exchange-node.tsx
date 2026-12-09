'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { exchangeTypeName } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { Badge, ExchangeIcon } from '@/ui';
import { HANDLES } from '../../../model/connection-rules';
import { perSecond } from '../../../model/format';
import type { ExchangeNode as ExchangeNodeType } from '../../../model/graph-types';
import { NODE_COLORS, outputColor } from '../../../model/theme';
import { ExternalBadge } from './external-badge';
import { NodeCard, Port, nodeStyles as s } from './node-card';

export const ExchangeNode = memo(function ExchangeNode({ data: { exchange, managed }, selected }: NodeProps<ExchangeNodeType>) {
  const { t } = useI18n();
  return (
    <NodeCard
      kind="Exchange"
      icon={<ExchangeIcon />}
      color={NODE_COLORS.exchange}
      title={exchange.name}
      selected={selected}
      active={exchange.rateIn > 0}
      badge={<Badge mono>{exchangeTypeName(exchange)}</Badge>}
    >
      <Port type="target" side="left" id={HANDLES.in} color={NODE_COLORS.exchange} />
      <div className={`${s.stats} ${s.small}`}>
        <span title={t('node.exchange.inTitle')}>in {perSecond(exchange.rateIn)}</span>
        <span title={t('node.exchange.outTitle')}>out {perSecond(exchange.rateOut)}</span>
      </div>
      <div className={s.tags}>
        {!managed && <ExternalBadge />}
        {!exchange.durable && <Badge tone="outline">transient</Badge>}
        {exchange.autoDelete && <Badge tone="outline">auto-delete</Badge>}
        {exchange.internal && <Badge tone="outline">internal</Badge>}
      </div>
      <Port type="source" side="right" id={HANDLES.out} color={outputColor('exchange', HANDLES.out)} />
      <Port type="source" side="bottom" id={HANDLES.alternate} color={NODE_COLORS.exchange} title="alternate exchange" small connectable={false} />
    </NodeCard>
  );
});
