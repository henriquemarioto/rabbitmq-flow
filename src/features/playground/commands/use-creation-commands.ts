'use client';

import { useCallback } from 'react';
import type { ExchangeType, QueueOverflow, QueueType } from '@/domain/broker';
import { nodeId, type NodeKind, type Position } from '@/domain/layout';
import type { FailAction } from '@/domain/simulation';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs } from '../components/dialogs/dialog-provider';
import { flag, text, type FormValues } from '../model/form-spec';
import { consumerForm, exchangeForm, producerForm, queueForm } from '../model/forms';
import { deadLetterLayout } from './layout-hints';
import type { CommandDeps } from './types';

const savePosition = (id: string, position: Position | undefined) =>
  position ? api.saveLayout({ [id]: position }).catch(() => undefined) : Promise.resolve();

/** Cria um nó do tipo escolhido na paleta, opcionalmente na posição onde foi solto. */
export function useCreationCommand({ topology, run }: CommandDeps) {
  const { ask } = useDialogs();
  return useCallback(
    async (kind: NodeKind, position?: Position) => {
      const exchanges = topology?.exchanges ?? [];
      switch (kind) {
        case 'exchange': {
          const v = await ask({
            title: 'Nova exchange',
            subtitle: 'Exchanges recebem mensagens e as roteiam para filas via bindings.',
            fields: exchangeForm(exchanges),
            submitLabel: 'Criar',
          });
          if (!v) return;
          await savePosition(nodeId('exchange', text(v, 'name')), position);
          await run(() => api.exchanges.create(exchangeInput(v)), `Exchange "${text(v, 'name')}" criada`);
          return;
        }
        case 'queue': {
          const v = await ask({
            title: 'Nova fila',
            subtitle: 'Filas guardam mensagens até um consumer processá-las.',
            fields: queueForm(exchanges),
            submitLabel: 'Criar',
          });
          if (!v) return;
          const name = text(v, 'name');
          await savePosition(nodeId('queue', name), position);
          if (position && flag(v, 'autoDlq')) await api.saveLayout(deadLetterLayout(name, position)).catch(() => undefined);
          await run(() => api.queues.create(queueInput(v)), `Fila "${name}" criada`);
          return;
        }
        case 'producer': {
          const v = await ask({
            title: 'Novo producer',
            subtitle: 'Simulado pelo servidor. Depois, conecte-o a uma exchange ou fila.',
            fields: producerForm,
            submitLabel: 'Criar',
          });
          if (!v) return;
          const created = await run(
            () => api.producers.create({ name: text(v, 'name'), rate: text(v, 'rate'), payload: text(v, 'payload') }),
            `Producer "${text(v, 'name')}" criado`,
          );
          if (created) await savePosition(nodeId('producer', created.id), position);
          return;
        }
        case 'consumer': {
          const v = await ask({
            title: 'Novo consumer',
            subtitle: 'Simulado pelo servidor. Depois, conecte uma fila à entrada dele.',
            fields: consumerForm,
            submitLabel: 'Criar',
          });
          if (!v) return;
          const created = await run(() => api.consumers.create(consumerInput(v)), `Consumer "${text(v, 'name')}" criado`);
          if (created) await savePosition(nodeId('consumer', created.id), position);
        }
      }
    },
    [ask, run, topology],
  );
}

const exchangeInput = (v: FormValues) => ({
  name: text(v, 'name'),
  type: text(v, 'type') as ExchangeType,
  alternateExchange: text(v, 'alternateExchange'),
  durable: flag(v, 'durable'),
  autoDelete: flag(v, 'autoDelete'),
  internal: flag(v, 'internal'),
});

const queueInput = (v: FormValues) => ({
  name: text(v, 'name'),
  type: text(v, 'type') as QueueType,
  messageTtl: text(v, 'messageTtl'),
  maxLength: text(v, 'maxLength'),
  overflow: (text(v, 'overflow') || null) as QueueOverflow | null,
  maxPriority: text(v, 'maxPriority'),
  deliveryLimit: text(v, 'deliveryLimit'),
  deadLetterExchange: text(v, 'deadLetterExchange'),
  deadLetterRoutingKey: text(v, 'deadLetterRoutingKey'),
  autoDlq: flag(v, 'autoDlq'),
  singleActiveConsumer: flag(v, 'singleActiveConsumer'),
  durable: flag(v, 'durable'),
  autoDelete: flag(v, 'autoDelete'),
});

export const consumerInput = (v: FormValues) => ({
  name: text(v, 'name'),
  prefetch: text(v, 'prefetch'),
  processingMs: text(v, 'processingMs'),
  failRate: text(v, 'failRate'),
  failAction: text(v, 'failAction') as FailAction,
  autoAck: flag(v, 'autoAck'),
});
