import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { VaultKeySource } from '@/application/ports';
import { VAULT_KEY_BYTES } from './vault-cipher';

export interface VaultKey {
  key: Buffer;
  /** `file` = chave gerada em `DATA_DIR/connections.key` (o app avisa: em servidores, use a variável). */
  source: VaultKeySource;
}

export const VAULT_KEY_FILE = 'connections.key';

/** Texto de chave → 32 bytes. Aceita 64 caracteres hex ou base64 (padrão ou URL-safe); senão `null`. */
export function decodeKeyText(text: string): Buffer | null {
  const value = text.trim();
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, 'hex');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) return null;
  const bytes = Buffer.from(value, 'base64');
  return bytes.length === VAULT_KEY_BYTES ? bytes : null;
}

/**
 * Chave do cofre: a de CONNECTIONS_ENCRYPTION_KEY ou, sem ela, uma gerada uma única vez
 * em `DATA_DIR/connections.key` (modo 0600, criada com `wx` para nunca sobrescrever uma existente).
 * O conteúdo da chave nunca aparece em logs nem em mensagens de erro.
 */
export function resolveVaultKey(envKey: Buffer | null, dataDir: string): VaultKey {
  if (envKey) {
    if (envKey.length !== VAULT_KEY_BYTES) throw new Error(`CONNECTIONS_ENCRYPTION_KEY must be ${VAULT_KEY_BYTES} bytes`);
    return { key: envKey, source: 'env' };
  }
  const file = path.join(dataDir, VAULT_KEY_FILE);
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (createKeyFile(file)) console.warn(`Generated a connections encryption key at ${file}`);
  return { key: readKeyFile(file), source: 'file' };
}

/**
 * Cria o arquivo da chave sem nunca deixá-lo vazio ou pela metade: grava num temporário exclusivo
 * (0600), faz `fsync` e publica com `link` (atômico e falha com EEXIST se a chave já existir,
 * inclusive criada por outro processo ao mesmo tempo). Devolve `false` quando já existia.
 */
function createKeyFile(file: string): boolean {
  if (fs.existsSync(file)) return false;
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, `${randomBytes(VAULT_KEY_BYTES).toString('base64')}\n`);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    try {
      fs.linkSync(tmp, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    }
    fsyncDir(path.dirname(file));
    return true;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Garante que a nova entrada do diretório sobreviva a uma queda de energia (sem efeito no Windows). */
function fsyncDir(dir: string): void {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(dir, 'r');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function readKeyFile(file: string): Buffer {
  warnIfTooOpen(file);
  const key = decodeKeyText(fs.readFileSync(file, 'utf8'));
  if (!key) throw new Error(`${file} must contain a ${VAULT_KEY_BYTES}-byte key (hex or base64)`);
  return key;
}

/** Em POSIX, a chave deveria ser legível só pelo dono. */
function warnIfTooOpen(file: string): void {
  if (process.platform === 'win32') return;
  const mode = fs.statSync(file).mode & 0o777;
  if (mode & 0o077) console.warn(`${file} has permissions ${mode.toString(8)}; restrict them with: chmod 600 ${file}`);
}
