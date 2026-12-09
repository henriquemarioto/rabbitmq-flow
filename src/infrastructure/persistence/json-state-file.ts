import fs from 'node:fs';
import { z } from 'zod';
import type { ResourceKind } from '@/domain/access';
import type { Layout } from '@/domain/layout';
import { createConsumer, createProducer, emptyStats, type Consumer, type Producer } from '@/domain/simulation';
import { writeFileAtomic } from './atomic-write';

/** Nome do recurso → instante (ms) em que foi criado pelo app. */
export type ManagedSnapshot = Record<ResourceKind, Record<string, number>>;

export interface StateSnapshot {
  producers: Producer[];
  consumers: Consumer[];
  layout: Layout;
  managed: ManagedSnapshot;
  /** Vhost a que o arquivo pertence (o nome do arquivo é só um hash; isto ajuda a inspecionar). */
  vhost?: string;
}

const nullableNumber = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().nullable());

// Esquema tolerante: aceita arquivos de versões anteriores e completa campos ausentes.
const producerSchema = z.looseObject({
  id: z.string(),
  priority: nullableNumber.optional(),
  expiration: nullableNumber.optional(),
  published: z.number().default(0),
  autoStart: z.boolean().default(false),
});
const consumerSchema = z.looseObject({ id: z.string(), running: z.boolean().default(false) });
const snapshotSchema = z.object({
  producers: z.array(producerSchema).catch([]),
  consumers: z.array(consumerSchema).catch([]),
  layout: z.record(z.string(), z.object({ x: z.number(), y: z.number() })).catch({}),
  managed: z
    .object({
      exchange: z.record(z.string(), z.number()).catch({}),
      queue: z.record(z.string(), z.number()).catch({}),
    })
    .catch({ exchange: {}, queue: {} }),
  vhost: z.string().optional().catch(undefined),
});

const emptySnapshot = (): StateSnapshot => ({ producers: [], consumers: [], layout: {}, managed: { exchange: {}, queue: {} } });

/** Arquivo JSON com o estado da simulação de uma conexão e vhost. Escritas são agrupadas (debounce). */
export class JsonStateFile {
  private timer: NodeJS.Timeout | null = null;
  private pending: (() => StateSnapshot) | null = null;
  private closed = false;

  constructor(
    private readonly file: string,
    private readonly debounceMs = 300,
  ) {}

  load(): StateSnapshot {
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return emptySnapshot(); // primeiro boot
    }
    const parsed = snapshotSchema.safeParse(raw);
    if (!parsed.success) return emptySnapshot();
    return {
      producers: parsed.data.producers.map((p) => ({
        ...createProducer(p.id, p as Partial<Producer>),
        published: p.published,
        autoStart: p.autoStart,
      })),
      consumers: parsed.data.consumers.map((c) => ({
        ...createConsumer(c.id, c as Partial<Consumer>),
        running: c.running,
        stats: { ...emptyStats(), ...(c.stats as object | undefined) },
      })),
      layout: parsed.data.layout,
      managed: parsed.data.managed,
      ...(parsed.data.vhost === undefined ? {} : { vhost: parsed.data.vhost }),
    };
  }

  scheduleSave(snapshot: () => StateSnapshot): void {
    // Depois de fechado (sessão descartada) o arquivo pode pertencer a uma nova sessão:
    // tarefas atrasadas da sessão antiga não podem sobrescrevê-lo.
    if (this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    this.pending = snapshot;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
  }

  /** Grava imediatamente o que estiver pendente (síncrono: seguro em `process.on('exit')`). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const pending = this.pending;
    this.pending = null;
    if (pending) this.write(pending());
  }

  /** Grava o pendente e recusa novas gravações (descarte da sessão). */
  close(): void {
    this.flush();
    this.closed = true;
  }

  private write(snapshot: StateSnapshot): void {
    try {
      // Temporário + rename: um crash no meio não corrompe o estado.
      writeFileAtomic(this.file, JSON.stringify(snapshot, null, 2));
    } catch (error) {
      console.error('Failed to save state', (error as Error).message);
    }
  }
}
