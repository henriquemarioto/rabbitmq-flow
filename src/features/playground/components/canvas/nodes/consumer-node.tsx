'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { ConsumerIcon, StatusDot } from '@/ui';
import { useCommands } from '../../../commands/commands-context';
import { HANDLES } from '../../../model/connection-rules';
import { compact } from '../../../model/format';
import type { ConsumerNode as ConsumerNodeType } from '../../../model/graph-types';
import { COLORS, NODE_COLORS } from '../../../model/theme';
import { NodeButton } from './node-button';
import { NodeCard, Port, nodeStyles as s } from './node-card';

export const ConsumerNode = memo(function ConsumerNode({ data: { consumer }, selected }: NodeProps<ConsumerNodeType>) {
  const { consumer: commands } = useCommands();
  const { stats } = consumer;
  return (
    <NodeCard
      kind="Consumer"
      icon={<ConsumerIcon />}
      color={NODE_COLORS.consumer}
      title={consumer.name}
      selected={selected}
      active={consumer.active}
      badge={<StatusDot state={consumer.active ? 'on' : 'idle'} title={consumer.active ? 'consumindo' : 'parado'} />}
    >
      <Port type="target" side="left" id={HANDLES.in} color={COLORS.green} />
      <div className={s.meta}>
        {consumer.queue ? (
          <span>
            ← fila <b>{consumer.queue}</b>
          </span>
        ) : (
          <span className={s.hint}>conecte uma fila na entrada</span>
        )}
      </div>
      <div className={s.stats}>
        <span title="ack" className={s.ok}>
          ✓ {compact(stats.acked)}
        </span>
        <span title="reject (dead-letter)" className={s.bad}>
          ✗ {compact(stats.rejected)}
        </span>
        <span title="nack + requeue" className={s.warn}>
          ↺ {compact(stats.requeued)}
        </span>
      </div>
      <div className={`${s.stats} ${s.small}`}>
        <span>prefetch {consumer.prefetch}</span>
        <span>{consumer.processingMs}ms</span>
        <span>falha {consumer.failRate}%</span>
      </div>
      <div className={s.actions}>
        {consumer.active ? (
          <NodeButton variant="dark" title="Parar consumo" onClick={() => commands.toggle(consumer.id, false)}>
            ■ Parar
          </NodeButton>
        ) : (
          <NodeButton variant="success" title="Iniciar consumo" onClick={() => commands.toggle(consumer.id, true)}>
            ▶ Consumir
          </NodeButton>
        )}
      </div>
    </NodeCard>
  );
});
