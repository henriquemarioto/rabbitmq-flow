'use client';

import { useMemo } from 'react';
import { useI18n, type I18n } from '@/i18n/react';
import { useToast } from '@/ui';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs, type Dialogs } from '../components/dialogs/dialog-provider';
import type { RunCommand } from '../hooks/use-command-runner';
import { buildAccess, type AccessView } from '../model/access';
import type { FlowEdge, PlaygroundNode } from '../model/graph-types';
import type { CommandDeps, RemovalCommands } from './types';

interface RemovalContext {
  run: RunCommand;
  access: AccessView;
  dialogs: Dialogs;
  notify(message: string, tone: 'error'): void;
  t: I18n['t'];
}

/**
 * Remove nós (recursos/entidades) e arestas (bindings, conexões, DLX).
 * Tudo que apaga dados do broker pede confirmação; filas e exchanges exigem digitar o nome.
 */
export function useRemovalCommands({ run, topology }: CommandDeps): RemovalCommands {
  const dialogs = useDialogs();
  const notify = useToast();
  const { t, f } = useI18n();

  return useMemo<RemovalCommands>(() => {
    const ctx: RemovalContext = { run, access: buildAccess(topology, f), dialogs, notify, t };
    return {
      async removeNodes(nodes) {
        const local = nodes.filter((n) => n.type === 'producer' || n.type === 'consumer');
        if (local.length && !(await confirmLocal(ctx, local))) return;
        for (const node of nodes) await removeNode(ctx, node);
      },
      async removeEdges(edges) {
        for (const edge of edges) await removeEdge(ctx, edge);
      },
    };
  }, [run, topology, dialogs, notify, t, f]);
}

function confirmLocal({ dialogs, t }: RemovalContext, nodes: readonly PlaygroundNode[]) {
  const names = nodes.map((n) => (n.type === 'producer' ? n.data.producer.name : n.type === 'consumer' ? n.data.consumer.name : '')).join(', ');
  return dialogs.confirm({ title: t('remove.simulationTitle'), message: t('remove.simulationMessage', { names }), confirmLabel: t('common.remove'), danger: true });
}

async function removeNode(ctx: RemovalContext, node: PlaygroundNode) {
  const { run, access, dialogs, notify, t } = ctx;
  switch (node.type) {
    case 'exchange': {
      const { name } = node.data.exchange;
      const denial = access.destroy('exchange', name);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: t('remove.exchangeTitle', { name }),
        message: (
          <>
            {t('remove.exchangeMessage')} {externalWarning(t, node.data.managed)}
          </>
        ),
        confirmLabel: t('remove.exchangeConfirm'),
        danger: true,
        requireText: name,
      });
      if (ok) await run(() => api.exchanges.delete(name, name), t('toast.exchangeDeleted', { name }));
      return;
    }
    case 'queue': {
      const { name, messages, consumers } = node.data.queue;
      const denial = access.destroy('queue', name);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: t('remove.queueTitle', { name }),
        message: (
          <>
            {messages > 0 ? <b>{t('remove.queueMessagesLost', { count: messages })} </b> : `${t('remove.queueEmpty')} `}
            {consumers > 0 && <b>{t('remove.queueConsumersDisconnected', { count: consumers })} </b>}
            {externalWarning(t, node.data.managed)}
          </>
        ),
        confirmLabel: t('remove.queueConfirm'),
        danger: true,
        requireText: name,
      });
      if (ok) await run(() => api.queues.delete(name, name), t('toast.queueDeleted', { name }));
      return;
    }
    case 'producer':
      await run(() => api.producers.delete(node.data.producer.id), t('toast.producerDeleted', { name: node.data.producer.name }));
      return;
    case 'consumer':
      await run(() => api.consumers.delete(node.data.consumer.id), t('toast.consumerDeleted', { name: node.data.consumer.name }));
      return;
  }
}

async function removeEdge({ run, access, dialogs, notify, t }: RemovalContext, edge: FlowEdge) {
  const link = edge.data?.link;
  switch (link?.kind) {
    case 'publish':
      return run(() => api.producers.update(link.producerId, { target: null }), t('toast.producerDisconnected'));
    case 'binding': {
      const { binding } = link;
      const destinationKind = binding.destinationType === 'exchange' ? 'exchange' : 'queue';
      const denial = access.modify('exchange', binding.source) ?? access.modify(destinationKind, binding.destination);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: t('remove.bindingTitle'),
        message: t('remove.bindingMessage', { source: binding.source, destination: binding.destination }),
        confirmLabel: t('remove.bindingConfirm'),
        danger: true,
      });
      return ok ? run(() => api.bindings.delete(binding), t('toast.bindingDeleted')) : null;
    }
    case 'consume':
      return run(() => api.consumers.detach(link.consumerId), t('toast.consumerDisconnected'));
    case 'deadLetter': {
      const denial = access.modify('queue', link.queue);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: t('removeDeadLetter.title'),
        message: t('removeDeadLetter.message', { queue: link.queue }),
        confirmLabel: t('removeDeadLetter.confirm'),
        danger: true,
      });
      return ok ? run(() => api.queues.removeDeadLetter(link.queue), t('toast.deadLetterRemoved')) : null;
    }
    default:
      return null; // alternate exchange é um argumento fixo da exchange
  }
}

function externalWarning(t: I18n['t'], managed: boolean) {
  return managed ? null : <b>{t('remove.externalWarning')}</b>;
}
