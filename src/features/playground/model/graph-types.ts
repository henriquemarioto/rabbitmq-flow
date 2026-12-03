import type { Edge, Node } from '@xyflow/react';
import type { Binding, Exchange, Queue } from '@/domain/broker';
import type { ConsumerView, ProducerView } from '@/shared/contracts';
import type { QueueRole } from './queue-roles';

export type ProducerNode = Node<{ producer: ProducerView }, 'producer'>;
/** `managed`: criado por este app (os demais são externos). */
export type ExchangeNode = Node<{ exchange: Exchange; managed: boolean }, 'exchange'>;
export type QueueNode = Node<{ queue: Queue; role: QueueRole; managed: boolean }, 'queue'>;
export type ConsumerNode = Node<{ consumer: ConsumerView }, 'consumer'>;
export type PlaygroundNode = ProducerNode | ExchangeNode | QueueNode | ConsumerNode;

/** O que uma aresta representa no broker / na simulação. */
export type EdgeLink =
  | { kind: 'publish'; producerId: string }
  | { kind: 'binding'; binding: Binding }
  | { kind: 'consume'; consumerId: string }
  | { kind: 'deadLetter'; queue: string }
  | { kind: 'alternate'; exchange: string };

export type EdgeKind = EdgeLink['kind'];

export type FlowEdgeData = {
  link: EdgeLink;
  color: string;
  dashed: boolean;
  /** Há tráfego passando: anima partículas. */
  active: boolean;
  label: string;
};

export type FlowEdge = Edge<FlowEdgeData, 'flow'>;
