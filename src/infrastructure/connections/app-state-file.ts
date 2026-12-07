import fs from 'node:fs';
import { z } from 'zod';
import { CONNECTION_ID_PATTERN } from '@/domain/connections';
import { writeFileAtomic } from '../persistence/atomic-write';

export interface ActiveTarget {
  id: string;
  vhost: string;
}

/** Estado global do app (sem segredos): conexão ativa e uso recente de cada conexão. */
export interface AppState {
  version: 1;
  active: ActiveTarget | null;
  /** Id da conexão → último uso (ISO 8601). */
  lastUsed: Record<string, string>;
  /** Id da conexão → último vhost aberto. */
  lastVhost: Record<string, string>;
}

const emptyState = (): AppState => ({ version: 1, active: null, lastUsed: {}, lastVhost: {} });

const connectionId = z.string().regex(CONNECTION_ID_PATTERN);
// Tolerante: um arquivo inválido ou de outra versão vira o estado vazio, campo a campo.
const schema = z.object({
  version: z.literal(1).catch(1),
  active: z.object({ id: connectionId, vhost: z.string() }).nullable().catch(null),
  lastUsed: z.record(connectionId, z.string()).catch({}),
  lastVhost: z.record(connectionId, z.string()).catch({}),
});

/** `DATA_DIR/app-state.json`, gravado de forma síncrona e atômica. */
export class AppStateFile {
  private state: AppState | null = null;
  private present: boolean | null = null;

  constructor(private readonly file: string) {}

  /** O arquivo já existia (ou já foi gravado): distingue o primeiro boot de "nenhuma conexão ativa". */
  exists(): boolean {
    this.load();
    return this.present === true;
  }

  get(): AppState {
    return structuredClone(this.load());
  }

  setActive(target: ActiveTarget | null): void {
    const state = this.load();
    state.active = target && { ...target };
    if (target) state.lastVhost[target.id] = target.vhost;
    this.write(state);
  }

  touch(id: string, isoDate: string): void {
    const state = this.load();
    state.lastUsed[id] = isoDate;
    this.write(state);
  }

  /** Esquece uma conexão apagada. */
  forget(id: string): void {
    const state = this.load();
    delete state.lastUsed[id];
    delete state.lastVhost[id];
    if (state.active?.id === id) state.active = null;
    this.write(state);
  }

  private load(): AppState {
    if (this.state) return this.state;
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.present = true;
    } catch (error) {
      this.present = (error as NodeJS.ErrnoException).code !== 'ENOENT';
      this.state = emptyState();
      return this.state;
    }
    const parsed = schema.safeParse(raw);
    this.state = parsed.success ? parsed.data : emptyState();
    return this.state;
  }

  private write(state: AppState): void {
    this.present = true;
    try {
      writeFileAtomic(this.file, `${JSON.stringify(state, null, 2)}\n`);
    } catch (error) {
      // Perder o "último uso" não impede o app de funcionar: só registra.
      console.error('Failed to save app state', (error as Error).message);
    }
  }
}
