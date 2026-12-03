'use client';

import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import { useI18n } from '@/i18n/react';
import { AppIcon, Badge } from '@/ui';
import { HANDLES } from '../../../model/connection-rules';
import type { ClientNode as ClientNodeType } from '../../../model/graph-types';
import { COLORS, NODE_COLORS } from '../../../model/theme';
import { NodeCard, Port, nodeStyles as s } from './node-card';

/** Aplicação real conectada ao broker. Só leitura: não conecta, não apaga, não tem ações. */
export const ClientNode = memo(function ClientNode({ data: { client }, selected }: NodeProps<ClientNodeType>) {
  const { t } = useI18n();
  const publishing = client.publishRate > 0;
  return (
    <NodeCard
      kind={t('node.client.kind')}
      icon={<AppIcon />}
      color={NODE_COLORS.client}
      title={client.name}
      selected={selected}
      active={publishing || client.consumes.length > 0}
      badge={
        <Badge tone="outline" color="gray" title={t('node.client.readOnlyTitle')}>
          {t('node.client.live')}
        </Badge>
      }
    >
      <Port type="target" side="left" id={HANDLES.in} color={COLORS.pink} />
      <div className={s.meta}>
        <span>
          {client.user} · {t('node.client.connections', { count: client.connections })}
        </span>
      </div>
      <div className={s.stats}>
        <span title={t('node.client.consumesTitle')}>
          <b>{client.consumes.length}</b> {t('node.client.queues')}
        </span>
        {publishing ? (
          <span className={s.warn} title={t('node.client.publishingTitle')}>
            ↑ {t('node.client.publishing', { rate: client.publishRate })}
          </span>
        ) : (
          <span className={s.hint}>{t('node.client.notPublishing')}</span>
        )}
      </div>
    </NodeCard>
  );
});
