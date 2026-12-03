import { en } from './en';
import { pt } from './pt';

/**
 * Internacionalização sem dependências. Textos ficam em dicionários planos (`en` é a fonte dos tipos)
 * e trafegam entre as camadas como `Message` (chave + parâmetros), traduzida só na borda:
 * a API traduz erros conforme o idioma da requisição e a interface traduz o resto.
 */
export const LOCALES = ['en', 'pt'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
/** Cookie com o idioma escolhido (lido pelo servidor para renderizar e traduzir erros). */
/** Valor do atributo `lang` do `<html>` para cada idioma. */
export const HTML_LANG: Record<Locale, string> = { en: 'en', pt: 'pt-BR' };

export const LOCALE_COOKIE = 'flow-locale';

export type MessageKey = keyof typeof en;
export interface Message {
  key: MessageKey;
  params?: MessageParams;
}

/** Parâmetros podem ser outras mensagens (traduzidas no mesmo idioma). */
export type MessageParams = { [name: string]: string | number | Message };

export type Dictionary = Record<MessageKey, string>;

const DICTIONARIES: Record<Locale, Dictionary> = { en, pt };

export const msg = (key: MessageKey, params?: MessageParams): Message => (params ? { key, params } : { key });
/** Texto que não deve ser traduzido (ex.: nome de um recurso). */
export const raw = (text: string): Message => ({ key: 'raw', params: { text } });

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const template = DICTIONARIES[locale][key] ?? en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in params)) return match;
    const value = params[name];
    return typeof value === 'object' ? translate(locale, value.key, value.params) : String(value);
  });
}

export const format = (locale: Locale, message: Message): string => translate(locale, message.key, message.params);

export const isMessageKey = (value: unknown): value is MessageKey => typeof value === 'string' && Object.hasOwn(en, value);

/** Idioma escolhido no cookie; inglês por padrão. */
export const resolveLocale = (cookie: string | undefined | null): Locale => (isLocale(cookie) ? cookie : DEFAULT_LOCALE);
