'use client';

import { useState } from 'react';
import { isEmptyDiff, type DiffSection, type TopologyDiff } from '@/domain/broker';
import { useI18n } from '@/i18n/react';
import type { TopologyDiffView } from '@/shared/contracts';
import { Badge, Button, Field, Input, Modal, Select } from '@/ui';
import { useEnvironmentDiff } from '../../hooks/use-environment-diff';
import styles from './diff-dialog.module.css';

interface DiffDialogProps {
  /** Conexão e vhost ativos (o lado esquerdo). */
  active: { id: string; vhost: string };
  onClose(): void;
}

const SECTIONS = ['exchanges', 'queues', 'bindings', 'policies'] as const satisfies readonly (keyof TopologyDiff)[];

/** Diff de ambientes: escolhe outra conexão salva (e vhost) e mostra o que falta, sobra ou difere. */
export function DiffDialog({ active, onClose }: DiffDialogProps) {
  const { t } = useI18n();
  const { connections, target, choose, vhosts, state, compare } = useEnvironmentDiff(active.id);
  const [vhost, setVhost] = useState('');

  const sameAsActive = target === active.id && (vhost === '' ? connections?.find((c) => c.id === target)?.vhost : vhost) === active.vhost;
  const options = (connections ?? []).map((c) => ({ value: c.id, label: `${c.name} · ${t(`environment.${c.environment}`)}` }));

  return (
    <Modal
      size="lg"
      title={t('diff.title')}
      subtitle={t('diff.subtitle')}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (target && !sameAsActive) void compare(target, vhost.trim());
      }}
      footer={
        <>
          <Button onClick={onClose}>{t('common.close')}</Button>
          <Button type="submit" variant="primary" disabled={!target || sameAsActive || state.status === 'loading'}>
            {state.status === 'loading' ? t('diff.running') : t('diff.run')}
          </Button>
        </>
      }
    >
      {connections && connections.length === 0 && <p className={styles.muted}>{t('diff.noOthers')}</p>}
      {connections && connections.length > 0 && (
        <div className={styles.form}>
          <Field label={t('diff.with')}>
            <Select
              aria-label={t('diff.with')}
              value={target}
              options={[{ value: '', label: t('diff.pick') }, ...options]}
              onChange={(e) => {
                choose(e.target.value);
                setVhost('');
              }}
            />
          </Field>
          <Field label={t('diff.vhost')} hint={t('diff.vhostHint')}>
            <Input aria-label={t('diff.vhost')} value={vhost} maxLength={255} list="diff-vhosts" onChange={(e) => setVhost(e.target.value)} />
            <datalist id="diff-vhosts">
              {vhosts.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field>
        </div>
      )}
      {sameAsActive && <p className={styles.muted}>{t('diff.sameConnection')}</p>}
      <p className={styles.note}>{t('diff.hiddenNote')}</p>
      {state.status === 'error' && <p className={styles.error}>{state.message}</p>}
      {state.status === 'done' && <DiffResult view={state.view} />}
    </Modal>
  );
}

function DiffResult({ view }: { view: TopologyDiffView }) {
  const { t } = useI18n();
  const { left, right, diff } = view;
  return (
    <div className={styles.result}>
      <p className={styles.summary}>{t('diff.summary', { left: left.name, leftVhost: left.vhost, right: right.name, rightVhost: right.vhost })}</p>
      {isEmptyDiff(diff) ? (
        <p className={styles.ok}>{t('diff.none')}</p>
      ) : (
        SECTIONS.map((key) => <Section key={key} title={t(`diff.section.${key}`)} section={diff[key]} leftName={left.name} rightName={right.name} />)
      )}
    </div>
  );
}

function Section({ title, section, leftName, rightName }: { title: string; section: DiffSection; leftName: string; rightName: string }) {
  const { t } = useI18n();
  const { counts } = section;
  const identical = counts.missing + counts.extra + counts.different === 0;
  return (
    <section className={styles.section}>
      <h4 className={styles.sectionTitle}>
        {title} {identical && <Badge color="green">{t('diff.sectionNone')}</Badge>}
      </h4>
      <NameList label={t('diff.missing', { name: leftName })} names={section.missing} total={counts.missing} />
      <NameList label={t('diff.extra', { name: rightName })} names={section.extra} total={counts.extra} />
      {section.different.length > 0 && (
        <div>
          <h5 className={styles.listTitle}>
            {t('diff.different')} ({counts.different})
          </h5>
          <table className={styles.table}>
            <thead>
              <tr>
                <th />
                <th>{t('diff.field')}</th>
                <th>{leftName}</th>
                <th>{rightName}</th>
              </tr>
            </thead>
            <tbody>
              {section.different.flatMap((item) =>
                item.fields.map((field, index) => (
                  <tr key={`${item.name}:${field.field}`}>
                    <td className={styles.mono}>{index === 0 ? item.name : ''}</td>
                    <td className={styles.mono}>{field.field}</td>
                    <td className={styles.mono}>{show(field.left)}</td>
                    <td className={styles.mono}>{show(field.right)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
          {counts.different > section.different.length && <p className={styles.muted}>{t('diff.truncated', { shown: section.different.length, total: counts.different })}</p>}
        </div>
      )}
    </section>
  );
}

function NameList({ label, names, total }: { label: string; names: readonly string[]; total: number }) {
  const { t } = useI18n();
  if (total === 0) return null;
  return (
    <div>
      <h5 className={styles.listTitle}>
        {label} ({total})
      </h5>
      <ul className={styles.names}>
        {names.map((name) => (
          <li key={name} className={styles.mono}>
            {name}
          </li>
        ))}
      </ul>
      {total > names.length && <p className={styles.muted}>{t('diff.truncated', { shown: names.length, total })}</p>}
    </div>
  );
}

const show = (value: unknown): string => (value === undefined ? '—' : typeof value === 'string' ? value : JSON.stringify(value));
