import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { connectionStateDir, connectionStateFile, vhostKey } from './state-paths';

describe('state paths', () => {
  it('um arquivo por conexão e vhost, com nome derivado do hash do vhost', () => {
    const file = connectionStateFile('/data', 'env', 'team/a');
    expect(file).toBe(path.join('/data', 'state', 'env', `${vhostKey('team/a')}.json`));
    expect(vhostKey('team/a')).toMatch(/^[0-9a-f]{16}$/);
    expect(vhostKey('/')).not.toBe(vhostKey('team/a'));
  });

  it.each(['../x', 'a/b', '', '..', 'a\\b', 'x'.repeat(65)])('recusa o id %j', (id) => {
    expect(() => connectionStateFile('/data', id, '/')).toThrow(/Invalid connection id/);
    expect(() => connectionStateDir('/data', id)).toThrow(/Invalid connection id/);
  });
});
