'use client';

import type { CSSProperties } from 'react';
import type { MessageKey } from '@/i18n';
import { useI18n } from '@/i18n/react';
import { cn } from '@/ui';
import { COLORS, NODE_COLORS } from '../../model/theme';
import styles from './sidebar.module.css';

const ENTRIES: ReadonlyArray<{ label: MessageKey; color: string; dashed?: boolean }> = [
  { label: 'legend.publish', color: COLORS.orange },
  { label: 'legend.binding', color: NODE_COLORS.exchange },
  { label: 'legend.consume', color: COLORS.green },
  { label: 'legend.deadLetter', color: COLORS.red, dashed: true },
  { label: 'legend.alternate', color: NODE_COLORS.exchange, dashed: true },
  { label: 'legend.stoppedConsumer', color: COLORS.gray },
  { label: 'legend.client', color: COLORS.pink },
];

export function Legend() {
  const { t } = useI18n();
  return (
    <div className={styles.legend}>
      {ENTRIES.map((entry) => (
        <div key={entry.label} className={styles.legendItem}>
          <i className={cn(styles.swatch, entry.dashed && styles.dashed)} style={{ '--swatch': entry.color } as CSSProperties} />
          {t(entry.label)}
        </div>
      ))}
    </div>
  );
}
