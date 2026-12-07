import 'server-only';
import path from 'node:path';
import { ActiveConnectionManager } from '@/application/connections/active-connection-manager';
import { StaticConnectionResolver } from '@/application/connections/static-connection-resolver';
import type { AppStateRepository, AuditLog, ConnectionResolver } from '@/application/ports';
import { JsonAuditLog } from '@/infrastructure/audit/json-audit-log';
import { loadConfig, type AppConfig } from '@/infrastructure/config/env';
import { AppStateFile } from '@/infrastructure/connections/app-state-file';
import { migrateLegacyState } from '@/infrastructure/persistence/state-migration';
import { systemClock } from '@/infrastructure/system/system';
import { createSessionFactory } from './session-factory';

/**
 * Serviços globais do processo. Tudo o que depende do broker vive na sessão da conexão ativa
 * (`active.current()`), recriada a cada ativação (ADR-0012).
 */
export interface Container {
  config: AppConfig;
  audit: AuditLog;
  appState: AppStateRepository;
  active: ActiveConnectionManager;
  resolver: ConnectionResolver;
  /** Restauração da conexão ativa no boot; as rotas aguardam antes de procurar a sessão. */
  ready: Promise<void>;
  /** Descarta a sessão ativa (grava o estado, fecha o AMQP) e aguarda a auditoria pendente. */
  shutdown(): Promise<void>;
  /** Grava o estado pendente da sessão ativa (síncrono). */
  flushState(): void;
}

/** Composition root: o único lugar que conhece as implementações concretas. */
function createContainer(): Container {
  const config = loadConfig();
  // Antes de qualquer sessão abrir o arquivo novo: o `state.json` antigo é da conexão do `.env`.
  if (config.envConnection) migrateLegacyState(config.dataDir, config.envConnection.profile.vhost);

  const audit = new JsonAuditLog(config.auditLogFile);
  const appState = new AppStateFile(path.join(config.dataDir, 'app-state.json'));
  const resolver = new StaticConnectionResolver(config.envConnection ? [config.envConnection] : [], config.globalAccess);
  const active = new ActiveConnectionManager({
    factory: createSessionFactory(config),
    resolver,
    appState,
    clock: systemClock,
    fallbackId: config.envConnection?.profile.id ?? null,
  });

  const shutdown = async () => {
    await active.dispose();
    await audit.flush();
  };

  return { config, audit, appState, active, resolver, ready: active.restore(), shutdown, flushState: () => active.flush() };
}

/**
 * Singleton por processo. Guardado em `globalThis` porque o Next.js pode carregar
 * este módulo mais de uma vez (instrumentation, route handlers, HMR em dev),
 * e a conexão ativa (AMQP, timers) precisa ser única.
 */
const globalKey = Symbol.for('rabbitmq-flow.container');
type GlobalWithContainer = typeof globalThis & { [globalKey]?: Container };

export function getContainer(): Container {
  const g = globalThis as GlobalWithContainer;
  g[globalKey] ??= createContainer();
  return g[globalKey];
}
