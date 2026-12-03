'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useI18n } from '@/i18n/react';
import { ProducerIcon } from '@/ui';
import { useAccess } from '../../../commands/access-context';
import { useCommands } from '../../../commands/commands-context';
import { HANDLES } from '../../../model/connection-rules';
import { compact } from '../../../model/format';
import type { ProducerNode as ProducerNodeType } from '../../../model/graph-types';
import { NODE_COLORS, outputColor } from '../../../model/theme';
import { NodeButton } from './node-button';
import { NodeCard, Port, nodeStyles as s } from './node-card';

export const ProducerNode = memo(function ProducerNode({ data: { producer }, selected }: NodeProps<ProducerNodeType>) {
  const { producer: commands } = useCommands();
  const { t } = useI18n();
  const { readOnly } = useAccess();
  return (
    <NodeCard kind="Producer" icon={<ProducerIcon />} color={NODE_COLORS.producer} title={producer.name} selected={selected} active={producer.running}>
      <div className={s.meta}>
        {producer.target ? (
          <span>
            → {t(producer.target.type === 'queue' ? 'node.queue' : 'node.exchange')} <b>{producer.target.name}</b>
          </span>
        ) : (
          <span className={s.hint}>{t('node.producer.dragHint')}</span>
        )}
      </div>
      <div className={s.stats}>
        <span title={t('node.producer.publishedTitle')}>
          <b>{compact(producer.published)}</b> {t('node.producer.sent')}
        </span>
        <span title={t('node.producer.rateTitle')}>{producer.rate} msg/s</span>
      </div>
      <div className={s.actions}>
        <NodeButton denied={readOnly} title={t('node.producer.publish', { count: 1 })} onClick={() => commands.publish(producer.id, 1)}>
          +1
        </NodeButton>
        <NodeButton denied={readOnly} title={t('node.producer.publish', { count: 10 })} onClick={() => commands.publish(producer.id, 10)}>
          +10
        </NodeButton>
        {producer.running ? (
          <NodeButton denied={readOnly} title={t('common.stop')} variant="dark" onClick={() => commands.toggle(producer.id, false)}>
            ■ {t('common.stop')}
          </NodeButton>
        ) : (
          <NodeButton denied={readOnly} title={t('node.producer.continuous')} variant="success" onClick={() => commands.toggle(producer.id, true)}>
            ▶ Auto
          </NodeButton>
        )}
      </div>
      <Port type="source" side="right" id={HANDLES.out} color={outputColor('producer', HANDLES.out)} />
    </NodeCard>
  );
});
