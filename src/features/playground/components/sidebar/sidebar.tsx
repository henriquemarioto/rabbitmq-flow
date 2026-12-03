'use client';

import type { NodeKind } from '@/domain/layout';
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
  return (
    <aside className={styles.sidebar}>
      <h3 className={styles.title}>Componentes</h3>
      {readOnly ? <p className={styles.hint}>{readOnly}</p> : <p className={styles.hint}>Arraste para o canvas (ou clique)</p>}
      <Palette disabled={!!readOnly} onCreate={onCreate} />

      <h3 className={styles.title}>Cenários prontos</h3>
      <ScenarioList scenarios={scenarios} disabled={busy || !!readOnly} onLoad={onLoadScenario} />

      <h3 className={styles.title}>Legenda</h3>
      <Legend />
    </aside>
  );
}
