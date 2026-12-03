import {
  deleteDenial,
  isConfirmed,
  modifyDenial,
  readOnlyDenial,
  type AccessSettings,
  type ResourceKind,
} from '@/domain/access';
import { DEFAULT_EXCHANGE_NAME } from '@/domain/broker';
import { AppError } from '@/domain/shared/errors';
import type { BrokerAdmin, Clock, ManagedResourceRegistry } from '../ports';

/**
 * Impõe as regras de proteção do broker (`@/domain/access`) nos casos de uso
 * e mantém o registro dos recursos criados pelo app.
 */
export class AccessGuard {
  constructor(
    readonly settings: AccessSettings,
    private readonly registry: ManagedResourceRegistry,
    private readonly admin: Pick<BrokerAdmin, 'exists'>,
    private readonly clock: Clock,
  ) {}

  isManaged(kind: ResourceKind, name: string): boolean {
    return this.registry.isManaged(kind, name);
  }

  managed(kind: ResourceKind): string[] {
    return this.registry.list(kind);
  }

  assertWritable(): void {
    const denial = readOnlyDenial(this.settings);
    if (denial) throw AppError.forbidden(denial);
  }

  assertCanModify(kind: ResourceKind, name: string): void {
    const denial = modifyDenial(this.settings, { kind, name, managed: this.isManaged(kind, name) });
    if (denial) throw AppError.forbidden(denial);
  }

  /** Apagar/esvaziar exige permissão e a confirmação explícita do nome do recurso. */
  assertCanDestroy(kind: ResourceKind, name: string, confirm: string | null | undefined): void {
    const denial = deleteDenial(this.settings, { kind, name, managed: this.isManaged(kind, name) });
    if (denial) throw AppError.forbidden(denial);
    if (!isConfirmed(name, confirm)) {
      throw AppError.precondition(`Confirmação necessária: informe o nome "${name}" para continuar.`);
    }
  }

  /** Publicar pela default exchange atinge a fila de mesmo nome da routing key. */
  assertCanPublish(exchange: string, routingKey: string): void {
    if (exchange === DEFAULT_EXCHANGE_NAME) this.assertCanModify('queue', routingKey);
    else this.assertCanModify('exchange', exchange);
  }

  /**
   * Destino referenciado por outro recurso (alternate exchange, DLX): mensagens serão
   * desviadas para ele, então um destino externo existente precisa poder ser alterado.
   */
  async assertCanTarget(kind: ResourceKind, name: string): Promise<void> {
    if (this.isManaged(kind, name)) return this.assertCanModify(kind, name);
    if (await this.admin.exists(kind, name)) this.assertCanModify(kind, name);
  }

  /**
   * Antes de declarar: recurso novo é registrado como gerenciado; um já existente
   * só pode ser redeclarado se puder ser alterado (e continua externo).
   */
  async beforeCreate(kind: ResourceKind, name: string): Promise<{ commit(): void }> {
    this.assertWritable();
    if (this.isManaged(kind, name)) {
      this.assertCanModify(kind, name);
      return { commit: () => undefined };
    }
    const denial = modifyDenial(this.settings, { kind, name, managed: true });
    if (denial) throw AppError.forbidden(denial);
    if (await this.admin.exists(kind, name)) {
      const label = kind === 'queue' ? 'Fila' : 'Exchange';
      if (!this.settings.allowUnmanagedWrites) {
        throw AppError.forbidden(`${label} "${name}" já existe no broker e não foi criada por este app. Escolha outro nome.`);
      }
      return { commit: () => undefined };
    }
    const at = this.clock.now().getTime();
    return { commit: () => this.registry.add(kind, name, at) };
  }

  forget(kind: ResourceKind, name: string): void {
    this.registry.remove(kind, name);
  }

  /** Esquece recursos gerenciados que deixaram de existir no broker. */
  prune(kind: ResourceKind, existing: ReadonlySet<string>, listedAt: number): void {
    this.registry.prune(kind, existing, listedAt);
  }

  now(): number {
    return this.clock.now().getTime();
  }
}
