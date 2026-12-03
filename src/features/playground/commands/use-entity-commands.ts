'use client';

import { useMemo } from 'react';
import { nodeId } from '@/domain/layout';
import { useDialogs } from '../components/dialogs/dialog-provider';
import { playgroundApi as api } from '../api/playground-api';
import { flag, text } from '../model/form-spec';
import { consumerForm, producerEditForm, publishToExchangeForm, publishToQueueForm } from '../model/forms';
import { headersToText, parseHeadersText } from '../model/headers-text';
import { deadLetterLayout } from './layout-hints';
import { consumerInput } from './use-creation-commands';
import type { CommandDeps, EntityCommands } from './types';

/** Ações disparadas a partir dos nós e do inspector. */
export function useEntityCommands({ run, getPosition }: CommandDeps): EntityCommands {
  const { ask, confirm } = useDialogs();

  return useMemo<EntityCommands>(
    () => ({
      producer: {
        publish: (id, count) => void run(() => api.producers.publish(id, count)),
        toggle: (id, on) => void run(() => (on ? api.producers.start(id) : api.producers.stop(id))),
        async edit(producer) {
          const values = await ask({
            title: `Editar producer "${producer.name}"`,
            fields: producerEditForm,
            initial: { ...producer, headers: headersToText(producer.headers) },
          });
          if (!values) return;
          await run(
            () =>
              api.producers.update(producer.id, {
                name: text(values, 'name'),
                rate: text(values, 'rate'),
                payload: text(values, 'payload'),
                routingKey: text(values, 'routingKey'),
                headers: parseHeadersText(text(values, 'headers')),
                priority: text(values, 'priority'),
                expiration: text(values, 'expiration'),
                persistent: flag(values, 'persistent'),
              }),
            'Producer atualizado',
          );
        },
      },

      consumer: {
        toggle: (id, on) => void run(() => (on ? api.consumers.start(id) : api.consumers.stop(id))),
        async edit(consumer) {
          const values = await ask({ title: `Editar consumer "${consumer.name}"`, fields: consumerForm, initial: { ...consumer } });
          if (!values) return;
          await run(
            () =>
              api.consumers.update(consumer.id, consumerInput(values)),
            'Consumer atualizado',
          );
        },
      },

      queue: {
        async purge(name) {
          const ok = await confirm({
            title: `Esvaziar a fila "${name}"?`,
            message: 'Todas as mensagens prontas (ready) serão apagadas permanentemente.',
            confirmLabel: 'Esvaziar fila',
            danger: true,
            requireText: name,
          });
          if (ok) await run(() => api.queues.purge(name, name), `Fila "${name}" esvaziada`);
        },
        quickPublish: (name) =>
          void run(() => api.queues.publish(name, { payload: JSON.stringify({ teste: true, ts: new Date().toISOString() }) })),
        async publish(queue) {
          const values = await ask({
            title: `Publicar em "${queue.name}"`,
            subtitle: 'Publica via default exchange (routing key = nome da fila).',
            fields: publishToQueueForm,
            submitLabel: 'Publicar',
          });
          if (!values) return;
          await run(
            () =>
              api.queues.publish(queue.name, {
                payload: text(values, 'payload'),
                priority: text(values, 'priority'),
                expiration: text(values, 'expiration'),
                count: text(values, 'count'),
              }),
            'Publicado',
          );
        },
        async createDeadLetterQueue(name) {
          const origin = getPosition(nodeId('queue', name));
          if (origin) await api.saveLayout(deadLetterLayout(name, origin)).catch(() => undefined);
          await run(() => api.queues.createDeadLetterQueue(name), `DLX "${name}.dlx" e DLQ "${name}.dlq" criadas`);
        },
        async removeDeadLetter(name) {
          const ok = await confirm({
            title: 'Remover DLX?',
            message: `Mensagens rejeitadas/expiradas de "${name}" passarão a ser descartadas.`,
            confirmLabel: 'Remover DLX',
            danger: true,
          });
          if (ok) await run(() => api.queues.removeDeadLetter(name), 'DLX removida');
        },
      },

      exchange: {
        async publish(exchange) {
          const values = await ask({
            title: `Publicar em "${exchange.name}" (${exchange.type})`,
            fields: publishToExchangeForm(exchange.type),
            submitLabel: 'Publicar',
          });
          if (!values) return;
          await run(
            () =>
              api.exchanges.publish(exchange.name, {
                routingKey: text(values, 'routingKey'),
                headers: parseHeadersText(text(values, 'headers')),
                payload: text(values, 'payload'),
                count: text(values, 'count'),
              }),
            'Publicado',
          );
        },
      },
    }),
    [ask, confirm, run, getPosition],
  );
}
