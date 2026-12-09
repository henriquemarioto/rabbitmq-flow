import { buildAmqpUrl, redactCredentials } from '@/domain/connections';
import { ConfigError } from '@/infrastructure/config/env';
import { getContainer } from './container';

/**
 * Cria o container, que restaura a conexão ativa (ou ativa a do `.env` no primeiro boot);
 * a conexão AMQP tenta novamente em segundo plano até o broker subir.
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
  app.ready.catch((error: Error) => console.error('Connection restore failed', redactCredentials(error.message)));
}

function logStartupSummary({ config, vaultKeySource }: ReturnType<typeof getContainer>): void {
  const access = config.globalAccess;
  const env = config.envConnection;
  if (env) {
    const url = redactCredentials(buildAmqpUrl(env.profile, env.profile.username, env.secret.password, env.profile.heartbeat ?? config.amqpDefaults.heartbeat));
    console.info(`Environment connection: ${url} | Management API: ${env.profile.managementUrl} | vhost "${env.profile.vhost}"`);
  } else {
    console.info('No environment connection (RABBITMQ_URL not set): choose or add a connection on the home screen');
  }
  for (const warning of config.warnings) console.warn(`⚠️  ${warning}`);
  console.info(
    `Protections: READ_ONLY=${access.readOnly} ALLOW_UNMANAGED_WRITES=${access.allowUnmanagedWrites} ` +
      `PROTECTED_RESOURCES=[${access.protectedPatterns.join(', ')}]`,
  );
  if (!config.auth) {
    console.warn('⚠️  AUTH_USERNAME/AUTH_PASSWORD not set: the dashboard has NO authentication. Do not expose this port publicly.');
  } else {
    console.info(`Auth: admin "${config.auth.admin.username}"${config.auth.viewer ? `, viewer "${config.auth.viewer.username}"` : ''}`);
  }
  if (vaultKeySource === 'file') {
    console.warn('⚠️  Connections key generated at DATA_DIR/connections.key; on servers set CONNECTIONS_ENCRYPTION_KEY.');
  } else {
    console.info('Connections key: CONNECTIONS_ENCRYPTION_KEY');
  }
  if (!config.allowConnectionManagement) console.info('ALLOW_CONNECTION_MANAGEMENT=false: only the environment connection can be used.');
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
  // `exit` só permite trabalho síncrono: grava o estado pendente da sessão ativa.
  process.on('exit', () => app.flushState());
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      void app.shutdown().finally(() => process.exit(0));
    });
  }
}
