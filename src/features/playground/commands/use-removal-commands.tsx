'use client';

import { useMemo } from 'react';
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
}

/**
 * Remove nós (recursos/entidades) e arestas (bindings, conexões, DLX).
 * Tudo que apaga dados do broker pede confirmação; filas e exchanges exigem digitar o nome.
 */
export function useRemovalCommands({ run, topology }: CommandDeps): RemovalCommands {
  const dialogs = useDialogs();
  const notify = useToast();

  return useMemo<RemovalCommands>(() => {
    const ctx: RemovalContext = { run, access: buildAccess(topology), dialogs, notify };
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
  }, [run, topology, dialogs, notify]);
}

function confirmLocal({ dialogs }: RemovalContext, nodes: readonly PlaygroundNode[]) {
  const names = nodes.map((n) => (n.type === 'producer' ? n.data.producer.name : n.type === 'consumer' ? n.data.consumer.name : '')).join(', ');
  return dialogs.confirm({ title: 'Remover simulação?', message: `Remover ${names}?`, confirmLabel: 'Remover', danger: true });
}

async function removeNode(ctx: RemovalContext, node: PlaygroundNode) {
  const { run, access, dialogs, notify } = ctx;
  switch (node.type) {
    case 'exchange': {
      const { name } = node.data.exchange;
      const denial = access.destroy('exchange', name);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: `Apagar a exchange "${name}"?`,
        message: <>Os bindings dela também serão removidos. {externalWarning(node.data.managed)}</>,
        confirmLabel: 'Apagar exchange',
        danger: true,
        requireText: name,
      });
      if (ok) await run(() => api.exchanges.delete(name, name), `Exchange "${name}" removida`);
      return;
    }
    case 'queue': {
      const { name, messages, consumers } = node.data.queue;
      const denial = access.destroy('queue', name);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: `Apagar a fila "${name}"?`,
        message: (
          <>
            {messages > 0 ? <b>{messages} mensagem(ns) serão perdidas. </b> : 'A fila está vazia. '}
            {consumers > 0 && <b>{consumers} consumer(s) serão desconectados. </b>}
            {externalWarning(node.data.managed)}
          </>
        ),
        confirmLabel: 'Apagar fila',
        danger: true,
        requireText: name,
      });
      if (ok) await run(() => api.queues.delete(name, name), `Fila "${name}" removida`);
      return;
    }
    case 'producer':
      await run(() => api.producers.delete(node.data.producer.id), `Producer "${node.data.producer.name}" removido`);
      return;
    case 'consumer':
      await run(() => api.consumers.delete(node.data.consumer.id), `Consumer "${node.data.consumer.name}" removido`);
      return;
  }
}

async function removeEdge({ run, access, dialogs, notify }: RemovalContext, edge: FlowEdge) {
  const link = edge.data?.link;
  switch (link?.kind) {
    case 'publish':
      return run(() => api.producers.update(link.producerId, { target: null }), 'Producer desconectado');
    case 'binding': {
      const { binding } = link;
      const destinationKind = binding.destinationType === 'exchange' ? 'exchange' : 'queue';
      const denial = access.modify('exchange', binding.source) ?? access.modify(destinationKind, binding.destination);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: 'Remover binding?',
        message: `Mensagens de "${binding.source}" deixarão de ser roteadas para "${binding.destination}".`,
        confirmLabel: 'Remover binding',
        danger: true,
      });
      return ok ? run(() => api.bindings.delete(binding), 'Binding removido') : null;
    }
    case 'consume':
      return run(() => api.consumers.detach(link.consumerId), 'Consumer desconectado');
    case 'deadLetter': {
      const denial = access.modify('queue', link.queue);
      if (denial) return notify(denial, 'error');
      const ok = await dialogs.confirm({
        title: 'Remover DLX?',
        message: `Mensagens rejeitadas/expiradas de "${link.queue}" passarão a ser descartadas.`,
        confirmLabel: 'Remover DLX',
        danger: true,
      });
      return ok ? run(() => api.queues.removeDeadLetter(link.queue), 'DLX removida') : null;
    }
    default:
      return null; // alternate exchange é um argumento fixo da exchange
  }
}

function externalWarning(managed: boolean) {
  return managed ? null : <b>Atenção: este recurso NÃO foi criado por este dashboard.</b>;
}
