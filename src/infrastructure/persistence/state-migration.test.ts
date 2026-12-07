import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateLegacyState } from './state-migration';
import { connectionStateFile } from './state-paths';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-migration-'));
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('migrateLegacyState', () => {
  it('move o state.json uma única vez para a conexão do .env', () => {
    fs.writeFileSync(path.join(dir, 'state.json'), '{"producers":[]}');
    expect(migrateLegacyState(dir, '/')).toBe('moved');
    const target = connectionStateFile(dir, 'env', '/');
    expect(fs.readFileSync(target, 'utf8')).toBe('{"producers":[]}');
    expect(fs.existsSync(path.join(dir, 'state.json'))).toBe(false);
    expect(migrateLegacyState(dir, '/')).toBe('none');
  });

  it('mantém o destino existente (não sobrescreve)', () => {
    const target = connectionStateFile(dir, 'env', 'v');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'new');
    fs.writeFileSync(path.join(dir, 'state.json'), 'old');
    expect(migrateLegacyState(dir, 'v')).toBe('kept');
    expect(fs.readFileSync(target, 'utf8')).toBe('new');
    expect(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')).toBe('old');
  });

  it('sem arquivo antigo não faz nada', () => {
    expect(migrateLegacyState(dir, '/')).toBe('none');
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
