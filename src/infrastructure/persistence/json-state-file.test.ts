import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonStateFile } from './json-state-file';
import { StateStore } from './state-store';

describe('JsonStateFile', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-state-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('close grava o pendente e recusa gravações posteriores (sessão descartada)', () => {
    const file = path.join(dir, 'state.json');
    const store = new StateStore(new JsonStateFile(file, 10_000), '/');
    store.layout.merge({ a: { x: 1, y: 2 } });
    store.close();
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).layout).toEqual({ a: { x: 1, y: 2 } });

    store.layout.merge({ b: { x: 3, y: 4 } });
    store.flush();
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).layout).toEqual({ a: { x: 1, y: 2 } });
  });
});
