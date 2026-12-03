import type { ScenarioBuilder } from './scenario-builder';

export interface Scenario {
  key: string;
  title: string;
  description: string;
  /** Monta o cenário. Posições são linhas da grade (ver `ROW_HEIGHT` em domain/layout/grid). */
  build(builder: ScenarioBuilder): Promise<void>;
}

/** Cenários prontos que demonstram padrões clássicos do RabbitMQ. */
export const SCENARIOS: readonly Scenario[] = [
  {
    key: 'work-queue',
    title: 'Work Queue (default exchange)',
    description:
      'Um producer publica direto numa fila pela default exchange; dois consumers competem pelas mensagens (round-robin com prefetch=1).',
    async build(b) {
      await b.queue({ name: 'tarefas' }, 0.5);
      b.producer({ name: 'gerador-tarefas', target: { type: 'queue', name: 'tarefas' }, rate: 3, payload: '{"tarefa": {{n}}}' }, 0.5);
      b.consumer({ name: 'worker-1', queue: 'tarefas', processingMs: 800 }, 0);
      b.consumer({ name: 'worker-2', queue: 'tarefas', processingMs: 1500 }, 1);
    },
  },
  {
    key: 'fanout',
    title: 'Pub/Sub (fanout)',
    description: 'Uma exchange fanout replica cada mensagem para todas as filas ligadas a ela.',
    async build(b) {
      await b.exchange({ name: 'notificacoes', type: 'fanout' }, 1);
      b.producer({ name: 'app', target: { type: 'exchange', name: 'notificacoes' }, rate: 1, payload: '{"aviso": {{n}}}' }, 1);
      const channels = [
        ['email', 0],
        ['sms', 1],
        ['push', 2],
      ] as const;
      for (const [channel, row] of channels) {
        const queue = `notificacoes.${channel}`;
        await b.queue({ name: queue }, row);
        await b.bind({ source: 'notificacoes', destination: queue });
        b.consumer({ name: `servico-${channel}`, queue, processingMs: 300 }, row);
      }
    },
  },
  {
    key: 'topic',
    title: 'Roteamento por tópico',
    description: 'Exchange topic com padrões * (uma palavra) e # (zero ou mais palavras). O producer sorteia a routing key.',
    async build(b) {
      await b.exchange({ name: 'eventos', type: 'topic' }, 1);
      b.producer(
        {
          name: 'loja',
          target: { type: 'exchange', name: 'eventos' },
          routingKey: 'pedido.criado|pedido.cancelado|pedido.pago|usuario.cadastro|usuario.cancelado',
          rate: 2,
          payload: '{"evento": {{n}}}',
        },
        1,
      );
      const routes = [
        ['pedidos', 'pedido.*', 0],
        ['cancelamentos', '*.cancelado', 1],
        ['auditoria', '#', 2],
      ] as const;
      for (const [queue, routingKey, row] of routes) {
        await b.queue({ name: queue }, row);
        await b.bind({ source: 'eventos', destination: queue, routingKey });
        b.consumer({ name: `consumidor-${queue}`, queue, processingMs: 200 }, row);
      }
    },
  },
  {
    key: 'dlq',
    title: 'Dead Letter Queue',
    description: 'O consumer rejeita ~30% das mensagens; elas são desviadas pela DLX para a DLQ.',
    async build(b) {
      await b.exchange({ name: 'pagamentos', type: 'direct' }, 0);
      await b.exchange({ name: 'pagamentos.dlx', type: 'fanout' }, 1, 'queue');
      await b.queue({ name: 'pagamentos', deadLetterExchange: 'pagamentos.dlx' }, 0);
      await b.queue({ name: 'pagamentos.dlq' }, 1, 'consumer');
      await b.bind({ source: 'pagamentos', destination: 'pagamentos', routingKey: 'pagamento' });
      await b.bind({ source: 'pagamentos.dlx', destination: 'pagamentos.dlq' });
      b.producer(
        {
          name: 'checkout',
          target: { type: 'exchange', name: 'pagamentos' },
          routingKey: 'pagamento',
          rate: 2,
          payload: '{"pagamento": {{n}}, "valor": {{rand}}}',
        },
        0,
      );
      b.consumer({ name: 'processador', queue: 'pagamentos', processingMs: 300, failRate: 30, failAction: 'reject' }, 0);
    },
  },
  {
    key: 'retry',
    title: 'Retry com TTL + DLX',
    description: 'Falhas vão para uma fila de espera com TTL de 5s; ao expirar, a mensagem volta para a fila principal (veja o x-death).',
    async build(b) {
      await b.exchange({ name: 'pedidos', type: 'direct' }, 0);
      await b.exchange({ name: 'pedidos.retry', type: 'direct' }, 1);
      await b.queue({ name: 'pedidos', deadLetterExchange: 'pedidos.retry' }, 0);
      await b.queue({ name: 'pedidos.espera', messageTtl: 5000, deadLetterExchange: 'pedidos' }, 1);
      await b.bind({ source: 'pedidos', destination: 'pedidos', routingKey: 'pedido' });
      await b.bind({ source: 'pedidos.retry', destination: 'pedidos.espera', routingKey: 'pedido' });
      b.producer({ name: 'api-pedidos', target: { type: 'exchange', name: 'pedidos' }, routingKey: 'pedido', rate: 1, payload: '{"pedido": {{n}}}' }, 0);
      b.consumer({ name: 'faturamento', queue: 'pedidos', processingMs: 400, failRate: 50, failAction: 'reject' }, 0);
    },
  },
  {
    key: 'headers',
    title: 'Headers exchange',
    description: 'Roteamento por cabeçalhos da mensagem (x-match all/any) em vez de routing key.',
    async build(b) {
      await b.exchange({ name: 'relatorios', type: 'headers' }, 0.5);
      b.producer({ name: 'gerador-pdf', target: { type: 'exchange', name: 'relatorios' }, headers: { formato: 'pdf', area: 'financeiro' }, rate: 1 }, 0);
      b.producer({ name: 'gerador-csv', target: { type: 'exchange', name: 'relatorios' }, headers: { formato: 'csv', area: 'vendas' }, rate: 1 }, 1);
      await b.queue({ name: 'relatorios.pdf' }, 0);
      await b.queue({ name: 'relatorios.financeiro-ou-vendas' }, 1);
      await b.bind({ source: 'relatorios', destination: 'relatorios.pdf', arguments: { 'x-match': 'all', formato: 'pdf' } });
      await b.bind({
        source: 'relatorios',
        destination: 'relatorios.financeiro-ou-vendas',
        arguments: { 'x-match': 'any', area: 'financeiro', formato: 'csv' },
      });
      b.consumer({ name: 'impressora', queue: 'relatorios.pdf', processingMs: 300 }, 0);
      b.consumer({ name: 'bi', queue: 'relatorios.financeiro-ou-vendas', processingMs: 300 }, 1);
    },
  },
];
