/** Configuração dos testes de interface. Só o broker pode ser trocado por variáveis de ambiente. */
const port = Number(process.env.E2E_PORT ?? 3210);

export const E2E = {
  port,
  baseUrl: `http://localhost:${port}`,
  vhost: process.env.E2E_VHOST ?? 'flow-e2e',
  amqpUrl: process.env.E2E_RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  management: {
    url: process.env.E2E_RABBITMQ_MGMT_URL ?? 'http://localhost:15672',
    user: process.env.E2E_RABBITMQ_USER ?? 'guest',
    password: process.env.E2E_RABBITMQ_PASS ?? 'guest',
  },
  dataDir: '.e2e-data',
  admin: { username: 'e2e-admin', password: 'e2e-admin-pass' },
  viewer: { username: 'e2e-viewer', password: 'e2e-viewer-pass' },
  /**
   * Usuário do RabbitMQ criado só para os testes de conexão salva: senha única, para provar que ela
   * nunca volta nas respostas da API.
   */
  brokerUser: { username: 'flow-e2e-user', password: 'E2e-Vault-S3cret-pw' },
  /** Fila criada fora do dashboard: deve aparecer como externa e somente leitura. */
  externalQueue: 'e2e.external',
} as const;
