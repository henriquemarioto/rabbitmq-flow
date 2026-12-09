'use client';

import { useRef, useState } from 'react';
import { ENVIRONMENT_COLOR } from '@/domain/connections';
import { VhostPicker } from '@/features/connections';
import { useI18n } from '@/i18n/react';
import type { ActiveConnectionInfo, Topology } from '@/shared/contracts';
import { Badge, BellIcon, BellOffIcon, Button, ButtonLink, Kbd, LocaleSwitch, LogoIcon, StatusDot } from '@/ui';
import type { NotifyStatus } from '../../hooks/use-alert-notifications';
import type { QueueAlert } from '../../model/alerts';
import { HelpDialog } from '../help/help-dialog';
import { AlertsMenu } from './alerts-menu';
import { ToolsMenu, type ToolItem } from './tools-menu';
import styles from './top-bar.module.css';

interface TopBarProps {
  topology: Topology | null;
  online: boolean;
  busy: boolean;
  /** Motivo do modo somente leitura, ou `null`. */
  readOnly: string | null;
  onFitView(): void;
  /** O vhost ativo foi trocado pelo seletor (a tela é remontada para ele). */
  onVhostSwitched(vhost: string, connection: ActiveConnectionInfo): void;
  alerts: readonly QueueAlert[];
  onFocusNode(nodeId: string): void;
  /** Link de download da exportação (com o filtro atual). */
  exportHref: string;
  onImport(file: File): void;
  /** Itens do menu "Ferramentas" (testador de roteamento etc.). */
  tools: readonly ToolItem[];
  /** Notificações do navegador para alertas novos (opt-in). */
  notifications: { status: NotifyStatus; onToggle(): void };
  onOpenPalette(): void;
}

export function TopBar({
  topology,
  online,
  busy,
  readOnly,
  onFitView,
  onVhostSwitched,
  alerts,
  onFocusNode,
  exportHref,
  onImport,
  tools,
  notifications,
  onOpenPalette,
}: TopBarProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const managementUrl = topology?.settings.managementUiUrl ?? null;
  const [helpOpen, setHelpOpen] = useState(false);
  const { t } = useI18n();
  const connection = topology?.settings.connection ?? null;
  const connected = online && !!topology?.connected;
  const status = t(!online ? 'topbar.offline' : connected ? 'topbar.connected' : 'topbar.waiting');
  const totals = topology?.queues.reduce((acc, q) => ({ ready: acc.ready + q.ready, unacked: acc.unacked + q.unacked }), { ready: 0, unacked: 0 });

  return (
    <header className={styles.bar}>
      <div className={styles.brand}>
        <LogoIcon size={32} />
        <span>
          RabbitMQ <b>Flow</b>
        </span>
      </div>

      {topology && totals && (
        <div className={styles.stats}>
          <Stat value={topology.exchanges.length} label="exchanges" />
          <Stat value={topology.queues.length} label={t('topbar.queues')} />
          <Stat value={totals.ready} label="ready" />
          <Stat value={totals.unacked} label="unacked" />
        </div>
      )}

      <div className={styles.right}>
        {topology && <AlertsMenu alerts={alerts} onFocus={onFocusNode} />}
        {topology && <NotifyToggle {...notifications} />}
        {topology && tools.length > 0 && <ToolsMenu items={tools} />}
        {topology && (
          <Button size="sm" onClick={onOpenPalette} title={t('palette.open')} aria-label={t('palette.title')}>
            <Kbd>{isMac() ? '⌘K' : 'Ctrl K'}</Kbd>
          </Button>
        )}
        {readOnly && (
          <Badge color="yellow" title={readOnly}>
            {t(connection?.readOnlySource === 'connection' ? 'topbar.readOnlyConnection' : 'topbar.readOnly')}
          </Badge>
        )}
        {topology && topology.session.user !== 'anonymous' && (
          <Badge tone="outline" title={t(topology.session.role === 'viewer' ? 'topbar.roleViewer' : 'topbar.roleAdmin')}>
            {topology.session.user} · {t(topology.session.role === 'viewer' ? 'topbar.roleViewer' : 'topbar.roleAdmin')}
          </Badge>
        )}
        {topology && connection && (
          <>
            <Badge color={ENVIRONMENT_COLOR[connection.environment]} title={t(`environment.${connection.environment}`)}>
              {connection.name}
            </Badge>
            <VhostPicker
              connectionId={connection.id}
              vhost={topology.settings.vhost}
              disabled={busy || topology.session.role === 'viewer'}
              onSwitched={onVhostSwitched}
            />
          </>
        )}
        <span className={styles.connection}>
          <StatusDot state={connected ? 'on' : 'off'} />
          {status}
        </span>
        <LocaleSwitch />
        <ButtonLink size="sm" href="/" title={t('topbar.connectionsTitle')}>
          {t('topbar.connections')}
        </ButtonLink>
        <Button size="sm" onClick={() => setHelpOpen(true)}>
          {t('topbar.help')}
        </Button>
        {managementUrl && (
          <ButtonLink size="sm" href={managementUrl} target="_blank" rel="noreferrer">
            Management UI ↗
          </ButtonLink>
        )}
        <ButtonLink size="sm" href={exportHref} download title={t('topbar.exportTitle')}>
          {t('topbar.export')}
        </ButtonLink>
        <Button size="sm" onClick={() => fileInput.current?.click()} disabled={busy || !!readOnly} title={readOnly ?? t('topbar.importTitle')}>
          {t('topbar.import')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // permite escolher o mesmo arquivo de novo
            if (file) onImport(file);
          }}
        />
        <Button size="sm" variant="accent" onClick={onFitView}>
          {t('topbar.fit')}
        </Button>
      </div>
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </header>
  );
}

/** Só renderizado no cliente (depois da primeira topologia): pode ler o navegador. */
const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** Sino das notificações: liga (pede permissão), desliga, ou explica por que não dá. */
function NotifyToggle({ status, onToggle }: { status: NotifyStatus; onToggle(): void }) {
  const { t } = useI18n();
  const title = t(status === 'on' ? 'notify.disable' : status === 'denied' ? 'notify.denied' : status === 'unsupported' ? 'notify.unsupported' : 'notify.enable');
  const on = status === 'on';
  return (
    <Button size="sm" variant={on ? 'accent' : undefined} onClick={onToggle} disabled={status === 'unsupported'} title={title} aria-label={t('notify.label')} aria-pressed={on}>
      {on ? <BellIcon /> : <BellOffIcon />}
    </Button>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <span className={styles.stat}>
      <b>{value}</b> {label}
    </span>
  );
}
