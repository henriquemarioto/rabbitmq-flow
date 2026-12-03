import type { NodeTypes } from '@xyflow/react';
import { ConsumerNode } from './consumer-node';
import { ExchangeNode } from './exchange-node';
import { ProducerNode } from './producer-node';
import { QueueNode } from './queue-node';

export const nodeTypes = {
  producer: ProducerNode,
  exchange: ExchangeNode,
  queue: QueueNode,
  consumer: ConsumerNode,
} satisfies NodeTypes;
