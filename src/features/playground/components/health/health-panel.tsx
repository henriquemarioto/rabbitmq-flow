'use client';

import type { HealthCheck } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import { Badge, Button, Modal } from '@/ui';
import { useHealthReport } from '../../hooks/use-health-report';
import { groupChecks, SEVERITY_COLOR } from '../../model/health';
import styles from './health-panel.module.css';

/** Painel de saúde do broker e do vhost: problemas primeiro, cada um com explicação e correção. */
export function HealthPanel({ onClose }: { onClose(): void }) {
  const { t, locale } = useI18n();
  const { state, refresh } = useHealthReport();

  const subtitle =
    state.status === 'done'
      ? t('health.generatedAt', { version: state.report.version, time: new Date(state.report.generatedAt).toLocaleTimeString(locale === 'pt' ? 'pt-BR' : 'en-US') })
      : t('health.subtitle');

  return (
    <Modal
      size="lg"
      title={t('health.title')}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <Button onClick={refresh} disabled={state.status === 'loading'}>
            {t('health.refresh')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </>
      }
    >
      {state.status === 'loading' && <p className={styles.muted}>{t('health.loading')}</p>}
      {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
      {state.status === 'done' && <Report checks={state.report.checks} />}
    </Modal>
  );
}

function Report({ checks }: { checks: readonly HealthCheck[] }) {
  const { t } = useI18n();
  const { problems, passed } = groupChecks(checks);
  return (
    <div className={styles.report}>
      <ul className={styles.list} aria-label={t('health.title')}>
        {problems.map((check) => (
          <CheckItem key={check.id} check={check} />
        ))}
      </ul>
      {passed.length > 0 && (
        <section className={styles.passed}>
          <h4 className={styles.passedTitle}>{t('health.passed')}</h4>
          <div className={styles.chips}>
            {passed.map((check) => (
              <Badge key={check.id} color="green" title={t(`health.${check.id}.explain`, check.params)}>
                ✓ {t(`health.${check.id}.title`)}
              </Badge>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function CheckItem({ check }: { check: HealthCheck }) {
  const { t } = useI18n();
  const more = check.total - check.subjects.length;
  return (
    <li className={styles.check} data-severity={check.severity}>
      <div className={styles.checkHead}>
        <Badge color={SEVERITY_COLOR[check.severity]}>{t(`health.severity.${check.severity}`)}</Badge>
        <b>{t(`health.${check.id}.title`)}</b>
      </div>
      <p className={styles.text}>{t(`health.${check.id}.explain`, check.params)}</p>
      {check.subjects.length > 0 && (
        <p className={styles.subjects}>
          {check.subjects.join(', ')}
          {more > 0 && ` ${t('health.more', { count: more })}`}
        </p>
      )}
      <p className={styles.fix}>
        <b>{t('health.fix')}:</b> {t(`health.${check.id}.fix`)}
      </p>
    </li>
  );
}
