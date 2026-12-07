'use client';

import { useState } from 'react';
import { useI18n } from '@/i18n/react';
import type { ActiveConnectionInfo } from '@/shared/contracts';
import { Select, useToast } from '@/ui';
import { connectionsApi } from '../api/connections-api';
import styles from './connections.module.css';

interface VhostPickerProps {
  connectionId: string;
  vhost: string;
  /** Leitores não trocam de vhost (a troca reativa a conexão do processo inteiro). */
  disabled: boolean;
  /** Chamado depois que o servidor ativou o vhost novo (com a sessão criada para ele). */
  onSwitched(vhost: string, connection: ActiveConnectionInfo): void;
}

/** Troca o vhost da conexão ativa (reativa a mesma conexão com outro vhost). */
export function VhostPicker({ connectionId, vhost, disabled, onSwitched }: VhostPickerProps) {
  const { t } = useI18n();
  const notify = useToast();
  const [vhosts, setVhosts] = useState<string[] | null>(null);
  const [switching, setSwitching] = useState(false);

  // A lista vem só quando o usuário abre o seletor (evita uma chamada à Management API a cada tela).
  const load = () => {
    if (vhosts || disabled) return;
    connectionsApi
      .vhosts({ id: connectionId })
      .then((list) => setVhosts(list.vhosts))
      .catch((error: Error) => {
        setVhosts([]);
        notify(error.message, 'error');
      });
  };

  const switchTo = async (next: string) => {
    if (next === vhost) return;
    setSwitching(true);
    try {
      const connection = await connectionsApi.activate(connectionId, { vhost: next });
      notify(t('topbar.vhostSwitched', { vhost: next }), 'ok');
      onSwitched(next, connection);
    } catch (error) {
      notify((error as Error).message, 'error');
    } finally {
      setSwitching(false);
    }
  };

  const options = [...new Set([vhost, ...(vhosts ?? [])])].map((v) => ({ value: v, label: v }));
  return (
    <Select
      className={styles.vhostPicker}
      aria-label={t('topbar.vhost')}
      title={t('topbar.vhost')}
      value={vhost}
      options={options}
      disabled={disabled || switching}
      onFocus={load}
      onMouseDown={load}
      onChange={(e) => void switchTo(e.target.value)}
    />
  );
}
