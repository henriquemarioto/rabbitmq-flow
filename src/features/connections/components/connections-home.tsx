'use client';

import { useState } from 'react';
import { HTML_LANG } from '@/i18n';
import { useI18n } from '@/i18n/react';
import type { ConnectionsPage, ConnectionSummary } from '@/shared/contracts';
import { Badge, Button, EmptyState, Field, Input, LocaleSwitch, LogoIcon, Modal, ToastProvider } from '@/ui';
import { useConnectionCommands, type ConnectionCommands } from '../commands/use-connection-commands';
import { useConnections } from '../hooks/use-connections';
import { environmentColor, hasEndpoint, type EditableConnection } from '../model/connection-form';
import { ConnectionFormDialog } from './connection-form-dialog';
import styles from './connections.module.css';

/** Tela inicial: conexões salvas e a do `.env`, com criar, editar, apagar e abrir. */
export function ConnectionsHome() {
  return (
    <ToastProvider>
      <Home />
    </ToastProvider>
  );
}

type Dialog = { kind: 'form'; editing: EditableConnection | null } | { kind: 'delete'; connection: ConnectionSummary } | null;

function Home() {
  const { t } = useI18n();
  const { page, error, reload } = useConnections();
  const commands = useConnectionCommands(reload);
  const [dialog, setDialog] = useState<Dialog>(null);

  const viewer = page?.session.role === 'viewer';
  const canManage = !!page && !viewer && page.managementAllowed && page.vault.state !== 'locked';

  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <div className={styles.brand}>
          <LogoIcon size={32} />
          <span>
            RabbitMQ <b>Flow</b>
          </span>
        </div>
        <div className={styles.barRight}>
          {page && page.session.user !== 'anonymous' && (
            <Badge tone="outline">
              {page.session.user} · {t(viewer ? 'topbar.roleViewer' : 'topbar.roleAdmin')}
            </Badge>
          )}
          <LocaleSwitch />
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.heading}>
          <div>
            <h1 className={styles.title}>{t('home.title')}</h1>
            <p className={styles.subtitle}>{t('home.subtitle')}</p>
          </div>
          {canManage && (
            <Button variant="primary" onClick={() => setDialog({ kind: 'form', editing: null })}>
              + {t('home.newConnection')}
            </Button>
          )}
        </div>

        {error && <p className={styles.bannerDanger}>{t('home.loadFailed', { reason: error })}</p>}
        {page && <Banners page={page} viewer={viewer} />}

        {page && page.connections.length === 0 && (
          <EmptyState title={t('home.empty')}>
            {canManage && (
              <Button variant="primary" onClick={() => setDialog({ kind: 'form', editing: null })}>
                + {t('home.newConnection')}
              </Button>
            )}
          </EmptyState>
        )}

        {page && page.connections.length > 0 && (
          <ul className={styles.list}>
            {page.connections.map((connection) => (
              <ConnectionCard
                key={connection.id}
                connection={connection}
                viewer={viewer}
                canManage={canManage}
                commands={commands}
                onEdit={(editing) => setDialog({ kind: 'form', editing })}
                onDelete={() => setDialog({ kind: 'delete', connection })}
              />
            ))}
          </ul>
        )}
      </main>

      {dialog?.kind === 'form' && <ConnectionFormDialog editing={dialog.editing} commands={commands} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && (
        <DeleteDialog
          connection={dialog.connection}
          onClose={() => setDialog(null)}
          onConfirm={() => {
            setDialog(null);
            void commands.remove(dialog.connection);
          }}
        />
      )}
    </div>
  );
}

function Banners({ page, viewer }: { page: ConnectionsPage; viewer: boolean }) {
  const { t } = useI18n();
  return (
    <>
      {page.vault.state === 'locked' && <p className={styles.bannerDanger}>{t('vault.locked')}</p>}
      {page.vault.keySource === 'file' && page.managementAllowed && !viewer && (
        <p className={styles.bannerWarn}>{t('vault.keyGeneratedHint')}</p>
      )}
      {!page.managementAllowed && <p className={styles.bannerInfo}>{t('home.managementDisabled')}</p>}
      {viewer && <p className={styles.bannerInfo}>{t('home.viewerHint')}</p>}
    </>
  );
}

