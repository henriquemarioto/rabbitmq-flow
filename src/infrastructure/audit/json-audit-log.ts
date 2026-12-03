import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { AuditEntry, AuditLog } from '@/application/ports';

type Sink = (line: string) => void;

/**
 * Auditoria em JSON Lines: sempre no stdout (coletado pelo Docker/Kubernetes)
 * e, opcionalmente, anexada a um arquivo. As gravações no arquivo são enfileiradas para manter a ordem.
 */
export class JsonAuditLog implements AuditLog {
  private pending: Promise<void> = Promise.resolve();

  constructor(
    private readonly file: string | null,
    private readonly stdout: Sink = (line) => process.stdout.write(line),
  ) {}

  record(entry: AuditEntry): void {
    const line = `${JSON.stringify({ type: 'audit', ...entry })}\n`;
    this.stdout(line);
    if (!this.file) return;
    const file = this.file;
    this.pending = this.pending
      .then(async () => {
        await mkdir(path.dirname(file), { recursive: true });
        await appendFile(file, line, 'utf8');
      })
      .catch((error: Error) => console.error('Failed to write audit log', error.message));
  }

  /** Aguarda as gravações pendentes (encerramento e testes). */
  flush(): Promise<void> {
    return this.pending;
  }
}
