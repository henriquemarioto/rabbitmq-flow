import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Envelope do cofre de conexões (ADR-0011): AES-256-GCM com IV aleatório a cada escrita.
 * O AAD amarra o texto cifrado ao formato e à versão; o `keyId` permite dizer "chave errada"
 * em vez de "arquivo adulterado".
 */
export const VAULT_FORMAT = 'rabbitmq-flow-vault';
export const VAULT_VERSION = 1;
export const VAULT_CIPHER = 'aes-256-gcm';
const AAD = Buffer.from(`${VAULT_FORMAT}:${VAULT_VERSION}`);
const IV_BYTES = 12;
const TAG_BYTES = 16;
export const VAULT_KEY_BYTES = 32;

export interface VaultEnvelope {
  format: typeof VAULT_FORMAT;
  version: typeof VAULT_VERSION;
  cipher: typeof VAULT_CIPHER;
  keyId: string;
  /** Campos binários em base64. */
  iv: string;
  tag: string;
  data: string;
}

export type VaultErrorReason = 'format' | 'keyMismatch' | 'tampered';

export class VaultError extends Error {
  constructor(readonly reason: VaultErrorReason) {
    super(`Connection vault cannot be decrypted (${reason})`);
    this.name = 'VaultError';
  }
}

/** Identificador curto da chave (8 hex do SHA-256): não revela a chave, só permite compará-la. */
export const vaultKeyId = (key: Buffer): string => createHash('sha256').update(key).digest('hex').slice(0, 8);

function assertKey(key: Buffer): void {
  if (key.length !== VAULT_KEY_BYTES) throw new Error(`The vault key must have ${VAULT_KEY_BYTES} bytes`);
}

export function encryptVault(plaintext: Buffer, key: Buffer): VaultEnvelope {
  assertKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(VAULT_CIPHER, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(AAD);
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    cipher: VAULT_CIPHER,
    keyId: vaultKeyId(key),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function binaryField(envelope: Record<string, unknown>, name: string, length?: number): Buffer {
  const value = envelope[name];
  if (typeof value !== 'string' || !BASE64.test(value)) throw new VaultError('format');
  const bytes = Buffer.from(value, 'base64');
  if (length !== undefined && bytes.length !== length) throw new VaultError('format');
  return bytes;
}

/** Decifra o envelope. Falha com `VaultError` (formato, chave diferente ou conteúdo adulterado). */
export function decryptVault(envelope: unknown, key: Buffer): Buffer {
  assertKey(key);
  if (!isRecord(envelope) || envelope.format !== VAULT_FORMAT || envelope.version !== VAULT_VERSION || envelope.cipher !== VAULT_CIPHER) {
    throw new VaultError('format');
  }
  if (typeof envelope.keyId !== 'string') throw new VaultError('format');
  const iv = binaryField(envelope, 'iv', IV_BYTES);
  const tag = binaryField(envelope, 'tag', TAG_BYTES);
  const data = binaryField(envelope, 'data');
  if (envelope.keyId !== vaultKeyId(key)) throw new VaultError('keyMismatch');
  try {
    const decipher = createDecipheriv(VAULT_CIPHER, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch {
    // A tag GCM não confere: dados, IV ou tag foram alterados.
    throw new VaultError('tampered');
  }
}
