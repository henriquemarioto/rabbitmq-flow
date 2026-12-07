'use client';

import { useEffect, useId, useState } from 'react';
import type { NodeKind } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import type { ScenarioSummary } from '@/shared/contracts';
import { Button } from '@/ui';
import { Legend } from './legend';
import { Palette } from './palette';
import { ScenarioList } from './scenario-list';
import styles from './sidebar.module.css';

/** Seção Playground aberta ou fechada (lembrada entre visitas). */
const PLAYGROUND_OPEN_KEY = 'flow-playground-open';
const RESOURCE_KINDS = ['exchange', 'queue'] as const satisfies readonly NodeKind[];
const SIMULATION_KINDS = ['producer', 'consumer'] as const satisfies readonly NodeKind[];

interface SidebarProps {
  scenarios: readonly ScenarioSummary[];
  busy: boolean;
  /** Motivo do modo somente leitura, ou `null`. */
  readOnly: string | null;
  onCreate(kind: NodeKind): void;
  onLoadScenario(scenario: ScenarioSummary): void;
  /** Apaga só o que o dashboard criou. */
  onReset(): void;
}

export function Sidebar({ scenarios, busy, readOnly, onCreate, onLoadScenario, onReset }: SidebarProps) {
  const { t } = useI18n();
  const [open, setOpen] = usePlaygroundOpen();
  const contentId = useId();
  return (
    <aside className={styles.sidebar}>
      <h3 className={styles.title}>{t('sidebar.resources')}</h3>
      <p className={styles.hint}>{readOnly ?? t('sidebar.dragHint')}</p>
      <Palette kinds={RESOURCE_KINDS} disabled={!!readOnly} onCreate={onCreate} />

      <button type="button" className={styles.sectionToggle} aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(!open)}>
        <span aria-hidden>{open ? '▾' : '▸'}</span> {t('sidebar.playground')}
      </button>
      {open && (
        <div id={contentId}>
          <p className={styles.hint}>{t('sidebar.playgroundHint')}</p>
          <Palette kinds={SIMULATION_KINDS} disabled={!!readOnly} onCreate={onCreate} />
          <h3 className={styles.title}>{t('sidebar.scenarios')}</h3>
          <ScenarioList scenarios={scenarios} disabled={busy || !!readOnly} onLoad={onLoadScenario} />
          <Button size="sm" variant="dark" block onClick={onReset} disabled={busy || !!readOnly} title={readOnly ?? t('topbar.resetTitle')}>
            {t('topbar.reset')}
          </Button>
        </div>
      )}

      <h3 className={styles.title}>{t('sidebar.legend')}</h3>
      <Legend />
    </aside>
  );
}

/** Fechada por padrão; o `localStorage` só é lido depois de montar (o HTML do servidor não o conhece). */
function usePlaygroundOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê a preferência salva só depois da hidratação
    if (window.localStorage.getItem(PLAYGROUND_OPEN_KEY) === '1') setOpen(true);
  }, []);
  const update = (next: boolean) => {
    setOpen(next);
    window.localStorage.setItem(PLAYGROUND_OPEN_KEY, next ? '1' : '0');
  };
  return [open, update];
}
