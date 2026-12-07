import fs from 'node:fs';
import { z } from 'zod';
import { AMQP_SCHEMES, CONNECTION_ID_PATTERN, ENVIRONMENTS, type ConnectionProfile, type ConnectionSecret } from '@/domain/connections';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import { writeFileAtomic } from '../persistence/atomic-write';
import { decryptVault, encryptVault, VaultError, type VaultErrorReason } from './vault-cipher';
import type { VaultKey, VaultKeySource } from './vault-key';

/** Conexão salva, com os segredos (só existe no servidor). */
export type StoredConnection = ConnectionProfile & { secret: ConnectionSecret };

export type VaultState = 'ok' | 'empty' | 'locked';

export interface VaultStatus {
  state: VaultState;
  keySource: VaultKeySource;
  /** Por que o cofre está trancado (`unreadable` = arquivo ilegível ou JSON inválido). */
  reason?: VaultErrorReason | 'unreadable';
}

/**
 * Port do cofre. Fica aqui por enquanto; passa para `application/ports/connections.ts`
 * quando o serviço de conexões for criado.
 */
export interface ConnectionVault {
  status(): VaultStatus;
  list(): StoredConnection[];
  find(id: string): StoredConnection | undefined;
  save(connection: StoredConnection): void;
  delete(id: string): void;
}

// Esquema tolerante: campos novos ganham padrão, mas tipos errados trancam o cofre (nunca descartamos dados).
const storedSchema = z.object({
  id: z.string().regex(CONNECTION_ID_PATTERN),
  name: z.string(),
  environment: z.enum(ENVIRONMENTS).default('dev'),
  source: z.literal('vault').default('vault'),
  createdAt: z.string().default(() => new Date(0).toISOString()),
  scheme: z.enum(AMQP_SCHEMES),
  host: z.string(),
  port: z.number().int(),
  vhost: z.string(),
  username: z.string(),
  managementUrl: z.string(),
  tls: z.object({ caPem: z.string().nullable().default(null), skipVerify: z.boolean().default(false) }).default({ caPem: null, skipVerify: false }),
  settings: z
    .object({
      readOnly: z.boolean().default(false),
      allowUnmanagedWrites: z.boolean().default(false),
      protectedPatterns: z.array(z.string()).default([]),
    })
    .default({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] }),
  secret: z.object({ password: z.string(), managementUser: z.string().optional(), managementPassword: z.string().optional() }),
});
const plaintextSchema = z.object({ connections: z.array(storedSchema) });

type Loaded = { state: 'ok'; connections: StoredConnection[] } | { state: 'locked'; reason: VaultStatus['reason'] };

/**
 * Conexões salvas em `DATA_DIR/connections.vault.json`, cifradas (ADR-0011).
 * Carrega sob demanda e grava de forma síncrona e atômica. Se o arquivo não puder ser decifrado
 * (chave trocada ou arquivo adulterado), o cofre fica trancado: escritas são recusadas e o arquivo
 * nunca é sobrescrito, para que a chave certa ainda consiga lê-lo.
 */
export class EncryptedConnectionVault implements ConnectionVault {
  private loaded: Loaded | null = null;

  constructor(
    private readonly file: string,
    private readonly key: VaultKey,
  ) {}

  status(): VaultStatus {
    const loaded = this.load();
    if (loaded.state === 'locked') return { state: 'locked', keySource: this.key.source, reason: loaded.reason };
    return { state: loaded.connections.length === 0 ? 'empty' : 'ok', keySource: this.key.source };
  }

  list(): StoredConnection[] {
    const loaded = this.load();
    return loaded.state === 'ok' ? loaded.connections.map(clone) : [];
  }

  find(id: string): StoredConnection | undefined {
    const found = this.list().find((c) => c.id === id);
    return found && clone(found);
  }

  save(connection: StoredConnection): void {
    const current = this.writable();
    const stored = storedSchema.parse(clone(connection)) as StoredConnection;
    const index = current.findIndex((c) => c.id === stored.id);
    this.write(index === -1 ? [...current, stored] : current.map((c, i) => (i === index ? stored : c)));
  }

  delete(id: string): void {
    const current = this.writable();
    if (!current.some((c) => c.id === id)) return;
    this.write(current.filter((c) => c.id !== id));
  }

  private writable(): StoredConnection[] {
    const loaded = this.load();
    if (loaded.state === 'locked') throw AppError.precondition(msg('vault.locked'));
    return loaded.connections;
  }

  private write(connections: StoredConnection[]): void {
    const envelope = encryptVault(Buffer.from(JSON.stringify({ connections })), this.key.key);
    writeFileAtomic(this.file, `${JSON.stringify(envelope, null, 2)}\n`);
    this.loaded = { state: 'ok', connections };
  }

  private load(): Loaded {
    this.loaded ??= this.read();
    return this.loaded;
  }

  private read(): Loaded {
    let text: string;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'ok', connections: [] };
      return this.locked('unreadable');
    }
    try {
      const plaintext = decryptVault(JSON.parse(text), this.key.key);
      const parsed = plaintextSchema.safeParse(JSON.parse(plaintext.toString('utf8')));
      if (!parsed.success) return this.locked('format');
      return { state: 'ok', connections: parsed.data.connections as StoredConnection[] };
    } catch (error) {
      return this.locked(error instanceof VaultError ? error.reason : 'unreadable');
    }
  }

  private locked(reason: NonNullable<VaultStatus['reason']>): Loaded {
    console.error(`Connection vault ${this.file} is locked (${reason}); it will not be overwritten`);
    return { state: 'locked', reason };
  }
}

const clone = (connection: StoredConnection): StoredConnection => structuredClone(connection);
