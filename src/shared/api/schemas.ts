/** Schemas de entrada da API, compartilhados: o servidor valida com eles e o cliente usa seus tipos. */
import { z } from 'zod';
import { DESTINATION_TYPES, EXCHANGE_TYPES, MOVE_LIMIT, QUEUE_OVERFLOW_POLICIES, QUEUE_TYPES, SNAPSHOT_FORMAT, SNAPSHOT_VERSION, type QueueSpec } from '@/domain/broker';
import { parsePatternList } from '@/domain/access';
import { AMQP_SCHEMES, CONNECTION_ID_PATTERN, ENVIRONMENTS } from '@/domain/connections';
import { NODE_KINDS } from '@/domain/layout';
import { FAIL_ACTIONS, PRODUCER_TARGET_TYPES } from '@/domain/simulation';

const blankToNull = (v: unknown) => (v === '' || v === undefined || v === null ? null : v);
/** Campo opcional: vazio/ausente vira `null`; o valor é convertido pelo schema dado (ex.: string → número). */
const nullable = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullable()).default(null);
/** Igual a `nullable`, mas ausente continua ausente (necessário em PATCH: não sobrescrever o que não veio). */
const patchable = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullable()).optional();

/** Mensagens de validação próprias são chaves de tradução (traduzidas em `route-handler`). */
const resourceName = z.string().trim().min(1, 'validation.nameRequired').max(255);
const optionalName = nullable(z.string().trim());
const optionalCount = nullable(z.coerce.number().int().nonnegative());
const priorityValue = z.coerce.number().int().min(0).max(255);
const priority = nullable(priorityValue);
const headers = z.record(z.string(), z.coerce.string());
const publishCount = z.coerce.number().int().min(1).max(1000).default(1);

// ------------------------------------------------------------------ broker

export const exchangeSpecSchema = z.object({
  name: resourceName,
  type: z.enum(EXCHANGE_TYPES).default('direct'),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  internal: z.boolean().default(false),
  alternateExchange: optionalName,
});

export const deadLetterSchema = z.object({
  exchange: resourceName,
  routingKey: optionalName,
});

export const createQueueSchema = z
  .object({
    name: resourceName,
    type: z.enum(QUEUE_TYPES).default('classic'),
    durable: z.boolean().default(true),
    autoDelete: z.boolean().default(false),
    messageTtl: optionalCount,
    maxLength: optionalCount,
    overflow: nullable(z.enum(QUEUE_OVERFLOW_POLICIES)),
    maxPriority: priority,
    deliveryLimit: optionalCount,
    singleActiveConsumer: z.boolean().default(false),
    expires: nullable(z.coerce.number().int().positive()),
    deadLetterExchange: optionalName,
    deadLetterRoutingKey: optionalName,
    /** Cria <fila>.dlx + <fila>.dlq automaticamente. */
    autoDlq: z.boolean().default(false),
  })
  .transform(({ deadLetterExchange, deadLetterRoutingKey, autoDlq, ...spec }) => ({
    spec: {
      ...spec,
      deadLetter: deadLetterExchange ? { exchange: deadLetterExchange, routingKey: deadLetterRoutingKey } : null,
    } satisfies QueueSpec,
    withDeadLetterQueue: autoDlq && !deadLetterExchange,
  }));

export const bindingSpecSchema = z.object({
  source: resourceName,
  destination: resourceName,
  destinationType: z.enum(DESTINATION_TYPES).default('queue'),
  routingKey: z.string().default(''),
  arguments: headers.default({}),
});

export const bindingRefSchema = z.object({
  source: resourceName,
  destination: resourceName,
  destinationType: z.enum(DESTINATION_TYPES).default('queue'),
  propertiesKey: z.string(),
});

const messageFields = {
  payload: z.string().default(''),
  headers: headers.default({}),
  persistent: z.boolean().default(true),
  priority,
  expiration: optionalCount,
  count: publishCount,
};

export const publishToExchangeSchema = z.object({ routingKey: z.string().default(''), ...messageFields });
export const publishToQueueSchema = z.object(messageFields);

// ------------------------------------------------------------------ simulação

const producerTarget = z.object({ type: z.enum(PRODUCER_TARGET_TYPES), name: resourceName }).nullable();

export const producerSettingsSchema = z.object({
  name: z.string().trim().min(1, 'validation.nameRequired').max(100),
  target: producerTarget,
  routingKey: z.string(),
  payload: z.string(),
  headers,
  persistent: z.boolean(),
  priority: patchable(priorityValue),
  expiration: patchable(z.coerce.number().int().nonnegative()),
  rate: z.coerce.number().positive(),
});
export const producerCreateSchema = producerSettingsSchema.partial().extend({ name: producerSettingsSchema.shape.name });
export const producerPatchSchema = producerSettingsSchema.partial();

export const burstSchema = z.object({ count: publishCount });

