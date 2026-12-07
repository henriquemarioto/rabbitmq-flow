'use client';

import { useMemo } from 'react';
import type { PeekedMessage } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { useDialogs } from '../components/dialogs/dialog-provider';
import { playgroundApi as api } from '../api/playground-api';
import { flag, text } from '../model/form-spec';
import { republishForm } from '../model/forms';
import { headerLines, parseHeaderLines, republishDraft } from '../model/message-browser';
import type { CommandDeps, MessageCommands } from './types';

/**
 * Ações sobre mensagens lidas pelo navegador de mensagens. Republicar usa a mesma rota de
 * publicação (e as mesmas proteções no servidor): não existe operação nova no broker.
 */
export function useMessageCommands({ run, topology }: CommandDeps): MessageCommands {
  const { ask } = useDialogs();
  const { t } = useI18n();

  return useMemo<MessageCommands>(
    () => ({
      async republish(message: PeekedMessage) {
        const draft = republishDraft(message);
        // O destino sugerido entra na lista mesmo se estiver fora do canvas (filtro ou limite).
        const withDraft = (names: string[], type: 'exchange' | 'queue') =>
          draft.target.type === type && !names.includes(draft.target.name) ? [draft.target.name, ...names] : names;
        const exchanges = withDraft((topology?.exchanges ?? []).map((e) => e.name), 'exchange');
        const queues = withDraft((topology?.queues ?? []).map((q) => q.name), 'queue');
        const warning = draft.nonStringHeaders.length ? ` ${t('browser.republishNonStringHeaders', { headers: draft.nonStringHeaders.join(', ') })}` : '';
        const values = await ask({
          title: t('browser.republishTitle'),
          subtitle: `${t('browser.republishSubtitle')}${warning}`,
          fields: republishForm(exchanges, queues),
          initial: {
            target: draft.target.type,
            exchange: draft.target.type === 'exchange' ? draft.target.name : (exchanges[0] ?? ''),
            queue: draft.target.type === 'queue' ? draft.target.name : (queues[0] ?? ''),
            routingKey: draft.routingKey,
            payload: draft.payload,
            headers: headerLines(draft.headers),
            priority: draft.priority,
            persistent: draft.persistent,
          },
          submitLabel: t('publish.submit'),
        });
        if (!values) return false;
        const body = {
          payload: text(values, 'payload'),
          headers: parseHeaderLines(text(values, 'headers')),
          persistent: flag(values, 'persistent'),
          priority: text(values, 'priority'),
          count: 1,
        };
        const result =
          text(values, 'target') === 'exchange'
            ? await run(() => api.exchanges.publish(text(values, 'exchange'), { ...body, routingKey: text(values, 'routingKey') }), t('browser.republished'))
            : await run(() => api.queues.publish(text(values, 'queue'), body), t('browser.republished'));
        return result !== null;
      },
    }),
    [ask, run, t, topology],
  );
}
