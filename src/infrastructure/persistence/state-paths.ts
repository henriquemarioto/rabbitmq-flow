import { createHash } from 'node:crypto';
import path from 'node:path';
import { isValidConnectionId } from '@/domain/connections';

/**
 * Nome de arquivo derivado do vhost: vhosts podem ter `/` e outros caracteres
 * que não servem como nome de arquivo, então usamos um hash curto.
 */
export const vhostKey = (vhost: string): string => createHash('sha256').update(vhost).digest('hex').slice(0, 16);

/** Diretório com o estado de todos os vhosts de uma conexão. Recusa ids fora do padrão (path traversal). */
export function connectionStateDir(dataDir: string, connectionId: string): string {
  if (!isValidConnectionId(connectionId)) throw new Error('Invalid connection id for a state path');
  return path.join(dataDir, 'state', connectionId);
}

/** `DATA_DIR/state/<connectionId>/<vhostKey>.json`. */
export function connectionStateFile(dataDir: string, connectionId: string, vhost: string): string {
  return path.join(connectionStateDir(dataDir, connectionId), `${vhostKey(vhost)}.json`);
}
