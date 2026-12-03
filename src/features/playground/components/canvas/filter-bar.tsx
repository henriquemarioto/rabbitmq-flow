'use client';

import { useI18n } from '@/i18n/react';
import type { Topology } from '@/shared/contracts';
import { isFiltering, type ViewFilter } from '../../model/view-filter';
import styles from './filter-bar.module.css';

interface FilterBarProps {
  filter: ViewFilter;
  onChange(filter: ViewFilter): void;
  topology: Topology;
}

/** Busca por nome e "só criados aqui", com aviso quando o canvas foi truncado. */
export function FilterBar({ filter, onChange, topology }: FilterBarProps) {
  const { t } = useI18n();
  const hidden = topology.hidden.queues + topology.hidden.exchanges;

  return (
    <div className={styles.wrap}>
      <div className={styles.bar} role="search">
        <span className={styles.icon} aria-hidden>
          ⌕
        </span>
        <input
          className={styles.input}
          type="search"
          value={filter.search}
          placeholder={t('filter.placeholder')}
          aria-label={t('filter.label')}
          title={t('filter.hint')}
          onChange={(e) => onChange({ ...filter, search: e.target.value })}
        />
        <label className={styles.toggle}>
          <input type="checkbox" checked={filter.managedOnly} onChange={(e) => onChange({ ...filter, managedOnly: e.target.checked })} />
          {t('filter.managedOnly')}
        </label>
        <label className={styles.toggle} title={t('filter.showClientsHint')}>
          <input type="checkbox" checked={filter.showClients} onChange={(e) => onChange({ ...filter, showClients: e.target.checked })} />
          {t('filter.showClients')}
        </label>
        {isFiltering(filter) && (
          <button type="button" className={styles.clear} onClick={() => onChange({ ...filter, search: '', managedOnly: false })}>
            {t('filter.clear')}
          </button>
        )}
      </div>
      {hidden > 0 && (
        <div className={styles.warning} role="status">
          {t('filter.truncated', {
            hidden,
            queues: topology.hidden.queues,
            exchanges: topology.hidden.exchanges,
            limit: topology.settings.maxResources,
          })}
        </div>
      )}
    </div>
  );
}
