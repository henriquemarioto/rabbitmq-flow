import { ConfigError } from '@/infrastructure/config/env';
import { getContainer } from './container';

/**
 * Inicia a simulação em segundo plano (a conexão AMQP tenta novamente até o broker subir).
 * Configuração inválida derruba o processo logo no início, em vez de falhar a cada requisição.
 */
export function bootSimulation(): void {
  let app: ReturnType<typeof getContainer>;
  try {
    app = getContainer();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  logStartupSummary(app);
  registerShutdown(app);
  app.lifecycle.start().catch((error: Error) => console.error('Simulation boot failed', error));
}

function logStartupSummary({ config }: ReturnType<typeof getContainer>): void {
  const { access } = config;
  console.info(`RabbitMQ: ${config.amqp.redactedUrl} | Management API: ${config.management.url} | vhost "${config.management.vhost}"`);
  console.info(
    `Protections: READ_ONLY=${access.readOnly} ALLOW_UNMANAGED_WRITES=${access.allowUnmanagedWrites} ` +
      `PROTECTED_RESOURCES=[${access.protectedPatterns.join(', ')}]`,
  );
  if (!config.auth) {
    console.warn('⚠️  AUTH_USERNAME/AUTH_PASSWORD not set: the dashboard has NO authentication. Do not expose this port publicly.');
  } else {
    console.info(`Auth: admin "${config.auth.admin.username}"${config.auth.viewer ? `, viewer "${config.auth.viewer.username}"` : ''}`);
  }
  console.info(`Audit log: stdout${config.auditLogFile ? ` + ${config.auditLogFile}` : ''}`);
  if (access.allowUnmanagedWrites && !access.readOnly) {
    console.warn('⚠️  ALLOW_UNMANAGED_WRITES=true: the dashboard can modify and delete resources it did not create.');
  }
}

function registerShutdown(app: ReturnType<typeof getContainer>): void {
  const key = Symbol.for('rabbitmq-flow.shutdown-registered');
  const g = globalThis as Record<symbol, unknown>;
  if (g[key]) return;
  g[key] = true;
  // `exit` só permite trabalho síncrono: grava o estado pendente.
  process.on('exit', () => app.flushState());
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      void app.shutdown().finally(() => process.exit(0));
    });
  }
}
