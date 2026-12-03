import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { ResourceKind } from '@/domain/access';
import type { Layout } from '@/domain/layout';
import { createConsumer, createProducer, emptyStats, type Consumer, type Producer } from '@/domain/simulation';

/** Nome do recurso → instante (ms) em que foi criado pelo app. */
export type ManagedSnapshot = Record<ResourceKind, Record<string, number>>;

export interface StateSnapshot {
  producers: Producer[];
  consumers: Consumer[];
  layout: Layout;
  managed: ManagedSnapshot;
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
});

const emptySnapshot = (): StateSnapshot => ({ producers: [], consumers: [], layout: {}, managed: { exchange: {}, queue: {} } });

/** Arquivo JSON com o estado da simulação. Escritas são agrupadas (debounce). */
export class JsonStateFile {
  private readonly file: string;
  private timer: NodeJS.Timeout | null = null;
  private pending: (() => StateSnapshot) | null = null;

  constructor(
    private readonly dir: string,
    private readonly debounceMs = 300,
  ) {
    this.file = path.join(dir, 'state.json');
  }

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
    };
  }

  scheduleSave(snapshot: () => StateSnapshot): void {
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

  private write(snapshot: StateSnapshot): void {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      // Escreve em arquivo temporário e renomeia: um crash no meio não corrompe o estado.
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (error) {
      console.error('Falha ao salvar estado', (error as Error).message);
    }
  }
}
