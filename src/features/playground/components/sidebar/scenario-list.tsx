'use client';

import type { ScenarioSummary } from '@/shared/contracts';
import styles from './sidebar.module.css';

interface ScenarioListProps {
  scenarios: readonly ScenarioSummary[];
  disabled: boolean;
  onLoad(scenario: ScenarioSummary): void;
}

export function ScenarioList({ scenarios, disabled, onLoad }: ScenarioListProps) {
  return (
    <>
      {scenarios.map((scenario) => (
        <button key={scenario.key} type="button" className={styles.scenario} disabled={disabled} onClick={() => onLoad(scenario)}>
          <span className={styles.scenarioTitle}>{scenario.title}</span>
          <span className={styles.scenarioDesc}>{scenario.description}</span>
        </button>
      ))}
    </>
  );
}
