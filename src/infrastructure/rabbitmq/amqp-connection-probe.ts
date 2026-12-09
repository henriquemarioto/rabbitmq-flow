import { isIP } from 'node:net';
import amqp from 'amqplib';
import type { ConnectionProbe, ProbeTarget } from '@/application/ports';
import { buildAmqpUrl, classifyAmqpError, redactCredentials, type CheckResult } from '@/domain/connections';

/** Nome da conexão de teste no broker (aparece por instantes na Management UI). */
const PROBE_CONNECTION_NAME = 'rabbitmq-flow (connection test)';

/**
 * Testa a parte AMQP de uma conexão: abre, fecha e classifica a falha.
 * Usado só pelo formulário de conexão; a conexão de verdade é a do `AmqpMessageBus`.
 */
export async function testAmqpConnection(target: ProbeTarget, timeoutMs: number): Promise<CheckResult> {
  const started = Date.now();
  const url = buildAmqpUrl(target, target.username, target.password, 0);
  const attempt = amqp.connect(url, {
    timeout: timeoutMs,
    clientProperties: { connection_name: PROBE_CONNECTION_NAME },
    ...(target.scheme === 'amqps'
      ? { ...(target.tls.caPem ? { ca: [target.tls.caPem] } : {}), rejectUnauthorized: !target.tls.skipVerify, ...serverName(target.host) }
      : {}),
  });
  let timer: NodeJS.Timeout | undefined;
  // O `timeout` do amqplib cobre só o socket: o handshake pode travar, então há um prazo total.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' })), timeoutMs);
  });
  try {
    const connection = await Promise.race([attempt, deadline]);
    await connection.close().catch(() => undefined);
    return { ok: true, failure: null, detail: null, latencyMs: Date.now() - started };
  } catch (error) {
    // Uma conexão que abra depois do prazo é fechada em seguida.
    void attempt.then((late) => late.close()).catch(() => undefined);
    const { code, message } = error as { code?: string | number; message?: string };
    const detail = redactCredentials(message ?? String(error));
    return { ok: false, failure: classifyAmqpError({ ...(code === undefined ? {} : { code }), message: detail }), detail, latencyMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

/** SNI só para nomes: o Node recusa IP como `servername`. */
const serverName = (host: string): { servername?: string } => (isIP(host.replace(/^\[(.*)\]$/, '$1')) ? {} : { servername: host });

/** Junta os testes AMQP e Management num `ConnectionProbe`. */
export function createConnectionProbe(management: Pick<ConnectionProbe, 'testManagement' | 'listVhosts'>): ConnectionProbe {
  return {
    testAmqp: testAmqpConnection,
    testManagement: (target, timeoutMs) => management.testManagement(target, timeoutMs),
    listVhosts: (target, timeoutMs) => management.listVhosts(target, timeoutMs),
  };
}
