import 'server-only';
import type { DefinitionsReaderFactory } from '@/application/ports';
import { DefinitionsExport } from '@/application/topology/definitions-export';
import type { AppConfig } from '@/infrastructure/config/env';
import { createManagementAdmin } from './management-admin';

/**
 * Leitores de definições de outras conexões (diff de ambientes): só a Management API, sem cache
 * (cada diff lê o estado do momento) e sem AMQP. `VISIBLE_RESOURCES` vale também para o outro lado.
 */
export function createDefinitionsReaderFactory(config: Pick<AppConfig, 'view' | 'managementDefaults'>): DefinitionsReaderFactory {
  return {
    create: (target) => {
      // Leitura avulsa: sem keep-alive, nenhum socket HTTPS fica aberto depois do diff.
      const { admin } = createManagementAdmin(target, { timeoutMs: config.managementDefaults.timeoutMs, cacheMs: 0, keepAlive: false });
      return new DefinitionsExport(admin, target.vhost, config.view.visible);
    },
  };
}
