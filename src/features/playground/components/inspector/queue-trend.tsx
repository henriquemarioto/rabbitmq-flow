'use client';

import type { DrainEstimate } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import type { QueueHistoryView } from '@/shared/contracts';
import { Section, Sparkline } from '@/ui';
import { formatDuration } from '../../model/format';
import { COLORS } from '../../model/theme';
import styles from './queue-insights.module.css';

/** Sparklines do histórico recente e a previsão de esvaziamento. */
export function QueueTrend({ history }: { history: QueueHistoryView | null }) {
  const { t } = useI18n();
  const samples = history?.samples ?? [];
  const seconds = Math.round((history?.intervalMs ?? 10_000) / 1000);
  const first = samples[0];
  const last = samples.at(-1);
  const minutes = first && last ? Math.max(1, Math.round((last.t - first.t) / 60_000)) : 0;
  const series = [
    { key: 'ready', label: t('history.ready'), values: samples.map((s) => s.ready), color: COLORS.ink, last: last?.ready },
    { key: 'unacked', label: t('history.unacked'), values: samples.map((s) => s.unacked), color: COLORS.violet, last: last?.unacked },
    { key: 'publish', label: t('history.publish'), values: samples.map((s) => s.publishRate), color: COLORS.orange, last: last?.publishRate },
    { key: 'deliver', label: t('history.deliver'), values: samples.map((s) => s.deliverRate), color: COLORS.green, last: last?.deliverRate },
  ];

  return (
    <Section title={t('history.title')}>
      {history && <DrainLine drain={history.drain} />}
      {samples.length === 0 ? (
        <p className={styles.muted}>{t('history.collecting', { seconds })}</p>
      ) : (
        <>
          <div className={styles.series}>
            {series.map((s) => (
              <div key={s.key} className={styles.row}>
                <span className={styles.rowLabel}>{s.label}</span>
                <Sparkline values={s.values} width={130} height={24} color={s.color} label={s.label} />
                <b className={styles.rowValue}>{s.key === 'publish' || s.key === 'deliver' ? `${s.last ?? 0}/s` : (s.last ?? 0)}</b>
              </div>
            ))}
          </div>
          <p className={styles.muted}>{t('history.window', { minutes, seconds })}</p>
        </>
      )}
    </Section>
  );
}

function DrainLine({ drain }: { drain: DrainEstimate }) {
  const { t } = useI18n();
  const text = drain.kind === 'draining' ? t('drain.draining', { time: formatDuration(drain.seconds) }) : t(`drain.${drain.kind}`);
  return (
    <p className={styles[`drain_${drain.kind}`]} data-testid="drain-estimate">
      {text}
    </p>
  );
}
