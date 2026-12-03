'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { format, HTML_LANG, LOCALE_COOKIE, translate, type Locale, type Message, type MessageKey, type MessageParams } from './core';

export interface I18n {
  locale: Locale;
  setLocale(locale: Locale): void;
  /** Traduz uma chave. */
  t(key: MessageKey, params?: MessageParams): string;
  /** Traduz uma `Message` vinda do servidor. */
  f(message: Message): string;
}

const ONE_YEAR = 60 * 60 * 24 * 365;
const I18nContext = createContext<I18n | null>(null);

/** Idioma da interface. O inicial vem do cookie (lido pelo servidor, sem "piscar" ao carregar). */
export function LocaleProvider({ initialLocale, children }: { initialLocale: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
    document.documentElement.lang = HTML_LANG[next];
    setLocaleState(next);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
      f: (message) => format(locale, message),
    }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error('useI18n must be used inside <LocaleProvider>');
  return i18n;
}
