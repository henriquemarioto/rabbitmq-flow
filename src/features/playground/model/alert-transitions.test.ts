import { describe, expect, it } from 'vitest';
import type { QueueAlert } from './alerts';
import { alertKey, alertTransitions, MAX_NOTIFICATIONS_PER_ROUND, NOTIFY_COOLDOWN_MS } from './alert-transitions';

const alert = (queue: string, kind: QueueAlert['kind'], severity: QueueAlert['severity'] = 'warning'): QueueAlert => ({ queue, nodeId: `queue:${queue}`, kind, severity });
const none = new Map<string, number>();

describe('alertTransitions', () => {
  it('primeira leitura não notifica os alertas que já existiam', () => {
    expect(alertTransitions(null, [alert('a', 'noConsumers')], none, 0).notify).toEqual([]);
  });

  it('alerta novo notifica e é registrado', () => {
    const result = alertTransitions([], [alert('a', 'noConsumers')], none, 1000);
    expect(result.notify.map(alertKey)).toEqual(['a|noConsumers']);
    expect(result.lastNotified.get('a|noConsumers')).toBe(1000);
  });

  it('fila que piora (atenção → perigo) notifica o alerta novo', () => {
    const before = [alert('a', 'noConsumers')];
    const after = [alert('a', 'nearMaxLength', 'danger'), alert('a', 'noConsumers')];
    expect(alertTransitions(before, after, none, 0).notify.map(alertKey)).toEqual(['a|nearMaxLength']);
  });

  it('alerta que continua ou que some (melhora) não notifica', () => {
    const before = [alert('a', 'noConsumers'), alert('b', 'deadLetters', 'danger')];
    expect(alertTransitions(before, [alert('a', 'noConsumers')], none, 0).notify).toEqual([]);
  });

  it('respeita o intervalo mínimo para o mesmo alerta', () => {
    const recent = new Map([['a|noConsumers', 1000]]);
    expect(alertTransitions([], [alert('a', 'noConsumers')], recent, 1000 + NOTIFY_COOLDOWN_MS - 1).notify).toEqual([]);
    expect(alertTransitions([], [alert('a', 'noConsumers')], recent, 1000 + NOTIFY_COOLDOWN_MS).notify).toHaveLength(1);
  });

  it('limita a rodada (os mais graves primeiro) e conta o resto', () => {
    const next = [alert('w1', 'noConsumers'), alert('w2', 'noConsumers'), alert('d1', 'deadLetters', 'danger'), alert('w3', 'noConsumers'), alert('w4', 'noConsumers')];
    const result = alertTransitions([], next, none, 0);
    expect(result.notify).toHaveLength(MAX_NOTIFICATIONS_PER_ROUND);
    expect(result.notify[0]?.queue).toBe('d1');
    expect(result.more).toBe(next.length - MAX_NOTIFICATIONS_PER_ROUND);
    expect(result.lastNotified.size).toBe(next.length);
  });

  it('não altera o mapa recebido', () => {
    const map = new Map<string, number>();
    alertTransitions([], [alert('a', 'noConsumers')], map, 5);
    expect(map.size).toBe(0);
  });
});
