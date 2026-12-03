'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { Badge, ExchangeIcon } from '@/ui';
import { HANDLES } from '../../../model/connection-rules';
import { perSecond } from '../../../model/format';
import type { ExchangeNode as ExchangeNodeType } from '../../../model/graph-types';
import { NODE_COLORS, outputColor } from '../../../model/theme';
import { ExternalBadge } from './external-badge';
import { NodeCard, Port, nodeStyles as s } from './node-card';

export const ExchangeNode = memo(function ExchangeNode({ data: { exchange, managed }, selected }: NodeProps<ExchangeNodeType>) {
  return (
    <NodeCard
      kind="Exchange"
      icon={<ExchangeIcon />}
      color={NODE_COLORS.exchange}
      title={exchange.name}
      selected={selected}
      active={exchange.rateIn > 0}
      badge={<Badge mono>{exchange.type}</Badge>}
    >
      <Port type="target" side="left" id={HANDLES.in} color={NODE_COLORS.exchange} />
      <div className={`${s.stats} ${s.small}`}>
        <span title="Entrada (msg/s)">in {perSecond(exchange.rateIn)}</span>
        <span title="Saída (msg/s)">out {perSecond(exchange.rateOut)}</span>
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
