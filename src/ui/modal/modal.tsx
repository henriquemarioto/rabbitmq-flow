'use client';

import { useEffect, type FormEvent, type ReactNode } from 'react';
import { cn } from '../cn';
import styles from './modal.module.css';

export interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  onClose(): void;
  /** Quando informado, o conteúdo vira um <form>. */
  onSubmit?(event: FormEvent<HTMLFormElement>): void;
  /** `lg` para formulários longos (ex.: conexão). */
  size?: 'md' | 'lg';
}

export function Modal({ title, subtitle, children, footer, onClose, onSubmit, size = 'md' }: ModalProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const content = (
    <>
      <header className={styles.head}>
        <h3 className={styles.title}>{title}</h3>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </header>
      <div className={styles.body}>{children}</div>
      <footer className={styles.foot}>{footer}</footer>
    </>
  );

  return (
    <div className={styles.backdrop} onMouseDown={onClose}>
      {onSubmit ? (
        <form role="dialog" aria-modal className={cn(styles.modal, size === 'lg' && styles.large)} onMouseDown={(e) => e.stopPropagation()} onSubmit={onSubmit}>
          {content}
        </form>
      ) : (
        <div role="dialog" aria-modal className={cn(styles.modal, size === 'lg' && styles.large)} onMouseDown={(e) => e.stopPropagation()}>
          {content}
        </div>
      )}
    </div>
  );
}
