import fs from 'node:fs';
import path from 'node:path';
import { ENV_CONNECTION_ID } from '@/domain/connections';
import { connectionStateFile } from './state-paths';

export type MigrationResult = 'moved' | 'kept' | 'none';

/**
 * Antes das conexões salvas, o estado ficava em `DATA_DIR/state.json` (um vhost por processo).
 * Ele pertence à conexão do `.env`: movemos uma única vez para o arquivo dessa conexão.
 * Se o destino já existir, nada é sobrescrito.
 */
export function migrateLegacyState(dataDir: string, envVhost: string): MigrationResult {
  const legacy = path.join(dataDir, 'state.json');
  if (!fs.existsSync(legacy)) return 'none';
  const target = connectionStateFile(dataDir, ENV_CONNECTION_ID, envVhost);
  if (fs.existsSync(target)) {
    console.warn(`Legacy state ${legacy} kept: ${target} already exists`);
    return 'kept';
  }
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.renameSync(legacy, target);
  console.info(`Legacy state moved from ${legacy} to ${target}`);
  return 'moved';
}
