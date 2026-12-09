import { describe, expect, it } from 'vitest';
import { isAlreadyOpen } from './open-connection';

describe('isAlreadyOpen', () => {
  it('só pula a ativação se o servidor confirma a mesma conexão e vhost', () => {
    expect(isAlreadyOpen({ activeId: 'a', activeVhost: 'v1' }, { id: 'a', lastVhost: 'v1' })).toBe(true);
    expect(isAlreadyOpen({ activeId: 'a', activeVhost: 'v1' }, { id: 'a', lastVhost: null })).toBe(true);
    // Lista velha dizia "ativa", mas outra aba trocou de conexão ou de vhost.
    expect(isAlreadyOpen({ activeId: 'b', activeVhost: '/' }, { id: 'a', lastVhost: null })).toBe(false);
    expect(isAlreadyOpen({ activeId: null, activeVhost: null }, { id: 'a', lastVhost: 'v1' })).toBe(false);
    expect(isAlreadyOpen({ activeId: 'a', activeVhost: 'v2' }, { id: 'a', lastVhost: 'v1' })).toBe(false);
  });
});
