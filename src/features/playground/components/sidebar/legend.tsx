import type { CSSProperties } from 'react';
import { cn } from '@/ui';
import { COLORS, NODE_COLORS } from '../../model/theme';
import styles from './sidebar.module.css';

const ENTRIES = [
  { label: 'publish', color: COLORS.orange },
  { label: 'binding', color: NODE_COLORS.exchange },
  { label: 'consumo', color: COLORS.green },
  { label: 'dead letter', color: COLORS.red, dashed: true },
  { label: 'alternate exchange', color: NODE_COLORS.exchange, dashed: true },
  { label: 'consumer parado', color: COLORS.gray },
] as const;

export function Legend() {
  return (
    <div className={styles.legend}>
      {ENTRIES.map((entry) => (
        <div key={entry.label} className={styles.legendItem}>
          <i className={cn(styles.swatch, 'dashed' in entry && styles.dashed)} style={{ '--swatch': entry.color } as CSSProperties} />
          {entry.label}
        </div>
      ))}
    </div>
  );
}