interface ConnectionCardProps {
  connection: ConnectionSummary;
  viewer: boolean;
  canManage: boolean;
  commands: ConnectionCommands;
  onEdit(connection: EditableConnection): void;
  onDelete(): void;
}

function ConnectionCard({ connection, viewer, canManage, commands, onEdit, onDelete }: ConnectionCardProps) {
  const { t, locale } = useI18n();
  const color = environmentColor(connection.environment);
  const isEnv = connection.source === 'env';
  // O servidor só manda o endpoint para administradores (o leitor vê nome, ambiente e vhost).
  const { endpoint } = connection;
  // Ativar troca a conexão do processo inteiro: o leitor só pode abrir a que já está ativa.
  const canOpen = !viewer || connection.active;
  const lastUsed = connection.lastUsedAt
    ? t('home.lastUsed', { when: new Date(connection.lastUsedAt).toLocaleString(HTML_LANG[locale], { dateStyle: 'medium', timeStyle: 'short' }) })
    : t('home.never');

  return (
    <li>
      <article className={styles.card} aria-label={connection.name} data-active={connection.active || undefined}>
        <div className={styles.stripe} style={{ background: `var(--${color})` }} />
        <div className={styles.cardBody}>
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>{connection.name}</h2>
            <Badge color={color}>{t(`environment.${connection.environment}`)}</Badge>
            {connection.active && <Badge color="ink">{t('home.active')}</Badge>}
            {connection.effective.readOnly && <Badge color="yellow">{t('home.readOnly')}</Badge>}
            {isEnv && (
              <Badge tone="outline" title={t('home.envSourceHint')}>
                {t('home.envSource')}
              </Badge>
            )}
          </div>
          <dl className={styles.facts}>
            <dt>{t('connection.form.host')}</dt>
            {endpoint ? (
              <dd className={styles.mono}>
                {endpoint.scheme}://{endpoint.host}:{endpoint.port}
              </dd>
            ) : (
              <dd>{t('home.endpointHidden')}</dd>
            )}
            <dt>{t('connection.form.vhost')}</dt>
            <dd className={styles.mono}>{connection.vhost}</dd>
            {endpoint && (
              <>
                <dt>{t('connection.form.username')}</dt>
                <dd className={styles.mono}>{endpoint.username}</dd>
              </>
            )}
          </dl>
          <p className={styles.lastUsed}>{lastUsed}</p>
          <div className={styles.actions}>
            <Button variant="primary" size="sm" disabled={!canOpen} title={canOpen ? undefined : t('home.viewerHint')} onClick={() => void commands.open(connection)}>
              {t('home.open')}
            </Button>
            {connection.editable && canManage && hasEndpoint(connection) && (
              <>
                <Button size="sm" onClick={() => onEdit(connection)}>
                  {t('home.edit')}
                </Button>
                <Button size="sm" variant="danger" onClick={onDelete}>
                  {t('home.delete')}
                </Button>
              </>
            )}
            {connection.active && !viewer && (
              <Button size="sm" variant="dark" onClick={() => void commands.disconnect()}>
                {t('home.disconnect')}
              </Button>
            )}
          </div>
        </div>
      </article>
    </li>
  );
}

function DeleteDialog({ connection, onClose, onConfirm }: { connection: ConnectionSummary; onClose(): void; onConfirm(): void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const ready = typed === connection.name;
  return (
    <Modal
      title={t('home.deleteTitle')}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onConfirm();
      }}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" disabled={!ready}>
            {t('home.delete')}
          </Button>
        </>
      }
    >
      <p>{t('home.deleteConfirm', { name: connection.name })}</p>
      <Field label={t('connection.form.name')}>
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" />
      </Field>
    </Modal>
  );
}
