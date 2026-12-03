import { describe, expect, it } from 'vitest';
import { matchesAnyGlob, parsePatternList, searchMatcher } from './patterns';

describe('patterns', () => {
  it('glob casa o nome inteiro', () => {
    expect(matchesAnyGlob(['prod.*'], 'prod.orders')).toBe(true);
    expect(matchesAnyGlob(['prod.*'], 'xprod.orders')).toBe(false);
    expect(matchesAnyGlob(['q?'], 'q1')).toBe(true);
    expect(matchesAnyGlob(['a.b'], 'axb')).toBe(false);
  });

  it('busca: trecho sem diferenciar maiúsculas, ou glob', () => {
    const match = searchMatcher(['Order', '*.dlq']);
    expect(match('new-orders')).toBe(true);
    expect(match('payments.dlq')).toBe(true);
    expect(match('payments.dlq.old')).toBe(false);
  });

  it('lista separada por vírgula ou quebra de linha', () => {
    expect(parsePatternList(' a, b\n\n c ,')).toEqual(['a', 'b', 'c']);
    expect(parsePatternList(undefined)).toEqual([]);
  });
});
