'use client';

import type { Connection } from '@xyflow/react';
import { useCallback } from 'react';
import { usesRoutingKey, type DestinationType } from '@/domain/broker';
import { parseNodeId } from '@/domain/layout';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs } from '../components/dialogs/dialog-provider';
import { text } from '../model/form-spec';
import { bindingKeyForm, deadLetterForm, headersBindingForm, headersForm, routingKeyForm } from '../model/forms';
import { headersToText, parseHeadersText } from '../model/headers-text';
import type { CommandDeps } from './types';

/**
 * Traduz uma conexão desenhada no canvas na operação correspondente:
 * destino do producer, binding, dead-letter ou consumo.
 */
export function useConnectionCommand({ topology, run }: CommandDeps) {
  const { ask } = useDialogs();

  return useCallback(
    async (connection: Connection) => {
      const source = parseNodeId(connection.source);
      const target = parseNodeId(connection.target);
      const exchangeType = (name: string) => topology?.exchanges.find((e) => e.name === name)?.type;

      // producer → exchange | fila: define o destino das publicações
      if (source.kind === 'producer' && (target.kind === 'exchange' || target.kind === 'queue')) {
        const producer = topology?.producers.find((p) => p.id === source.key);
        const patch: Parameters<typeof api.producers.update>[1] = { target: { type: target.kind, name: target.key } };
        const type = target.kind === 'exchange' ? exchangeType(target.key) : undefined;
        if (type && usesRoutingKey(type)) {
          const v = await ask({
            title: `Publicar em "${target.key}" (${type})`,
            fields: routingKeyForm(type),
            initial: { routingKey: producer?.routingKey },
            submitLabel: 'Conectar',
          });
          if (!v) return;
          patch.routingKey = text(v, 'routingKey');
        } else if (type === 'headers') {
          const v = await ask({
            title: `Publicar em "${target.key}" (headers)`,
            fields: headersForm('Headers da mensagem (chave=valor, um por linha)'),
            initial: { headers: headersToText(producer?.headers) },
            submitLabel: 'Conectar',
          });
          if (!v) return;
          patch.headers = parseHeadersText(text(v, 'headers'));
        }
        await run(() => api.producers.update(source.key, patch), 'Producer conectado');
        return;
      }

      // exchange → fila | exchange: binding
      if (source.kind === 'exchange' && (target.kind === 'queue' || target.kind === 'exchange')) {
        const type = exchangeType(source.key);
        const binding = {
          source: source.key,
          destination: target.key,
          destinationType: target.kind satisfies DestinationType,
          routingKey: '',
          arguments: {} as Record<string, string>,
        };
        if (type && usesRoutingKey(type)) {
          const v = await ask({
            title: `Binding ${source.key} → ${target.key}`,
            subtitle:
              type === 'topic'
                ? 'Padrões: * casa exatamente uma palavra, # casa zero ou mais. Ex: pedido.*, #.erro'
                : 'A mensagem chega se a routing key for exatamente igual.',
            fields: bindingKeyForm,
            initial: { routingKey: type === 'direct' ? target.key : '#' },
            submitLabel: 'Criar binding',
          });
          if (!v) return;
          binding.routingKey = text(v, 'routingKey');
        } else if (type === 'headers') {
          const v = await ask({ title: `Binding ${source.key} → ${target.key} (headers)`, fields: headersBindingForm, submitLabel: 'Criar binding' });
          if (!v) return;
          binding.arguments = { 'x-match': text(v, 'match'), ...parseHeadersText(text(v, 'headers')) };
        }
        await run(() => api.bindings.create(binding), 'Binding criado');
        return;
      }

      // fila (saída DLX) → exchange: dead letter exchange
      if (source.kind === 'queue' && target.kind === 'exchange') {
        const v = await ask({
          title: `Dead letter: ${source.key} → ${target.key}`,
          subtitle:
            'Mensagens rejeitadas (nack sem requeue), expiradas por TTL ou descartadas por overflow serão republicadas nesta exchange.',
          fields: deadLetterForm,
          submitLabel: 'Definir DLX',
        });
        if (!v) return;
        await run(() => api.queues.setDeadLetter(source.key, { exchange: target.key, routingKey: text(v, 'routingKey') }), 'Dead letter exchange definida');
        return;
      }

      // fila → consumer: começa a consumir
      if (source.kind === 'queue' && target.kind === 'consumer') {
        const updated = await run(() => api.consumers.update(target.key, { queue: source.key }));
        if (updated) await run(() => api.consumers.start(target.key), `Consumer consumindo de "${source.key}"`);
      }
    },
    [ask, run, topology],
  );
}
