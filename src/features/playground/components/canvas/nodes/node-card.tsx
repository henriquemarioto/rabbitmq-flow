import { Handle, Position } from '@xyflow/react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/ui';
import styles from './node.module.css';

export interface NodeCardProps {
  kind: string;
  icon: ReactNode;
  color: string;
  title: string;
  selected: boolean;
  active?: boolean;
  wide?: boolean;
  badge?: ReactNode;
  children: ReactNode;
}

/** Moldura comum a todos os nós do canvas. */
export function NodeCard({ kind, icon, color, title, selected, active, wide, badge, children }: NodeCardProps) {
  return (
    <div className={cn(styles.card, wide && styles.wide, selected && styles.selected, active && styles.active)}>
      <div className={styles.head} style={{ background: color }}>
        {icon}
        <span className={styles.kind}>{kind}</span>
        {badge}
      </div>
      <div className={styles.title} title={title}>
        {title}
      </div>
      {children}
    </div>
  );
}

export interface PortProps {
  type: 'source' | 'target';
  side: 'left' | 'right' | 'bottom';
  id: string;
  color: string;
  title?: string;
  small?: boolean;
  connectable?: boolean;
}

const POSITION = { left: Position.Left, right: Position.Right, bottom: Position.Bottom } as const;

/** Ponto de conexão estilizado. */
export function Port({ type, side, id, color, title, small, connectable = true }: PortProps) {
  const style: CSSProperties = { background: color };
  return (
    <Handle
      type={type}
      position={POSITION[side]}
      id={id}
      title={title}
      isConnectable={connectable}
      className={cn(styles.handle, small && styles.handleSmall)}
      style={style}
    />
  );
}

export { styles as nodeStyles };
