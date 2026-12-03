'use client';

import { useI18n } from '@/i18n/react';
import type { ScenarioSummary } from '@/shared/contracts';
import styles from './sidebar.module.css';

interface ScenarioListProps {
  scenarios: readonly ScenarioSummary[];
  disabled: boolean;
  onLoad(scenario: ScenarioSummary): void;
}

export function ScenarioList({ scenarios, disabled, onLoad }: ScenarioListProps) {
  const { f } = useI18n();
  return (
    <>
      {scenarios.map((scenario) => (
        <button key={scenario.key} type="button" className={styles.scenario} disabled={disabled} onClick={() => onLoad(scenario)}>
          <span className={styles.scenarioTitle}>{f(scenario.title)}</span>
          <span className={styles.scenarioDesc}>{f(scenario.description)}</span>
        </button>
      ))}
    </>
  );
}
