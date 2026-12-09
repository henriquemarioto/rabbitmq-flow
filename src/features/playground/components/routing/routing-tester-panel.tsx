'use client';

import { useState } from 'react';
import type { RoutingStep } from '@/domain/broker';
import { nodeId } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import type { Topology } from '@/shared/contracts';
import { Button, Field, Input, Select, Textarea } from '@/ui';
import type { RoutingTestInput, RoutingTesterState } from '../../hooks/use-routing-tester';
import { parseHeadersText } from '../../model/headers-text';
import styles from './routing-tester-panel.module.css';

interface RoutingTesterPanelProps {
  topology: Topology;
  state: RoutingTesterState;
  /** Exchange sugerida (ex.: aberto pelo inspector). Para trocar com o painel aberto, remonte com `key`. */
  preset: { exchange: string; at: number } | null;
  onTest(input: RoutingTestInput): void;
  onClear(): void;
  onClose(): void;
  onFocusNode(id: string): void;
}

/** Painel flutuante: escolhe exchange, routing key e headers e mostra o caminho simulado. */
export function RoutingTesterPanel({ topology, state, preset, onTest, onClear, onClose, onFocusNode }: RoutingTesterPanelProps) {
  const { t } = useI18n();
  const [exchange, setExchange] = useState(preset?.exchange ?? topology.exchanges[0]?.name ?? '');
  const [routingKey, setRoutingKey] = useState('');
  const [headers, setHeaders] = useState('');

  const options = [
    { value: '', label: t('routing.defaultExchange') },
    ...topology.exchanges.map((e) => ({ value: e.name, label: `${e.name} (${e.type})` })),
  ];

  return (
    <section className={styles.panel} aria-label={t('routing.title')}>
      <header className={styles.head}>
        <h3 className={styles.title}>{t('routing.title')}</h3>
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('routing.close')} title={t('routing.close')}>
          ×
        </button>
      </header>
      <form
        className={styles.body}
        onSubmit={(event) => {
          event.preventDefault();
          onTest({ exchange, routingKey, headers: parseHeadersText(headers) });
        }}
      >
        <p className={styles.muted}>{t('routing.subtitle')}</p>
        <Field label={t('routing.exchange')}>
          <Select name="exchange" value={exchange} options={options} onChange={(e) => setExchange(e.target.value)} />
        </Field>
        <Field label={t('routing.routingKey')}>
          <Input name="routingKey" value={routingKey} maxLength={255} onChange={(e) => setRoutingKey(e.target.value)} />
        </Field>
        <Field label={t('routing.headers')} hint={t('routing.headersHint')}>
          <Textarea name="headers" rows={2} value={headers} onChange={(e) => setHeaders(e.target.value)} />
        </Field>
        <div className={styles.buttons}>
          <Button type="submit" variant="primary" size="sm" disabled={state.status === 'loading'}>
            {state.status === 'loading' ? t('routing.running') : t('routing.run')}
          </Button>
          {state.status === 'done' && (
            <Button size="sm" onClick={onClear}>
              {t('routing.clear')}
            </Button>
          )}
        </div>
        {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
        {state.status === 'done' && <RoutingResultView state={state} onFocusNode={onFocusNode} />}
        <p className={styles.help}>{t('routing.help')}</p>
      </form>
    </section>
  );
}

function RoutingResultView({ state, onFocusNode }: { state: Extract<RoutingTesterState, { status: 'done' }>; onFocusNode(id: string): void }) {
  const { t } = useI18n();
  const { result } = state;
  const delivered = result.queues.length > 0 || result.hidden > 0;

  return (
    <div className={styles.result} data-testid="routing-result">
      <h4 className={styles.subtitle}>{t('routing.result')}</h4>
      {!delivered && <p className={styles.warning}>{t('routing.noQueues')}</p>}
      {result.queues.length > 0 && (
        <ul className={styles.queues}>
          {result.queues.map((queue) => (
            <li key={queue}>
              <button type="button" className={styles.queue} onClick={() => onFocusNode(nodeId('queue', queue))}>
                {queue}
              </button>
            </li>
          ))}
        </ul>
      )}
      {result.hidden > 0 && <p className={styles.muted}>{t('routing.hidden', { count: result.hidden })}</p>}
      {result.reason && <p className={styles.reason}>{t(`routing.reason.${result.reason}`, { type: result.unsupportedType ?? '' })}</p>}

      {result.steps.length > 0 && (
        <>
          <h4 className={styles.subtitle}>{t('routing.path')}</h4>
          <ol className={styles.steps}>
            {result.steps.map((step, i) => (
              <li key={i}>
                <StepLine step={step} />
              </li>
            ))}
          </ol>
        </>
      )}

      {result.nearMisses.length > 0 && (
        <>
          <h4 className={styles.subtitle}>{t('routing.nearMisses')}</h4>
          <ul className={styles.steps}>
            {result.nearMisses.map((miss) => (
              <li key={`${miss.destinationType}:${miss.destination}:${miss.bindingKey}`}>
                <code>{miss.bindingKey || t('common.emptyValue')}</code> → {miss.destination}{' '}
                <span className={styles.muted}>({t('routing.distance', { distance: miss.distance })})</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StepLine({ step }: { step: RoutingStep }) {
  const { t } = useI18n();
  const via = step.via === 'alternate' ? t('routing.viaAlternate') : step.via === 'default' ? t('routing.viaDefault') : t('routing.viaBinding');
  return (
    <>
      <b>{step.from || t('routing.defaultExchange')}</b> → <b>{step.to}</b>{' '}
      <span className={styles.muted}>
        ({via}
        {step.via === 'binding' && step.bindingKey ? `: ${step.bindingKey}` : ''})
      </span>
    </>
  );
}
