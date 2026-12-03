import { describe, expect, it } from 'vitest';
import { format, msg, raw, resolveLocale, translate } from './core';
import { en } from './en';
import { pt } from './pt';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n', () => {
  it('pt tem exatamente as mesmas chaves que en', () => {
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
  });

  it('as traduções usam os mesmos parâmetros', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(pt[key]), key).toEqual(placeholders(en[key]));
    }
  });

  it('interpola parâmetros e mensagens aninhadas', () => {
    expect(translate('en', 'toast.queueCreated', { name: 'orders' })).toBe('Queue "orders" created');
    expect(format('pt', msg('event.publishFailed', { reason: raw('boom') }))).toBe('Falha ao publicar: boom');
  });

  it('mantém placeholders sem valor e chaves com chaves duplas', () => {
    expect(translate('en', 'form.producer.payloadHint')).toContain('{{n}}');
  });

  it('usa inglês por padrão', () => {
    expect(resolveLocale(undefined)).toBe('en');
    expect(resolveLocale('xx')).toBe('en');
    expect(resolveLocale('pt')).toBe('pt');
  });
});
