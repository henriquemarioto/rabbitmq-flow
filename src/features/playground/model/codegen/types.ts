import type { Binding, Exchange, Queue } from '@/domain/broker';

export const CODEGEN_LANGUAGES = ['node', 'python', 'java', 'go', 'dotnet'] as const;
export type CodegenLanguage = (typeof CODEGEN_LANGUAGES)[number];

/** O que declarar: a fila e os bindings que chegam nela, ou a exchange e os bindings que saem dela. */
export type CodegenTarget = { kind: 'queue'; queue: Queue; bindings: readonly Binding[] } | { kind: 'exchange'; exchange: Exchange; bindings: readonly Binding[] };

/** Comentários (já traduzidos) inseridos no código. */
export interface CodegenNotes {
  /** Fila com policy: os ajustes dela não viram argumentos. */
  policy?: string;
}

/** Forma neutra de linguagem do que será emitido. */
export interface QueueDecl {
  name: string;
  durable: boolean;
  autoDelete: boolean;
  exclusive: boolean;
  arguments: [string, unknown][];
}

export interface ExchangeDecl {
  name: string;
  type: Exchange['type'];
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  arguments: [string, unknown][];
}

export interface BindingDecl {
  source: string;
  destination: string;
  destinationType: 'queue' | 'exchange';
  routingKey: string;
  arguments: [string, unknown][];
}

export interface Declarations {
  queue?: QueueDecl;
  exchange?: ExchangeDecl;
  bindings: BindingDecl[];
  /** Comentário de policy (só para filas com policy). */
  policyNote?: string;
}

export type Renderer = (decl: Declarations) => string;
