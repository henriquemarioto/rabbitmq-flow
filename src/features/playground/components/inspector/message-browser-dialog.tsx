'use client';

import { useMemo, useState } from 'react';
import type { PeekedMessage } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { Badge, Button, Checkbox, Input, Modal, Select } from '@/ui';
import { playgroundApi } from '../../api/playground-api';
import { useAccess } from '../../commands/access-context';
import { useCommands } from '../../commands/commands-context';
import { canRepublish, groupByDeath, ndjsonFileName, prettyPayload, searchMessages, toNdjson } from '../../model/message-browser';
import styles from './message-browser-dialog.module.css';

const COUNTS = ['10', '50', '100'] as const;

type LoadState = { status: 'idle' } | { status: 'loading' } | { status: 'loaded'; messages: PeekedMessage[] } | { status: 'error'; message: string };

/**
 * Navegador de mensagens de uma fila: lê com get + requeue (mesma rota e proteções do "Espiar"),
 * busca, agrupa por motivo de dead-letter, exporta NDJSON (gerado no navegador) e republica cópias.
 */
export function MessageBrowserDialog({ queue, denied, onClose }: { queue: string; denied: string | null; onClose(): void }) {
  const { t } = useI18n();
  const access = useAccess();
  const commands = useCommands();
  const [count, setCount] = useState<string>('50');
  const [state, setState] = useState<LoadState>({ status: 'idle' });
  const [term, setTerm] = useState('');
  const [grouped, setGrouped] = useState(false);
  // Com o formulário de republicação aberto por cima, o Esc deve fechar só ele.
  const [nested, setNested] = useState(false);

  const messages = useMemo(() => (state.status === 'loaded' ? state.messages : []), [state]);
  const shown = useMemo(() => searchMessages(messages, term), [messages, term]);
  const groups = useMemo(() => (grouped ? groupByDeath(shown) : [{ key: 'all', reason: null, queue: null, messages: shown }]), [grouped, shown]);

  const load = async () => {
    setState({ status: 'loading' });
    try {
      setState({ status: 'loaded', messages: await playgroundApi.queues.peek(queue, Number(count)) });
    } catch (error) {
      setState({ status: 'error', message: (error as Error).message });
    }
  };

  const download = () => {
    // Gerado no navegador: o conteúdo já está aqui, não há rota de exportação no servidor.
    const url = URL.createObjectURL(new Blob([toNdjson(shown)], { type: 'application/x-ndjson' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = ndjsonFileName(queue, new Date());
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const republish = async (message: PeekedMessage) => {
    setNested(true);
    try {
      await commands.message.republish(message);
    } finally {
      setNested(false);
    }
  };

  return (
    <Modal
      size="lg"
      title={t('browser.title', { queue })}
      subtitle={t('browser.subtitle')}
      onClose={() => !nested && onClose()}
      footer={
        <>
          <Button onClick={download} disabled={shown.length === 0} title={t('browser.downloadTitle')}>
            {t('browser.download')}
          </Button>
          <Button onClick={onClose}>{t('routing.close')}</Button>
        </>
      }
    >
      <div className={styles.toolbar}>
        <label className={styles.count}>
          <span>{t('browser.count')}</span>
          <Select value={count} options={COUNTS.map((c) => ({ value: c, label: c }))} onChange={(e) => setCount(e.target.value)} />
        </label>
        <Button variant="primary" size="sm" onClick={() => void load()} disabled={state.status === 'loading' || !!denied} title={denied ?? undefined}>
          {state.status === 'loading' ? t('browser.loading') : t('browser.load')}
        </Button>
      </div>
      {denied && <p className={styles.muted}>{denied}</p>}
      {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
      {state.status === 'loaded' && (
        <>
          <div className={styles.toolbar}>
            <Input className={styles.search} value={term} placeholder={t('browser.search')} aria-label={t('browser.search')} onChange={(e) => setTerm(e.target.value)} />
            <Checkbox label={t('browser.groupBy')} checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
          </div>
          <p className={styles.muted}>{t('browser.shown', { shown: shown.length, total: messages.length })}</p>
          {messages.length === 0 && <p className={styles.muted}>{t('browser.empty')}</p>}
          {messages.length > 0 && shown.length === 0 && <p className={styles.muted}>{t('browser.noMatch')}</p>}
          {groups.map((group) => (
            <section key={group.key} className={styles.group}>
              {group.reason && (
                <h4 className={styles.groupTitle}>
                  {t(`browser.reason.${group.reason}`)}
                  {group.queue && ` · ${t('browser.originalQueue', { queue: group.queue })}`} <Badge tone="outline">{group.messages.length}</Badge>
                </h4>
              )}
              {group.messages.map((message, i) => (
                <MessageItem key={i} message={message} readOnly={access.readOnly} onRepublish={() => void republish(message)} />
              ))}
            </section>
          ))}
        </>
      )}
    </Modal>
  );
}

function MessageItem({ message, readOnly, onRepublish }: { message: PeekedMessage; readOnly: string | null; onRepublish(): void }) {
  const { t } = useI18n();
  const allowed = canRepublish(message);
  const properties = Object.entries(message.properties).filter(([, value]) => value !== null);
  const headers = Object.entries(message.headers);

  return (
    <article className={styles.message} data-testid="browser-message">
      <div className={styles.meta}>
        <span>ex: {message.exchange || '(default)'}</span>
        <span>rk: {message.routingKey || t('common.emptyValue')}</span>
        <span>{message.payloadBytes} B</span>
        {message.redelivered && (
          <Badge tone="outline" color="yellow">
            redelivered
          </Badge>
        )}
        {message.deaths[0] && (
          <Badge tone="outline" color="red">
            {message.deaths[0].reason} ×{message.deaths[0].count}
          </Badge>
        )}
      </div>
      <pre className={styles.payload}>{prettyPayload(message)}</pre>
      {message.payloadEncoding === 'base64' && <p className={styles.warning}>{t('browser.binary')}</p>}
      {message.truncated && <p className={styles.warning}>{t('browser.truncated', { bytes: message.payloadBytes })}</p>}
      {(headers.length > 0 || properties.length > 0) && (
        <details className={styles.details}>
          <summary>
            {t('browser.headers')} ({headers.length}) · {t('browser.properties')} ({properties.length})
          </summary>
          <dl className={styles.kv}>
            {properties.map(([key, value]) => (
              <div key={`p:${key}`}>
                <dt>{key}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
            {headers.map(([key, value]) => (
              <div key={`h:${key}`}>
                <dt>{key}</dt>
                <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <div className={styles.actions}>
        <Button
          size="xs"
          onClick={onRepublish}
          disabled={!allowed.ok || !!readOnly}
          title={!allowed.ok ? t(allowed.reason) : (readOnly ?? undefined)}
        >
          {t('browser.republish')}
        </Button>
      </div>
    </article>
  );
}
