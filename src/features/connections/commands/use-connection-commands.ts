'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { useI18n } from '@/i18n/react';
import type { ConnectionSummary, ConnectionTestResult } from '@/shared/contracts';
import { useToast } from '@/ui';
import { connectionsApi } from '../api/connections-api';
import { toCreateInput, toPatchInput, toTestInput, type ConnectionForm } from '../model/connection-form';
import { isAlreadyOpen } from '../model/open-connection';

/** Canvas da conexão ativa. */
export const CANVAS_PATH = '/canvas';

export interface ConnectionCommands {
  /** Salva (cria ou edita). Erros sobem para o formulário mostrar. */
  save(form: ConnectionForm, editing: ConnectionSummary | null): Promise<void>;
  remove(connection: ConnectionSummary): Promise<void>;
  test(form: ConnectionForm, id: string | null): Promise<ConnectionTestResult>;
  listVhosts(form: ConnectionForm, id: string | null): Promise<string[]>;
  /** Ativa (se ainda não for a ativa) e abre o canvas. */
  open(connection: ConnectionSummary): Promise<void>;
  disconnect(): Promise<void>;
}

/** Ações da tela de conexões. Cada uma recarrega a lista no fim. */
export function useConnectionCommands(reload: () => Promise<void>): ConnectionCommands {
  const router = useRouter();
  const notify = useToast();
  const { t } = useI18n();

  const guarded = useCallback(
    async (action: () => Promise<void>) => {
      try {
        await action();
      } catch (error) {
        notify((error as Error).message, 'error');
      } finally {
        void reload();
      }
    },
    [notify, reload],
  );

  const save = useCallback<ConnectionCommands['save']>(
    async (form, editing) => {
      const saved = editing ? await connectionsApi.update(editing.id, toPatchInput(form)) : await connectionsApi.create(toCreateInput(form));
      notify(t('home.saved', { name: saved.name }), 'ok');
      void reload();
    },
    [notify, reload, t],
  );

  const remove = useCallback<ConnectionCommands['remove']>(
    (connection) =>
      guarded(async () => {
        await connectionsApi.delete(connection.id, connection.name);
        notify(t('home.deleted', { name: connection.name }), 'ok');
      }),
    [guarded, notify, t],
  );

  const open = useCallback<ConnectionCommands['open']>(
    (connection) =>
      guarded(async () => {
        // A lista na tela pode estar velha (outra aba trocou a conexão): confere o estado atual.
        // Reativar a conexão já ativa recriaria a sessão (e reiniciaria a simulação) sem necessidade.
        const page = await connectionsApi.page();
        const fresh = page.connections.find((c) => c.id === connection.id) ?? connection;
        if (!isAlreadyOpen(page, fresh)) await connectionsApi.activate(fresh.id, fresh.lastVhost ? { vhost: fresh.lastVhost } : {});
        router.push(CANVAS_PATH);
      }),
    [guarded, router],
  );

  const disconnect = useCallback<ConnectionCommands['disconnect']>(() => guarded(() => connectionsApi.deactivate().then(() => undefined)), [guarded]);

  return useMemo(
    () => ({
      save,
      remove,
      open,
      disconnect,
      test: (form, id) => connectionsApi.test(toTestInput(form, id)),
      listVhosts: async (form, id) => (await connectionsApi.vhosts(toTestInput(form, id))).vhosts,
    }),
    [save, remove, open, disconnect],
  );
}
