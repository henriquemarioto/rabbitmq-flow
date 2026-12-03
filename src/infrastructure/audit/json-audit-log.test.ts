import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuditEntry } from '@/application/ports';
import { JsonAuditLog } from './json-audit-log';

const entry = (outcome: AuditEntry['outcome'], status: number): AuditEntry => ({
  ts: '2026-01-01T00:00:00.000Z',
  user: 'admin',
  role: 'admin',
  method: 'DELETE',
  path: '/api/queues/orders',
  outcome,
  status,
});

let dir: string | null = null;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = null;
});

describe('JsonAuditLog', () => {
  it('escreve uma linha JSON por ação no stdout e no arquivo, em ordem', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'audit-'));
    const file = path.join(dir, 'nested', 'audit.jsonl');
    const out: string[] = [];
    const log = new JsonAuditLog(file, (line) => out.push(line));

    log.record(entry('ok', 200));
    log.record(entry('denied', 403));
    await log.flush();

    expect(out.map((line) => JSON.parse(line))).toEqual([
      { type: 'audit', ...entry('ok', 200) },
      { type: 'audit', ...entry('denied', 403) },
    ]);
    expect(await readFile(file, 'utf8')).toBe(out.join(''));
  });

  it('sem arquivo, só stdout', async () => {
    const out: string[] = [];
    const log = new JsonAuditLog(null, (line) => out.push(line));
    log.record(entry('error', 502));
    await log.flush();
    expect(out).toHaveLength(1);
  });
});
