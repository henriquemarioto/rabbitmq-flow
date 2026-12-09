import { msg } from '@/i18n';
import type { AccessGuard } from './access/access-guard';
import type { EventLog, MessageBus } from './ports';
import type { ConsumerService } from './simulation/consumer-service';
import type { ProducerService } from './simulation/producer-service';

export interface LifecycleDeps {
  bus: MessageBus;
  guard: AccessGuard;
  events: EventLog;
  producers: ProducerService;
  consumers: ConsumerService;
}

/** Inicialização da simulação: conecta ao broker e retoma o que estava rodando. */
export class ApplicationLifecycle {
  private started: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly deps: LifecycleDeps) {}

  /**
   * Marca a sessão como descartada: um boot ainda em andamento (conexão ou retomada pendente)
   * não retoma mais nada nem grava estado depois disso. Chamado antes de suspender a simulação.
   */
  stop(): void {
    this.stopped = true;
  }

  start(): Promise<void> {
    if (!this.started) {
      this.started = this.boot();
      // Quem chama sem aguardar (rotas) não deve gerar rejeição não tratada: após o descarte
      // da sessão, a conexão pendente falha de propósito ("conexão fechada").
      this.started.catch(() => undefined);
    }
    return this.started;
  }

  private async boot(): Promise<void> {
    const { bus, guard, events, producers, consumers } = this.deps;
    const readOnly = guard.settings.readOnly;
    await bus.connect({
      onConnectionLost: () => {
        consumers.forgetWorkers();
        events.record({ type: 'error', source: 'broker', message: msg('event.amqpLost') });
      },
      onReconnected: () => {
        events.record({ type: 'info', source: 'broker', message: msg('event.amqpRestored') });
        if (!readOnly && !this.stopped) void consumers.resume();
      },
      onReturned: (message) => {
        events.record({
          type: 'returned',
          source: message.source,
          message: msg('event.unrouted', { exchange: message.exchange || '(default)', routingKey: message.routingKey }),
          payload: message.payload,
        });
      },
    });
    // Cada `await` é um ponto em que a sessão pode ter sido descartada (troca de conexão).
    if (this.stopped) return;
    if (readOnly) {
      events.record({ type: 'info', source: 'admin', message: msg('event.readOnlyNoResume') });
      return;
    }
    await consumers.resume();
    if (this.stopped) return;
    producers.resume();
  }
}
