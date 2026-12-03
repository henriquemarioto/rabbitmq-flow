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

  constructor(private readonly deps: LifecycleDeps) {}

  start(): Promise<void> {
    this.started ??= this.boot();
    return this.started;
  }

  private async boot(): Promise<void> {
    const { bus, guard, events, producers, consumers } = this.deps;
    const readOnly = guard.settings.readOnly;
    await bus.connect({
      onConnectionLost: () => {
        consumers.forgetWorkers();
        events.record({ type: 'error', source: 'broker', text: 'Conexão AMQP perdida, reconectando...' });
      },
      onReconnected: () => {
        events.record({ type: 'info', source: 'broker', text: 'Conexão AMQP restabelecida' });
        if (!readOnly) void consumers.resume();
      },
      onReturned: (message) => {
        events.record({
          type: 'returned',
          source: message.source,
          text: `Mensagem não roteada (sem binding) em "${message.exchange || '(default)'}" rk="${message.routingKey}"`,
          payload: message.payload,
        });
      },
    });
    if (readOnly) {
      events.record({ type: 'info', source: 'admin', text: 'Modo somente leitura: producers e consumers simulados não são retomados' });
      return;
    }
    await consumers.resume();
    producers.resume();
  }
}
