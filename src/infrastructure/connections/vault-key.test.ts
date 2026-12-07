import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeKeyText, resolveVaultKey, VAULT_KEY_FILE } from './vault-key';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-vault-key-'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('resolveVaultKey', () => {
  it('usa a chave do ambiente quando existe', () => {
    const envKey = Buffer.alloc(32, 7);
    expect(resolveVaultKey(envKey, dir)).toEqual({ key: envKey, source: 'env' });
    expect(fs.existsSync(path.join(dir, VAULT_KEY_FILE))).toBe(false);
  });

  it('gera uma vez e reaproveita a existente', () => {
    const first = resolveVaultKey(null, dir);
    expect(first.source).toBe('file');
    expect(first.key).toHaveLength(32);
    const second = resolveVaultKey(null, dir);
    expect(second.key.equals(first.key)).toBe(true);
  });

  it.skipIf(process.platform === 'win32')('cria o arquivo com modo 0600', () => {
    resolveVaultKey(null, dir);
    expect(fs.statSync(path.join(dir, VAULT_KEY_FILE)).mode & 0o777).toBe(0o600);
  });

  it('recusa arquivo com 31 bytes', () => {
    fs.writeFileSync(path.join(dir, VAULT_KEY_FILE), Buffer.alloc(31, 1).toString('base64'), { mode: 0o600 });
    expect(() => resolveVaultKey(null, dir)).toThrow(/32-byte/);
  });
});

describe('decodeKeyText', () => {
  it('aceita hex e base64 de 32 bytes', () => {
    const key = Buffer.alloc(32, 9);
    expect(decodeKeyText(key.toString('hex'))?.equals(key)).toBe(true);
    expect(decodeKeyText(key.toString('base64'))?.equals(key)).toBe(true);
    expect(decodeKeyText(`${key.toString('base64url')}\n`)?.equals(key)).toBe(true);
    expect(decodeKeyText('curta')).toBeNull();
  });
});
