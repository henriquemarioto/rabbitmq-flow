import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppStateFile } from './app-state-file';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-app-state-'));
  file = path.join(dir, 'app-state.json');
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('AppStateFile', () => {
  it('sem arquivo: estado vazio e exists() falso', () => {
    const state = new AppStateFile(file);
    expect(state.exists()).toBe(false);
    expect(state.get()).toEqual({ version: 1, active: null, lastUsed: {}, lastVhost: {} });
  });

  it('grava a conexão ativa e o último uso, e lê de volta', () => {
    const state = new AppStateFile(file);
    state.setActive({ id: 'c1', vhost: 'orders' });
    state.touch('c1', '2026-01-01T00:00:00.000Z');
    const reopened = new AppStateFile(file);
    expect(reopened.exists()).toBe(true);
    expect(reopened.get()).toEqual({
      version: 1,
      active: { id: 'c1', vhost: 'orders' },
      lastUsed: { c1: '2026-01-01T00:00:00.000Z' },
      lastVhost: { c1: 'orders' },
    });
    reopened.forget('c1');
    expect(new AppStateFile(file).get()).toEqual({ version: 1, active: null, lastUsed: {}, lastVhost: {} });
  });

  it('tolera arquivo inválido', () => {
    fs.writeFileSync(file, '{"active":{"id":"../x","vhost":"/"},"lastUsed":"x"}');
    const state = new AppStateFile(file);
    expect(state.exists()).toBe(true);
    expect(state.get()).toMatchObject({ active: null, lastUsed: {} });
    fs.writeFileSync(file, 'not json');
    expect(new AppStateFile(file).get().active).toBeNull();
  });
});
