import { describe, expect, it } from 'vitest';
import type { Binding } from './binding';
import type { Exchange } from './exchange';
import type { Queue } from './queue';
import { selectView, type ViewOptions } from './topology-view';

const exchange = (name: string, extra: Partial<Exchange> = {}) => ({ name, alternateExchange: null, ...extra }) as Exchange;
const queue = (name: string, messages = 0, extra: Partial<Queue> = {}) => ({ name, messages, deadLetterExchange: null, ...extra }) as Queue;
const bind = (source: string, destination: string, destinationType: 'queue' | 'exchange' = 'queue') =>
  ({ source, destination, destinationType, routingKey: '', arguments: {}, propertiesKey: '~' }) as Binding;

const options = (extra: Partial<ViewOptions> = {}): ViewOptions => ({
  visible: [],
  search: [],
  managedOnly: false,
  managed: { exchanges: new Set(), queues: new Set() },
  limit: 1000,
  ...extra,
});

const names = (view: { exchanges: { name: string }[]; queues: { name: string }[] }) => ({
  exchanges: view.exchanges.map((e) => e.name).sort(),
  queues: view.queues.map((q) => q.name).sort(),
});

const resources = {
  exchanges: [exchange('orders'), exchange('orders.dlx'), exchange('billing', { alternateExchange: 'unrouted' }), exchange('unrouted')],
  queues: [queue('orders', 5, { deadLetterExchange: 'orders.dlx' }), queue('orders.dlq'), queue('invoices', 50), queue('audit')],
  bindings: [bind('orders', 'orders'), bind('orders.dlx', 'orders.dlq'), bind('billing', 'invoices'), bind('billing', 'audit'), bind('orders', 'audit')],
};

describe('selectView', () => {
  it('sem recorte devolve tudo', () => {
    const view = selectView(resources, options());
    expect(view.queues).toHaveLength(4);
    expect(view.bindings).toHaveLength(5);
    expect(view.hidden).toEqual({ exchanges: 0, queues: 0 });
  });

  it('padrões visíveis escondem o resto, inclusive bindings para fora', () => {
    const view = selectView(resources, options({ visible: ['orders*'] }));
    expect(names(view)).toEqual({ exchanges: ['orders', 'orders.dlx'], queues: ['orders', 'orders.dlq'] });
    expect(view.bindings.map((b) => `${b.source}>${b.destination}`).sort()).toEqual(['orders.dlx>orders.dlq', 'orders>orders']);
  });

  it('busca inclui os vizinhos diretos (bindings, DLX e alternate exchange)', () => {
    expect(names(selectView(resources, options({ search: ['invoices'] })))).toEqual({ exchanges: ['billing'], queues: ['invoices'] });
    expect(names(selectView(resources, options({ search: ['BILLING'] })))).toEqual({ exchanges: ['billing', 'unrouted'], queues: ['audit', 'invoices'] });
    // fila "orders" puxa a exchange que a alimenta e a DLX
    expect(names(selectView(resources, options({ search: ['orders.dlq', 'audit'] })))).toEqual({
      exchanges: ['billing', 'orders', 'orders.dlx'],
      queues: ['audit', 'orders.dlq'],
    });
  });

  it('busca com glob casa o nome inteiro', () => {
    expect(names(selectView(resources, options({ search: ['*.dlq'] }))).queues).toEqual(['orders.dlq']);
  });

  it('vizinhos não furam os padrões visíveis', () => {
    expect(names(selectView(resources, options({ visible: ['invoices', 'audit'], search: ['invoices'] })))).toEqual({ exchanges: [], queues: ['invoices'] });
  });

  it('"só criados aqui" mostra apenas os gerenciados', () => {
    const managed = { exchanges: new Set(['orders']), queues: new Set(['orders']) };
    expect(names(selectView(resources, options({ managedOnly: true, managed })))).toEqual({ exchanges: ['orders'], queues: ['orders'] });
  });

  it('trunca priorizando gerenciados e filas cheias com suas exchanges', () => {
    const managed = { exchanges: new Set<string>(), queues: new Set(['audit']) };
    const view = selectView(resources, options({ managed, limit: 3 }));
    expect(names(view)).toEqual({ exchanges: ['billing'], queues: ['audit', 'invoices'] });
    expect(view.hidden).toEqual({ exchanges: 3, queues: 2 });
    expect(view.bindings.map((b) => `${b.source}>${b.destination}`).sort()).toEqual(['billing>audit', 'billing>invoices']);
  });
});
