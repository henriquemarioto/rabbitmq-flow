'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useI18n } from '@/i18n/react';
import { ConsumerIcon, StatusDot } from '@/ui';
import { useAccess } from '../../../commands/access-context';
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
  const { t } = useI18n();
  const { readOnly } = useAccess();
  return (
    <NodeCard
      kind="Consumer"
      icon={<ConsumerIcon />}
      color={NODE_COLORS.consumer}
      title={consumer.name}
      selected={selected}
      active={consumer.active}
      badge={<StatusDot state={consumer.active ? 'on' : 'idle'} title={t(consumer.active ? 'node.consumer.consuming' : 'node.consumer.stopped')} />}
    >
      <Port type="target" side="left" id={HANDLES.in} color={COLORS.green} />
      <div className={s.meta}>
        {consumer.queue ? (
          <span>
            ← {t('node.queue')} <b>{consumer.queue}</b>
          </span>
        ) : (
          <span className={s.hint}>{t('node.consumer.connectHint')}</span>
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
        <span>{t('node.consumer.failure', { rate: consumer.failRate })}</span>
      </div>
      <div className={s.actions}>
        {consumer.active ? (
          <NodeButton denied={readOnly} variant="dark" title={t('node.consumer.stop')} onClick={() => commands.toggle(consumer.id, false)}>
            ■ {t('common.stop')}
          </NodeButton>
        ) : (
          <NodeButton denied={readOnly} variant="success" title={t('node.consumer.start')} onClick={() => commands.toggle(consumer.id, true)}>
            ▶ {t('node.consumer.consume')}
          </NodeButton>
        )}
      </div>
    </NodeCard>
  );
});
