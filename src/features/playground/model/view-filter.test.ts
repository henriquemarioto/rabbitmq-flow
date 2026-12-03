import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterQuery, isFiltering } from './view-filter';

describe('view filter', () => {
  it('monta a query só com o que está ativo', () => {
    expect(filterQuery(EMPTY_FILTER)).toBe('');
    expect(filterQuery({ search: '  orders.*, billing ', managedOnly: true })).toBe('?filter=orders.*%2C+billing&scope=managed');
  });

  it('detecta quando há recorte', () => {
    expect(isFiltering(EMPTY_FILTER)).toBe(false);
    expect(isFiltering({ search: ' ', managedOnly: false })).toBe(false);
    expect(isFiltering({ search: '', managedOnly: true })).toBe(true);
  });
});
