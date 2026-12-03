import { describe, expect, it } from 'vitest';
import { TtlCache } from './ttl-cache';

describe('TtlCache', () => {
  it('reaproveita a leitura dentro do prazo e recarrega depois', async () => {
    let now = 0;
    let calls = 0;
    const cache = new TtlCache(1000, () => now);
    const load = async () => ++calls;
    expect(await cache.get('k', load)).toBe(1);
    expect(await cache.get('k', load)).toBe(1);
    now = 1001;
    expect(await cache.get('k', load)).toBe(2);
  });

  it('compartilha a chamada em andamento', async () => {
    let calls = 0;
    const cache = new TtlCache(1000, () => 0);
    const load = () => new Promise<number>((resolve) => setTimeout(() => resolve(++calls), 5));
    expect(await Promise.all([cache.get('k', load), cache.get('k', load)])).toEqual([1, 1]);
  });

  it('não guarda falhas e é limpo por clear()', async () => {
    let calls = 0;
    const cache = new TtlCache(1000, () => 0);
    await expect(cache.get('k', async () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await Promise.resolve();
    expect(await cache.get('k', async () => ++calls)).toBe(1);
    cache.clear();
    expect(await cache.get('k', async () => ++calls)).toBe(2);
  });

  it('com ttl 0 nunca guarda', async () => {
    let calls = 0;
    const cache = new TtlCache(0);
    await cache.get('k', async () => ++calls);
    expect(await cache.get('k', async () => ++calls)).toBe(2);
  });
});
