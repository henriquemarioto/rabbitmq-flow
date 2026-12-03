import { describe, expect, it } from 'vitest';
import { collectAlerts } from './alerts';
import type { PlaygroundNode } from './graph-types';

const queueNode = (name: string, alerts: string[]) =>
  ({ id: `queue:${name}`, type: 'queue', position: { x: 0, y: 0 }, data: { queue: { name }, role: 'main', managed: true, alerts } }) as unknown as PlaygroundNode;

describe('collectAlerts', () => {
  it('lista os alertas das filas, os graves primeiro', () => {
    const nodes = [
      queueNode('b', ['noConsumers']),
      queueNode('a', ['backlogGrowing']),
      queueNode('z.dlq', ['deadLetters']),
      { id: 'exchange:x', type: 'exchange', position: { x: 0, y: 0 }, data: {} } as unknown as PlaygroundNode,
    ];
    expect(collectAlerts(nodes).map((a) => [a.queue, a.kind, a.severity, a.nodeId])).toEqual([
      ['z.dlq', 'deadLetters', 'danger', 'queue:z.dlq'],
      ['a', 'backlogGrowing', 'warning', 'queue:a'],
      ['b', 'noConsumers', 'warning', 'queue:b'],
    ]);
  });
});
