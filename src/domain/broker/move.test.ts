import { describe, expect, it } from 'vitest';
import { moveDestination } from './move';

const death = (queue: string) => ({ reason: 'rejected', queue, count: 1 });

describe('moveDestination', () => {
  it('original: volta à fila da morte mais recente', () => {
    expect(moveDestination({ type: 'original' }, [death('orders'), death('orders.wait')], 'orders.dlq')).toBe('orders');
  });

  it('original sem x-death: fica na origem', () => {
    expect(moveDestination({ type: 'original' }, [], 'orders.dlq')).toBeNull();
  });

  it('nunca move para a própria origem', () => {
    expect(moveDestination({ type: 'original' }, [death('orders.dlq')], 'orders.dlq')).toBeNull();
    expect(moveDestination({ type: 'queue', queue: 'orders.dlq' }, [], 'orders.dlq')).toBeNull();
  });

  it('fila escolhida ignora o x-death', () => {
    expect(moveDestination({ type: 'queue', queue: 'replay' }, [death('orders')], 'orders.dlq')).toBe('replay');
  });
});
