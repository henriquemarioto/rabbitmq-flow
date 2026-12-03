import type { HTMLAttributes } from 'react';
import { cn } from '../cn';
import styles from './badge.module.css';

export type BadgeColor = 'white' | 'ink' | 'orange' | 'yellow' | 'green' | 'red' | 'blue' | 'violet' | 'pink' | 'cyan' | 'gray';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  color?: BadgeColor;
  /** solid: com sombra (destaque) · outline: discreto (tags). */
  tone?: 'solid' | 'outline';
  mono?: boolean;
}

export function Badge({ color = 'white', tone = 'solid', mono, className, ...rest }: BadgeProps) {
  return <span className={cn(styles.badge, styles[tone], styles[color], mono && styles.mono, className)} {...rest} />;
}
