'use client';

import { useEffect, type FormEvent, type ReactNode } from 'react';
import styles from './modal.module.css';

export interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  onClose(): void;
  /** Quando informado, o conteúdo vira um <form>. */
  onSubmit?(event: FormEvent<HTMLFormElement>): void;
}

export function Modal({ title, subtitle, children, footer, onClose, onSubmit }: ModalProps) {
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
        <form role="dialog" aria-modal className={styles.modal} onMouseDown={(e) => e.stopPropagation()} onSubmit={onSubmit}>
          {content}
        </form>
      ) : (
        <div role="dialog" aria-modal className={styles.modal} onMouseDown={(e) => e.stopPropagation()}>
          {content}
        </div>
      )}
    </div>
  );
}
