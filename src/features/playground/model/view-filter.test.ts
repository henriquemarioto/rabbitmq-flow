import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterQuery, isFiltering } from './view-filter';

describe('view filter', () => {
  it('monta a query só com o que está ativo', () => {
    expect(filterQuery(EMPTY_FILTER)).toBe('');
    expect(filterQuery({ search: '  orders.*, billing ', managedOnly: true, showClients: false })).toBe('?filter=orders.*%2C+billing&scope=managed&clients=0');
  });

  it('detecta quando há recorte', () => {
    expect(isFiltering(EMPTY_FILTER)).toBe(false);
    expect(isFiltering({ ...EMPTY_FILTER, search: ' ' })).toBe(false);
    expect(isFiltering({ ...EMPTY_FILTER, managedOnly: true })).toBe(true);
    expect(isFiltering({ ...EMPTY_FILTER, showClients: false })).toBe(false);
  });
});
