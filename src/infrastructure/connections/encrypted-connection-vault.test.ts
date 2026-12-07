import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredConnection } from '@/application/ports';
import { EncryptedConnectionVault } from './encrypted-connection-vault';

let dir: string;
let file: string;
const key = { key: randomBytes(32), source: 'env' as const };

const connection = (overrides: Partial<StoredConnection> = {}): StoredConnection => ({
  id: 'c1',
  name: 'Orders staging',
  environment: 'staging',
  source: 'vault',
  createdAt: '2026-01-01T00:00:00.000Z',
  scheme: 'amqps',
  host: 'mq.secret-host.example',
  port: 5671,
  vhost: 'orders',
  username: 'app',
  managementUrl: 'https://mq.secret-host.example:15671',
  tls: { caPem: null, skipVerify: false },
  settings: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
  secret: { password: 'S3cr3t!pw' },
  ...overrides,
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-vault-'));
  file = path.join(dir, 'connections.vault.json');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('EncryptedConnectionVault', () => {
  it('salva, lista e apaga, persistindo entre instâncias', () => {
    const vault = new EncryptedConnectionVault(file, key);
    expect(vault.status()).toEqual({ state: 'empty', keySource: 'env' });
    vault.save(connection());
    vault.save(connection({ id: 'c2', name: 'Other' }));
    vault.save(connection({ name: 'Renamed' }));

    const reopened = new EncryptedConnectionVault(file, key);
    expect(reopened.status().state).toBe('ok');
    expect(reopened.list().map((c) => [c.id, c.name])).toEqual([
      ['c1', 'Renamed'],
      ['c2', 'Other'],
    ]);
    expect(reopened.find('c1')?.secret.password).toBe('S3cr3t!pw');

    reopened.delete('c1');
    expect(new EncryptedConnectionVault(file, key).list().map((c) => c.id)).toEqual(['c2']);
  });

  it('o arquivo não tem a senha nem o host em claro', () => {
    new EncryptedConnectionVault(file, key).save(connection());
    const text = fs.readFileSync(file, 'utf8');
    expect(text.includes('S3cr3t!pw')).toBe(false);
    expect(text.includes('secret-host')).toBe(false);
  });

  it('com outra chave o cofre fica trancado e o arquivo nunca é sobrescrito', () => {
    new EncryptedConnectionVault(file, key).save(connection());
    const before = fs.readFileSync(file);

    const locked = new EncryptedConnectionVault(file, { key: randomBytes(32), source: 'file' });
    expect(locked.status()).toEqual({ state: 'locked', keySource: 'file', reason: 'keyMismatch' });
    expect(locked.list()).toEqual([]);
    expect(() => locked.save(connection({ id: 'c3' }))).toThrow(/cannot be read/);
    expect(() => locked.delete('c1')).toThrow(/cannot be read/);
    expect(fs.readFileSync(file).equals(before)).toBe(true);
  });

  it('recusa o id reservado "env"', () => {
    const vault = new EncryptedConnectionVault(file, key);
    expect(() => vault.save(connection({ id: 'env' }))).toThrow();
    expect(fs.existsSync(file)).toBe(false);
  });

  it('arquivo corrompido também tranca', () => {
    fs.writeFileSync(file, '{not json');
    expect(new EncryptedConnectionVault(file, key).status()).toMatchObject({ state: 'locked', reason: 'unreadable' });
  });

  it('não deixa arquivos temporários para trás', () => {
    const vault = new EncryptedConnectionVault(file, key);
    vault.save(connection());
    vault.save(connection({ id: 'c2' }));
    vault.delete('c2');
    expect(fs.readdirSync(dir)).toEqual(['connections.vault.json']);
  });

  it.skipIf(process.platform === 'win32')('grava com modo 0600', () => {
    new EncryptedConnectionVault(file, key).save(connection());
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });
});
