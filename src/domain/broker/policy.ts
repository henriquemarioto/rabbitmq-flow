/** Para quais recursos uma policy vale (`apply-to` na Management API). */
export type PolicyTarget = 'queues' | 'exchanges' | 'all' | 'classic_queues' | 'quorum_queues' | 'streams';

/** Policy do vhost como o broker a devolve. */
export interface Policy {
  name: string;
  /** Expressão regular sobre os nomes dos recursos. */
  pattern: string;
  applyTo: string;
  definition: Record<string, unknown>;
  priority: number;
}