export const consumerSettingsSchema = z.object({
  name: z.string().trim().min(1, 'validation.nameRequired').max(100),
  queue: patchable(z.string().trim()),
  prefetch: z.coerce.number().int().min(0).max(1000),
  processingMs: z.coerce.number().int().min(0).max(600_000),
  autoAck: z.boolean(),
  failRate: z.coerce.number().min(0).max(100),
  failAction: z.enum(FAIL_ACTIONS),
});
export const consumerCreateSchema = consumerSettingsSchema.partial().extend({ name: consumerSettingsSchema.shape.name });
export const consumerPatchSchema = consumerSettingsSchema.partial();

// ------------------------------------------------------------------ layout / queries

const nodeIdPattern = new RegExp(`^(${NODE_KINDS.join('|')}):.+$`);
export const layoutSchema = z.record(z.string().regex(nodeIdPattern), z.object({ x: z.number(), y: z.number() }));

export const eventsQuerySchema = z.object({ after: z.coerce.number().int().min(0).default(0) });
/** Espiar lê no máximo 100 mensagens por vez (cada uma é um get + requeue no broker). */
export const peekQuerySchema = z.object({ count: z.coerce.number().int().min(1).max(100).default(10) });
/** Operações destrutivas (apagar, purge) exigem repetir o nome do recurso. */
export const confirmQuerySchema = z.object({ confirm: z.string().optional() });

export const moveMessagesSchema = z
  .object({
    target: z.enum(['original', 'queue']).default('original'),
    queue: z.string().trim().optional(),
    max: z.coerce.number().int().min(MOVE_LIMIT.min).max(MOVE_LIMIT.max).default(100),
  })
  .refine((v) => v.target !== 'queue' || !!v.queue, { message: 'validation.nameRequired', path: ['queue'] });
export const topologyQuerySchema = z.object({
  system: z.enum(['0', '1']).default('0'),
  /** Busca: termos separados por vírgula (glob com `*`/`?` ou trecho do nome). */
  filter: z.string().max(500).default(''),
  scope: z.enum(['all', 'managed']).default('all'),
  clients: z.enum(['0', '1']).default('1'),
});

export const MAX_ROUTING_HEADERS = 50;
const routingHeaderValue = z.union([z.string().max(1024), z.number().finite(), z.boolean()]);
/** Headers do teste de roteamento: JSON na query string, com limites de tamanho e de quantidade. */
const routingHeaders = z
  .string()
  .max(4096)
  .default('{}')
  .transform((text, ctx) => {
    try {
      return JSON.parse(text || '{}') as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: 'validation.headersJson' });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .record(z.string().max(255), routingHeaderValue, { error: 'validation.headersJson' })
      .refine((h) => Object.keys(h).length <= MAX_ROUTING_HEADERS, 'validation.headersTooMany'),
  );

/** Testar roteamento é só leitura: nada é publicado. */
export const routingQuerySchema = z.object({
  exchange: z.string().max(255).default(''),
  routingKey: z.string().max(255).default(''),
  headers: routingHeaders,
});

// ------------------------------------------------------------------ exportar / importar

const position = z.object({ x: z.number().finite(), y: z.number().finite() });
const positions = z.record(z.string(), position).default({});

const queueSpecSchema = z.object({
  name: resourceName,
  type: z.enum(QUEUE_TYPES).default('classic'),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  messageTtl: optionalCount,
  maxLength: optionalCount,
  overflow: nullable(z.enum(QUEUE_OVERFLOW_POLICIES)),
  maxPriority: priority,
  deliveryLimit: optionalCount,
  singleActiveConsumer: z.boolean().default(false),
  expires: nullable(z.coerce.number().int().positive()),
  deadLetter: deadLetterSchema.nullable().default(null),
}) satisfies z.ZodType<QueueSpec, unknown>;

/** Arquivo gerado por `GET /api/topology/export`. Limites protegem o servidor de arquivos gigantes. */
export const snapshotSchema = z.object({
  format: z.literal(SNAPSHOT_FORMAT),
  version: z.literal(SNAPSHOT_VERSION),
  exportedAt: z.string().default(''),
  vhost: z.string().default(''),
  exchanges: z.array(exchangeSpecSchema).max(5000).default([]),
  queues: z.array(queueSpecSchema).max(5000).default([]),
  bindings: z.array(bindingSpecSchema).max(20_000).default([]),
  producers: z
    .array(producerSettingsSchema.extend({ priority, expiration: optionalCount, rate: z.coerce.number().positive().default(1) }))
    .max(500)
    .default([]),
  consumers: z.array(consumerSettingsSchema.extend({ queue: optionalName })).max(500).default([]),
  layout: z.object({ exchanges: positions, queues: positions, producers: positions, consumers: positions }).default({ exchanges: {}, queues: {}, producers: {}, consumers: {} }),
});

export const exportQuerySchema = z.object({ filter: z.string().max(500).default(''), scope: z.enum(['all', 'managed']).default('all') });

// ------------------------------------------------------------------ conexões

/** Id de conexão: vira nome de diretório (`DATA_DIR/state/<id>`), então só caracteres seguros. */
export const connectionIdSchema = z.string().regex(CONNECTION_ID_PATTERN, 'validation.connectionId');
export const connectionIdParam = z.object({ id: connectionIdSchema });

