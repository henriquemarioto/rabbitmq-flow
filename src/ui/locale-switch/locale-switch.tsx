'use client';

import { LOCALES } from '@/i18n';
import { useI18n } from '@/i18n/react';
import styles from './locale-switch.module.css';

/** Botões EN/PT (a escolha fica num cookie). */
export function LocaleSwitch() {
  const { t, locale, setLocale } = useI18n();
  return (
    <div className={styles.locales} role="group" aria-label={t('topbar.language')}>
      {LOCALES.map((option) => (
        <button
          key={option}
          type="button"
          className={option === locale ? styles.localeActive : styles.locale}
          aria-pressed={option === locale}
          onClick={() => setLocale(option)}
        >
          {option.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
