'use client';

import { useMemo } from 'react';
import { nodeId } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import { useToast } from '@/ui';
import { useDialogs } from '../components/dialogs/dialog-provider';
import { playgroundApi as api } from '../api/playground-api';
import { flag, text } from '../model/form-spec';
import { consumerForm, moveMessagesForm, producerEditForm, publishToExchangeForm, publishToQueueForm } from '../model/forms';
import { headersToText, parseHeadersText } from '../model/headers-text';
import { deadLetterLayout } from './layout-hints';
import { consumerInput } from './use-creation-commands';
import type { CommandDeps, EntityCommands } from './types';

/** Ações disparadas a partir dos nós e do inspector. */
export function useEntityCommands({ run, getPosition, topology }: CommandDeps): EntityCommands {
  const { ask, confirm } = useDialogs();
  const { t } = useI18n();
  const notify = useToast();

  return useMemo<EntityCommands>(
    () => ({
      producer: {
        publish: (id, count) => void run(() => api.producers.publish(id, count)),
        toggle: (id, on) => void run(() => (on ? api.producers.start(id) : api.producers.stop(id))),
        async edit(producer) {
          const values = await ask({
            title: t('edit.producer', { name: producer.name }),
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
            t('toast.producerUpdated'),
          );
        },
      },

      consumer: {
        toggle: (id, on) => void run(() => (on ? api.consumers.start(id) : api.consumers.stop(id))),
        async edit(consumer) {
          const values = await ask({ title: t('edit.consumer', { name: consumer.name }), fields: consumerForm, initial: { ...consumer } });
          if (!values) return;
          await run(
            () =>
              api.consumers.update(consumer.id, consumerInput(values)),
            t('toast.consumerUpdated'),
          );
        },
      },

      queue: {
        async purge(name) {
          const ok = await confirm({
            title: t('purge.title', { name }),
            message: t('purge.message'),
            confirmLabel: t('purge.confirm'),
            danger: true,
            requireText: name,
          });
          if (ok) await run(() => api.queues.purge(name, name), t('toast.queuePurged', { name }));
        },
        quickPublish: (name) =>
          void run(() => api.queues.publish(name, { payload: JSON.stringify({ test: true, ts: new Date().toISOString() }) })),
        async publish(queue) {
          const values = await ask({
            title: t('publish.toQueue', { name: queue.name }),
            subtitle: t('publish.toQueueHint'),
            fields: publishToQueueForm,
            submitLabel: t('publish.submit'),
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
            t('toast.published'),
          );
        },
        async createDeadLetterQueue(name) {
          const origin = getPosition(nodeId('queue', name));
          if (origin) await api.saveLayout(deadLetterLayout(name, origin)).catch(() => undefined);
          await run(() => api.queues.createDeadLetterQueue(name), t('toast.deadLetterQueueCreated', { name }));
        },
        async removeDeadLetter(name) {
          const ok = await confirm({
            title: t('removeDeadLetter.title'),
            message: t('removeDeadLetter.message', { queue: name }),
            confirmLabel: t('removeDeadLetter.confirm'),
            danger: true,
          });
          if (ok) await run(() => api.queues.removeDeadLetter(name), t('toast.deadLetterRemoved'));
        },
        async moveMessages(queue) {
          const others = (topology?.queues ?? []).map((q) => q.name).filter((name) => name !== queue.name);
          const values = await ask({
            title: t('move.title', { name: queue.name }),
            subtitle: t('move.subtitle', { name: queue.name }),
            fields: moveMessagesForm(others),
            initial: { max: String(Math.min(Math.max(queue.ready, 1), 1000)) },
            submitLabel: t('move.submit'),
          });
          if (!values) return;
          const toQueue = text(values, 'target') === 'queue';
          const destination = toQueue ? text(values, 'queue') : '';
          const max = Number(text(values, 'max')) || 100;
          const ok = await confirm({
            title: t('move.confirmTitle', { name: queue.name }),
            message: t('move.confirmMessage', { name: queue.name, max, target: toQueue ? `"${destination}"` : t('move.originalQueues') }),
            confirmLabel: t('move.confirm'),
            danger: true,
            requireText: queue.name,
          });
          if (!ok) return;
          const result = await run(() => api.queues.move(queue.name, queue.name, { target: toQueue ? 'queue' : 'original', queue: destination || undefined, max }));
          if (result) notify(t('move.done', { moved: result.moved, kept: result.skipped + result.returned }), result.moved > 0 ? 'ok' : 'info');
        },
      },

      exchange: {
        async publish(exchange) {
          const values = await ask({
            title: t('publish.toExchange', { name: exchange.name, type: exchange.type }),
            fields: publishToExchangeForm(exchange.type),
            submitLabel: t('publish.submit'),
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
            t('toast.published'),
          );
        },
      },
    }),
    [ask, confirm, run, getPosition, t, topology, notify],
  );
}