export const MAX_PROTECTED_PATTERNS = 50;
const pem = z
  .string()
  .max(65_536)
  .refine((v) => v.includes('-----BEGIN CERTIFICATE-----'), 'validation.pem');
/** Só nome de host ou IP (IPv6 entre colchetes): nada de `@`, `/`, `?`, `#` ou porta embutida. */
const host = z
  .string()
  .trim()
  .min(1, 'validation.host')
  .max(253)
  .regex(/^[A-Za-z0-9.-]+$|^\[[0-9A-Fa-f:.]+\]$/, 'validation.host');
const port = z.coerce.number().int().min(1).max(65_535);
const vhost = z.string().min(1).max(255);
/** Base da Management API: http(s), sem credenciais, query nem fragmento (a senha vai só no header). */
const managementUrl = z
  .url({ protocol: /^https?$/, error: 'validation.managementUrl' })
  .max(2048)
  .refine((u) => {
    const url = new URL(u);
    return !url.username && !url.password;
  }, 'validation.urlCredentials')
  .refine((u) => {
    const url = new URL(u);
    return !url.search && !url.hash && !u.includes('?') && !u.includes('#');
  }, 'validation.managementUrl')
  .transform((u) => u.replace(/\/+$/, ''));
const patternList = z
  .string()
  .max(2000)
  .transform(parsePatternList)
  .refine((list) => list.length <= MAX_PROTECTED_PATTERNS && list.every((p) => p.length <= 255), 'validation.patterns');
const connectionName = z.string().trim().min(1, 'validation.nameRequired').max(100);
const username = z.string().min(1).max(255);
const password = z.string().min(1).max(1024);

export const connectionCreateSchema = z.object({
  name: connectionName,
  scheme: z.enum(AMQP_SCHEMES).default('amqp'),
  host,
  port,
  vhost: vhost.default('/'),
  username,
  password,
  managementUrl,
  environment: z.enum(ENVIRONMENTS).default('dev'),
  // Ausentes: padrões do ambiente (produção começa em modo leitura).
  readOnly: z.boolean().optional(),
  allowUnmanagedWrites: z.boolean().optional(),
  protectedPatterns: patternList.optional(),
  tls: z
    .object({ caPem: nullable(pem), skipVerify: z.boolean().default(false) })
    .default({ caPem: null, skipVerify: false }),
});

/** PATCH: ausente mantém o valor salvo; `password` ausente mantém a senha; `tls.caPem: null` remove a CA. */
export const connectionPatchSchema = z.object({
  name: connectionName.optional(),
  scheme: z.enum(AMQP_SCHEMES).optional(),
  host: host.optional(),
  port: port.optional(),
  vhost: vhost.optional(),
  username: username.optional(),
  password: password.optional(),
  managementUrl: managementUrl.optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  readOnly: z.boolean().optional(),
  allowUnmanagedWrites: z.boolean().optional(),
  protectedPatterns: patternList.optional(),
  tls: z.object({ caPem: patchable(pem), skipVerify: z.boolean().optional() }).optional(),
});

/** Testar ou listar vhosts: campos do formulário, opcionalmente sobre uma conexão salva (`id`). */
export const connectionTestSchema = connectionPatchSchema.extend({ id: connectionIdSchema.optional() });

export const activateSchema = z.object({ vhost: vhost.optional() });

/** Diff de ambientes: outra conexão salva e, opcionalmente, outro vhost dela. */
export const diffQuerySchema = z.object({ with: connectionIdSchema, vhost: vhost.optional() });

// ------------------------------------------------------------------ tipos de entrada (lado cliente)

export type ExchangeInput = z.input<typeof exchangeSpecSchema>;
export type CreateQueueInput = z.input<typeof createQueueSchema>;
export type DeadLetterInput = z.input<typeof deadLetterSchema>;
export type BindingInput = z.input<typeof bindingSpecSchema>;
export type BindingRefInput = z.input<typeof bindingRefSchema>;
export type PublishToExchangeInput = z.input<typeof publishToExchangeSchema>;
export type PublishToQueueInput = z.input<typeof publishToQueueSchema>;
export type ProducerCreateInput = z.input<typeof producerCreateSchema>;
export type ProducerPatchInput = z.input<typeof producerPatchSchema>;
export type ConsumerCreateInput = z.input<typeof consumerCreateSchema>;
export type ConsumerPatchInput = z.input<typeof consumerPatchSchema>;
export type MoveMessagesInput = z.input<typeof moveMessagesSchema>;
export type RoutingQueryInput = z.input<typeof routingQuerySchema>;
export type ConnectionCreateInput = z.input<typeof connectionCreateSchema>;
export type ConnectionPatchInput = z.input<typeof connectionPatchSchema>;
export type ConnectionTestInput = z.input<typeof connectionTestSchema>;
export type ActivateInput = z.input<typeof activateSchema>;
export type DiffQueryInput = z.input<typeof diffQuerySchema>;
/** Formas já validadas (lado servidor). */
export type ConnectionCreate = z.output<typeof connectionCreateSchema>;
export type ConnectionPatch = z.output<typeof connectionPatchSchema>;
export type ConnectionTest = z.output<typeof connectionTestSchema>;
