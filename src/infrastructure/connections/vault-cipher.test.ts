import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptVault, encryptVault, VaultError, vaultKeyId, type VaultEnvelope } from './vault-cipher';

const key = randomBytes(32);
const plaintext = Buffer.from(JSON.stringify({ connections: [{ secret: { password: 'S3cr3t!pw' } }] }));

/** Inverte um bit de um campo binário (base64) do envelope. */
function flip(envelope: VaultEnvelope, field: 'iv' | 'tag' | 'data'): VaultEnvelope {
  const bytes = Buffer.from(envelope[field], 'base64');
  bytes[0] = (bytes[0] ?? 0) ^ 0x01;
  return { ...envelope, [field]: bytes.toString('base64') };
}

const reasonOf = (fn: () => unknown): string | null => {
  try {
    fn();
    return null;
  } catch (error) {
    return error instanceof VaultError ? error.reason : 'other';
  }
};

describe('vault cipher', () => {
  it('ida e volta', () => {
    const envelope = encryptVault(plaintext, key);
    expect(envelope).toMatchObject({ format: 'rabbitmq-flow-vault', version: 1, cipher: 'aes-256-gcm', keyId: vaultKeyId(key) });
    expect(decryptVault(envelope, key).equals(plaintext)).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain('S3cr3t');
  });

  it('IV diferente a cada cifragem do mesmo conteúdo', () => {
    const a = encryptVault(plaintext, key);
    const b = encryptVault(plaintext, key);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });

  it.each(['data', 'tag', 'iv'] as const)('byte alterado em %s → tampered', (field) => {
    expect(reasonOf(() => decryptVault(flip(encryptVault(plaintext, key), field), key))).toBe('tampered');
  });

  it('outra chave → keyMismatch', () => {
    expect(reasonOf(() => decryptVault(encryptVault(plaintext, key), randomBytes(32)))).toBe('keyMismatch');
  });

  it('versão desconhecida ou envelope malformado → format', () => {
    const envelope = encryptVault(plaintext, key);
    expect(reasonOf(() => decryptVault({ ...envelope, version: 2 }, key))).toBe('format');
    expect(reasonOf(() => decryptVault({ ...envelope, iv: 'AAAA' }, key))).toBe('format');
    expect(reasonOf(() => decryptVault('not an envelope', key))).toBe('format');
  });
});
