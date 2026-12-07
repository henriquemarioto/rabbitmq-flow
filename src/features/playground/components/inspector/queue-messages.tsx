'use client';

import { useState } from 'react';
import type { PeekedMessage } from '@/shared/contracts';
import { useI18n } from '@/i18n/react';
import { Badge, Button, CodeBlock, Section } from '@/ui';
import { playgroundApi } from '../../api/playground-api';
import styles from './inspector.module.css';
import { MessageBrowserDialog } from './message-browser-dialog';

type PeekState = { status: 'idle' } | { status: 'loading' } | { status: 'loaded'; messages: PeekedMessage[] } | { status: 'error'; message: string };

const PEEK_COUNT = 10;

/** Espia as mensagens da fila sem consumi-las (get + requeue). Remonte com `key` ao trocar de fila. */
export function QueueMessages({ queue, denied }: { queue: string; denied: string | null }) {
  const [state, setState] = useState<PeekState>({ status: 'idle' });
  const [browsing, setBrowsing] = useState(false);
  const { t } = useI18n();

  const load = async () => {
    setState({ status: 'loading' });
    try {
      setState({ status: 'loaded', messages: await playgroundApi.queues.peek(queue, PEEK_COUNT) });
    } catch (error) {
      setState({ status: 'error', message: (error as Error).message });
    }
  };

  return (
    <Section
      title={t('inspector.messages')}
      action={
        <Button
          size="xs"
          onClick={load}
          disabled={state.status === 'loading' || !!denied}
          title={denied ?? t('inspector.peekTitle', { count: PEEK_COUNT })}
        >
          {state.status === 'loading' ? '…' : t('inspector.peek')}
        </Button>
      }
    >
      {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
      {state.status === 'loaded' && state.messages.length === 0 && <p className={styles.muted}>{t('inspector.queueEmpty')}</p>}
      {state.status === 'loaded' && state.messages.map((message, i) => <MessageCard key={i} message={message} />)}
      <Button size="sm" block onClick={() => setBrowsing(true)} disabled={!!denied} title={denied ?? undefined}>
        {t('browser.open')}
      </Button>
      {browsing && <MessageBrowserDialog queue={queue} denied={denied} onClose={() => setBrowsing(false)} />}
    </Section>
  );
}

function MessageCard({ message }: { message: PeekedMessage }) {
  const { t } = useI18n();
  return (
    <div className={styles.message}>
      <div className={styles.messageMeta}>
        <span>ex: {message.exchange || '(default)'}</span>
        <span>rk: {message.routingKey}</span>
        {message.redelivered && <Badge tone="outline" color="yellow">redelivered</Badge>}
      </div>
      <CodeBlock>{message.payload}</CodeBlock>
      {message.deaths.length > 0 && (
        <div className={styles.death}>x-death: {message.deaths.map((d) => t('inspector.death', { reason: d.reason, queue: d.queue, count: d.count })).join(' · ')}</div>
      )}
    </div>
  );
}
