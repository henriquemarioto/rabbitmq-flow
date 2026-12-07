import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Grava um arquivo de forma atômica: escreve num temporário exclusivo, faz `fsync` e renomeia.
 * Um crash no meio deixa o arquivo antigo intacto (nunca meio escrito). Síncrono de propósito:
 * precisa funcionar em `process.on('exit')`.
 */
export function writeFileAtomic(file: string, data: string | Buffer, mode = 0o600): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Nome único: dois processos (ou duas escritas) nunca disputam o mesmo temporário.
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'wx', mode);
    try {
      fs.writeFileSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}
