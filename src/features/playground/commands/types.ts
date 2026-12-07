import type { Exchange, PeekedMessage, Queue } from '@/domain/broker';
import type { Position } from '@/domain/layout';
import type { ConsumerView, ProducerView, Topology } from '@/shared/contracts';
import type { RunCommand } from '../hooks/use-command-runner';
import type { FlowEdge, PlaygroundNode } from '../model/graph-types';

/** Dependências compartilhadas pelos hooks de comandos. */
export interface CommandDeps {
  topology: Topology | null;
  run: RunCommand;
  getPosition(nodeId: string): Position | undefined;
}

export interface EntityCommands {
  producer: {
    publish(id: string, count: number): void;
    toggle(id: string, on: boolean): void;
    edit(producer: ProducerView): Promise<void>;
  };
  consumer: {
    toggle(id: string, on: boolean): void;
    edit(consumer: ConsumerView): Promise<void>;
  };
  queue: {
    purge(name: string): Promise<void>;
    quickPublish(name: string): void;
    publish(queue: Queue): Promise<void>;
    createDeadLetterQueue(name: string): Promise<void>;
    removeDeadLetter(name: string): Promise<void>;
    moveMessages(queue: Queue): Promise<void>;
  };
  exchange: {
    publish(exchange: Exchange): Promise<void>;
  };
}

export interface MessageCommands {
  /** Abre o formulário de republicação; `true` se a cópia foi publicada. */
  republish(message: PeekedMessage): Promise<boolean>;
}

export interface RemovalCommands {
  removeNodes(nodes: readonly PlaygroundNode[]): Promise<void>;
  removeEdges(edges: readonly FlowEdge[]): Promise<void>;
}

export type PlaygroundCommands = EntityCommands & RemovalCommands & { message: MessageCommands };
