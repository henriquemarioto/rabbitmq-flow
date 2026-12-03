import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import { cn } from '../cn';
import styles from './button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'success' | 'danger' | 'dark';
export type ButtonSize = 'xs' | 'sm' | 'md';

interface StyleProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}

const classes = ({ variant = 'secondary', size = 'md', block }: StyleProps, extra?: string) =>
  cn(styles.button, styles[variant], styles[size], block && styles.block, extra);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & StyleProps;

export function Button({ variant, size, block, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={classes({ variant, size, block }, className)} {...rest} />;
}

export type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & StyleProps;

export function ButtonLink({ variant, size, block, className, ...rest }: ButtonLinkProps) {
  return <a className={classes({ variant, size, block }, className)} {...rest} />;
}
