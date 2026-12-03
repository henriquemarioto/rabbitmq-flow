import { MOVE_LIMIT, moveDestination, type MoveResult, type MoveTarget } from '@/domain/broker';
import { clamp } from '@/domain/shared/math';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, EventLog, MessageBus } from '../ports';

/**
 * Reprocessamento: move mensagens de uma fila (normalmente uma DLQ) de volta à fila de origem
 * ou para outra fila. Tirar mensagens da origem é destrutivo, então exige a confirmação pelo nome.
 */
export class MessageMover {
  constructor(
    private readonly bus: MessageBus,
    private readonly admin: BrokerAdmin,
    private readonly guard: AccessGuard,
    private readonly events: EventLog,
  ) {}

  async move(source: string, target: MoveTarget, max: number, confirm: string | null): Promise<MoveResult> {
    this.guard.assertCanDestroy('queue', source, confirm);
    if (!(await this.admin.exists('queue', source))) throw AppError.notFound(msg('move.sourceMissing', { queue: source }));

    if (target.type === 'queue') {
      if (target.queue === source) throw AppError.validation(msg('move.sameQueue'));
      this.guard.assertCanPublish('', target.queue);
      if (!(await this.admin.exists('queue', target.queue))) throw AppError.notFound(msg('move.targetMissing', { queue: target.queue }));
    }

    const result = await this.bus.moveMessages(source, {
      max: clamp(Math.trunc(max), MOVE_LIMIT.min, MOVE_LIMIT.max),
      destination: ({ deaths }) => {
        const destination = moveDestination(target, deaths, source);
        // No modo "original" cada mensagem tem seu destino: os protegidos ficam na origem.
        return destination && this.canReceive(destination) ? destination : null;
      },
    });

    this.events.record({
      type: 'info',
      source: 'admin',
      message: msg('event.messagesMoved', { ...result, source, target: target.type === 'queue' ? target.queue : msg('move.originalQueues') }),
    });
    return result;
  }

  private canReceive(queue: string): boolean {
    try {
      this.guard.assertCanPublish('', queue);
      return true;
    } catch {
      return false;
    }
  }
}
