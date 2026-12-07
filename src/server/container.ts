import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import { ActiveConnectionManager } from '@/application/connections/active-connection-manager';
import { ConnectionService } from '@/application/connections/connection-service';
import { TopologyDiffService } from '@/application/connections/topology-diff-service';
import type { AppStateRepository, AuditLog, VaultKeySource } from '@/application/ports';
import { JsonAuditLog } from '@/infrastructure/audit/json-audit-log';
import { loadConfig, type AppConfig } from '@/infrastructure/config/env';
import { AppStateFile } from '@/infrastructure/connections/app-state-file';
import { EncryptedConnectionVault } from '@/infrastructure/connections/encrypted-connection-vault';
import { resolveVaultKey } from '@/infrastructure/connections/vault-key';
import { migrateLegacyState } from '@/infrastructure/persistence/state-migration';
import { connectionStateDir } from '@/infrastructure/persistence/state-paths';
import { createConnectionProbe } from '@/infrastructure/rabbitmq/amqp-connection-probe';
import { ManagementProbe } from '@/infrastructure/rabbitmq/management-probe';
import { shortIdGenerator, systemClock } from '@/infrastructure/system/system';
import { createDefinitionsReaderFactory } from './definitions-reader-factory';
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
  /** Conexões salvas e a do `.env`: listar, criar, editar, testar, ativar. */
  connections: ConnectionService;
  /** Diff de ambientes: a conexão ativa × outra conexão salva (só leitura, só administradores). */
  diff: TopologyDiffService;
  /** `file` = chave do cofre gerada em `DATA_DIR/connections.key` (o app avisa). */
  vaultKeySource: VaultKeySource;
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
  const vaultKey = resolveVaultKey(config.vaultKey, config.dataDir);
  const vault = new EncryptedConnectionVault(path.join(config.dataDir, 'connections.vault.json'), vaultKey);

  // O gerenciador e o serviço dependem um do outro: o resolver é chamado só depois de ambos existirem.
  const active: ActiveConnectionManager = new ActiveConnectionManager({
    factory: createSessionFactory(config),
    resolver: { resolve: (id, vhost) => connections.resolve(id, vhost) },
    appState,
    clock: systemClock,
    fallbackId: config.envConnection?.profile.id ?? null,
  });
  const connections = new ConnectionService({
    vault,
    envConnection: config.envConnection,
    globalAccess: config.globalAccess,
    appState,
    probe: createConnectionProbe(new ManagementProbe()),
    ids: shortIdGenerator,
    clock: systemClock,
    allowManagement: config.allowConnectionManagement,
    active,
    deleteState: (id) => fs.rmSync(connectionStateDir(config.dataDir, id), { recursive: true, force: true }),
  });

  const diff = new TopologyDiffService({ resolver: connections, readers: createDefinitionsReaderFactory(config) });

  const shutdown = async () => {
    await active.dispose();
    await audit.flush();
  };

  return {
    config,
    audit,
    appState,
    active,
    connections,
    diff,
    vaultKeySource: vaultKey.source,
    ready: active.restore(),
    shutdown,
    flushState: () => active.flush(),
  };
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
