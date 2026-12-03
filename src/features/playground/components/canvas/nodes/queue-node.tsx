'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useI18n, type I18n } from '@/i18n/react';
import { ALERT_SEVERITY } from '@/domain/broker';
import { Badge, QueueIcon, cn } from '@/ui';
import { useAccess } from '../../../commands/access-context';
import { useCommands } from '../../../commands/commands-context';
import { HANDLES } from '../../../model/connection-rules';
import { compact, perSecond } from '../../../model/format';
import type { QueueNode as QueueNodeType } from '../../../model/graph-types';
import { QUEUE_ROLE_STYLE } from '../../../model/queue-roles';
import { NODE_COLORS, outputColor } from '../../../model/theme';
import { ExternalBadge } from './external-badge';
import { NodeButton } from './node-button';
import { NodeCard, Port, nodeStyles as s } from './node-card';

const TUBE_CAPACITY = 22;

export const QueueNode = memo(function QueueNode({ data: { queue, role, managed, alerts }, selected }: NodeProps<QueueNodeType>) {
  const { queue: commands } = useCommands();
  const access = useAccess();
  const { t } = useI18n();
  const modifyDenied = access.modify('queue', queue.name);
  const maxPriority = queue.arguments['x-max-priority'];

  return (
    <NodeCard
      wide
      kind={t(QUEUE_ROLE_STYLE[role].label)}
      icon={<QueueIcon />}
      color={QUEUE_ROLE_STYLE[role].color}
      title={queue.name}
      selected={selected}
      active={queue.rateDeliver > 0 || queue.ratePublish > 0}
      badge={<Badge mono>{queue.type}</Badge>}
    >
      <Port type="target" side="left" id={HANDLES.in} color={NODE_COLORS.queue} />
      <MessageTube ready={queue.ready} unacked={queue.unacked} t={t} />
      <div className={s.stats}>
        <span title={t('node.queue.readyTitle')}>
          <b>{compact(queue.ready)}</b> ready
        </span>
        <span title={t('node.queue.unackedTitle')}>
          <b>{compact(queue.unacked)}</b> unacked
        </span>
        <span title={t('node.queue.consumersTitle')}>
          <b>{queue.consumers}</b> {t('node.queue.consumersShort')}
        </span>
      </div>
      <div className={`${s.stats} ${s.small}`}>
        <span>in {perSecond(queue.ratePublish)}</span>
        <span>out {perSecond(queue.rateDeliver)}</span>
        <span>ack {perSecond(queue.rateAck)}</span>
      </div>
      {alerts.length > 0 && (
        <div className={s.alerts}>
          {alerts.map((kind) => (
            <span key={kind} className={ALERT_SEVERITY[kind] === 'danger' ? s.alertDanger : s.alertWarning} title={t(`alert.${kind}.hint`)}>
              ⚠ {t(`alert.${kind}`)}
            </span>
          ))}
        </div>
      )}
      <div className={s.tags}>
        {!managed && <ExternalBadge />}
        {queue.messageTtl !== null && <Badge tone="outline">TTL {queue.messageTtl}ms</Badge>}
        {queue.maxLength !== null && <Badge tone="outline">max {queue.maxLength}</Badge>}
        {maxPriority !== undefined && <Badge tone="outline">prio {String(maxPriority)}</Badge>}
        {queue.arguments['x-single-active-consumer'] === true && <Badge tone="outline">SAC</Badge>}
        {queue.deadLetterExchange && (
          <Badge tone="outline" color="red">
            DLX → {queue.deadLetterExchange}
          </Badge>
        )}
      </div>
      <div className={s.actions}>
        <NodeButton title={t('node.queue.quickPublish')} denied={modifyDenied} onClick={() => commands.quickPublish(queue.name)}>
          +1
        </NodeButton>
        <NodeButton title={t('node.queue.purge')} denied={access.destroy('queue', queue.name)} onClick={() => void commands.purge(queue.name)}>
          Purge
        </NodeButton>
        {!queue.deadLetterExchange && role === 'main' && (
          <NodeButton title={t('node.queue.createDlq')} variant="danger" denied={modifyDenied} onClick={() => void commands.createDeadLetterQueue(queue.name)}>
            + DLQ
          </NodeButton>
        )}
      </div>
      <Port type="source" side="right" id={HANDLES.out} color={outputColor('queue', HANDLES.out)} title={t('node.queue.outHint')} />
      <Port type="source" side="bottom" id={HANDLES.deadLetter} color={outputColor('queue', HANDLES.deadLetter)} title={t('node.queue.deadLetterHint')} />
    </NodeCard>
  );
});

/** Visualização das mensagens na fila: laranja = ready, amarelo = unacked. */
function MessageTube({ ready, unacked, t }: { ready: number; unacked: number; t: I18n['t'] }) {
  const total = ready + unacked;
  const pills = Math.min(total, TUBE_CAPACITY);
  const unackedPills = Math.min(unacked, pills);
  return (
    <div className={s.tube} title={t('node.queue.tubeTitle', { ready, unacked })}>
      {Array.from({ length: pills }, (_, i) => (
        <span key={i} className={cn(s.pill, i >= pills - unackedPills && s.unacked)} />
      ))}
      {total > TUBE_CAPACITY && <span className={s.tubeMore}>+{compact(total - TUBE_CAPACITY)}</span>}
      {total === 0 && <span className={s.tubeEmpty}>{t('node.queue.empty')}</span>}
    </div>
  );
}
