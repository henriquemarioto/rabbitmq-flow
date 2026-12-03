'use client';

import type { NodeKind } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import type { ScenarioSummary } from '@/shared/contracts';
import { Legend } from './legend';
import { Palette } from './palette';
import { ScenarioList } from './scenario-list';
import styles from './sidebar.module.css';

interface SidebarProps {
  scenarios: readonly ScenarioSummary[];
  busy: boolean;
  /** Motivo do modo somente leitura, ou `null`. */
  readOnly: string | null;
  onCreate(kind: NodeKind): void;
  onLoadScenario(scenario: ScenarioSummary): void;
}

export function Sidebar({ scenarios, busy, readOnly, onCreate, onLoadScenario }: SidebarProps) {
  const { t } = useI18n();
  return (
    <aside className={styles.sidebar}>
      <h3 className={styles.title}>{t('sidebar.components')}</h3>
      <p className={styles.hint}>{readOnly ?? t('sidebar.dragHint')}</p>
      <Palette disabled={!!readOnly} onCreate={onCreate} />

      <h3 className={styles.title}>{t('sidebar.scenarios')}</h3>
      <ScenarioList scenarios={scenarios} disabled={busy || !!readOnly} onLoad={onLoadScenario} />

      <h3 className={styles.title}>{t('sidebar.legend')}</h3>
      <Legend />
    </aside>
  );
}
