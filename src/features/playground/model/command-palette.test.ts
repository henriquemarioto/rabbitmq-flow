import { describe, expect, it } from 'vitest';
import { buildPaletteItems, PALETTE_LIMIT, scoreMatch, searchPalette } from './command-palette';

const t = (key: string) => key;
const items = (queues: string[] = ['orders', 'orders.dlq', 'payments'], exchanges: string[] = ['orders.in'], isAdmin = true) =>
  buildPaletteItems({ queues, exchanges, isAdmin, t });

describe('command palette', () => {
  it('ações fixas sempre presentes e primeiro, mesmo com milhares de filas', () => {
    const many = items(Array.from({ length: 5000 }, (_, i) => `q${i}`));
    const shown = searchPalette(many, '');
    expect(shown).toHaveLength(PALETTE_LIMIT);
    expect(shown.slice(0, 6).map((i) => i.action.type)).toEqual(['fit', 'routing', 'health', 'diff', 'language', 'home']);
  });

  it('filas e exchanges levam ao nó do canvas', () => {
    const queue = items().find((i) => i.label === 'orders.dlq');
    expect(queue?.action).toEqual({ type: 'focus', nodeId: 'queue:orders.dlq' });
    expect(items().find((i) => i.group === 'exchange')?.action).toEqual({ type: 'focus', nodeId: 'exchange:orders.in' });
  });

  it('saúde e diff ficam desabilitados para leitores', () => {
    const viewer = items(undefined, undefined, false);
    expect(viewer.find((i) => i.action.type === 'health')?.disabledReason).toBe('topbar.adminOnly');
    expect(viewer.find((i) => i.action.type === 'routing')?.disabledReason).toBeUndefined();
  });

  it('ranking: exato/início > palavra > meio > subsequência; sem casamento fica de fora', () => {
    expect(searchPalette(items(), 'orders').map((i) => i.label).slice(0, 3)).toEqual(['orders', 'orders.in', 'orders.dlq']);
    expect(searchPalette(items(), 'dlq')[0]?.label).toBe('orders.dlq');
    expect(searchPalette(items(), 'pmts').map((i) => i.label)).toEqual(['payments']);
    expect(searchPalette(items(), 'zzz')).toEqual([]);
    expect(scoreMatch('orders.dlq', 'dlq')).toBeGreaterThan(scoreMatch('xdlq', 'dlq') ?? 0);
  });

  it('busca respeita o limite', () => {
    const many = items(Array.from({ length: 200 }, (_, i) => `queue-${i}`));
    expect(searchPalette(many, 'queue')).toHaveLength(PALETTE_LIMIT);
    expect(searchPalette(many, 'queue', 5)).toHaveLength(5);
  });
});
