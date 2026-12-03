'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { ProducerIcon } from '@/ui';
import { useCommands } from '../../../commands/commands-context';
import { HANDLES } from '../../../model/connection-rules';
import { compact } from '../../../model/format';
import type { ProducerNode as ProducerNodeType } from '../../../model/graph-types';
import { NODE_COLORS, outputColor } from '../../../model/theme';
import { NodeButton } from './node-button';
import { NodeCard, Port, nodeStyles as s } from './node-card';

export const ProducerNode = memo(function ProducerNode({ data: { producer }, selected }: NodeProps<ProducerNodeType>) {
  const { producer: commands } = useCommands();
  return (
    <NodeCard kind="Producer" icon={<ProducerIcon />} color={NODE_COLORS.producer} title={producer.name} selected={selected} active={producer.running}>
      <div className={s.meta}>
        {producer.target ? (
          <span>
            → {producer.target.type === 'queue' ? 'fila' : 'exchange'} <b>{producer.target.name}</b>
          </span>
        ) : (
          <span className={s.hint}>arraste a saída até uma exchange/fila</span>
        )}
      </div>
      <div className={s.stats}>
        <span title="Mensagens publicadas">
          <b>{compact(producer.published)}</b> enviadas
        </span>
        <span title="Taxa do modo automático">{producer.rate} msg/s</span>
      </div>
      <div className={s.actions}>
        <NodeButton title="Publicar 1 mensagem" onClick={() => commands.publish(producer.id, 1)}>
          +1
        </NodeButton>
        <NodeButton title="Publicar 10 mensagens" onClick={() => commands.publish(producer.id, 10)}>
          +10
        </NodeButton>
        {producer.running ? (
          <NodeButton title="Parar" variant="dark" onClick={() => commands.toggle(producer.id, false)}>
            ■ Parar
          </NodeButton>
        ) : (
          <NodeButton title="Publicar continuamente" variant="success" onClick={() => commands.toggle(producer.id, true)}>
            ▶ Auto
          </NodeButton>
        )}
      </div>
      <Port type="source" side="right" id={HANDLES.out} color={outputColor('producer', HANDLES.out)} />
    </NodeCard>
  );
});
