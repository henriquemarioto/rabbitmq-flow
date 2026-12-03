import { describe, expect, it } from 'vitest';
import { consumerPatchSchema, createQueueSchema, producerPatchSchema, publishToQueueSchema } from './schemas';

describe('API schemas', () => {
  it('PATCH de producer não sobrescreve campos ausentes', () => {
    expect(producerPatchSchema.parse({ target: null })).toEqual({ target: null });
  });

  it('PATCH de producer converte vazio em null e string em número', () => {
    expect(producerPatchSchema.parse({ priority: '', rate: '2' })).toEqual({ priority: null, rate: 2 });
  });

  it('PATCH de consumer sem fila mantém a fila atual', () => {
    expect(consumerPatchSchema.parse({ name: 'w' })).toEqual({ name: 'w' });
    expect(consumerPatchSchema.parse({ queue: null })).toEqual({ queue: null });
  });

  it('criação de fila monta o QueueSpec com DLX', () => {
    const { spec, withDeadLetterQueue } = createQueueSchema.parse({
      name: 'orders',
      messageTtl: '5000',
      maxLength: '',
      deadLetterExchange: 'orders.dlx',
      autoDlq: true,
    });
    expect(spec).toMatchObject({ name: 'orders', type: 'classic', messageTtl: 5000, maxLength: null });
    expect(spec.deadLetter).toEqual({ exchange: 'orders.dlx', routingKey: null });
    expect(withDeadLetterQueue).toBe(false);
  });

  it('rejeita fila sem nome', () => {
    expect(() => createQueueSchema.parse({ name: '  ' })).toThrow(/validation.nameRequired/);
  });

  it('publicação limita a quantidade', () => {
    expect(publishToQueueSchema.parse({ payload: 'x' })).toMatchObject({ count: 1, priority: null, persistent: true });
    expect(() => publishToQueueSchema.parse({ count: 5000 })).toThrow();
  });
});
