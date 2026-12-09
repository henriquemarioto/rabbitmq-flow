export const EXCHANGE_TYPES = ['direct', 'fanout', 'topic', 'headers'] as const;
export type ExchangeType = (typeof EXCHANGE_TYPES)[number];

/** Dados para declarar uma exchange. */
export interface ExchangeSpec {
  name: string;
  type: ExchangeType;
  durable: boolean;
  autoDelete: boolean;
  internal: boolean;
  alternateExchange: string | null;
}

/** Exchange como existe no broker, com taxas de tráfego. */
export interface Exchange extends ExchangeSpec {
  /**
   * Tipo original quando o broker usa um tipo de plugin (ex.: `x-delayed-message`, `x-consistent-hash`).
   * Nesse caso `type` é só uma aproximação para a interface; exportação, diff e código gerado usam este valor.
   */
  brokerType?: string;
  /** Argumentos crus do broker (ex.: `alternate-exchange`), com os tipos originais. */
  arguments: Record<string, unknown>;
  rateIn: number;
  rateOut: number;
}

export const DEFAULT_EXCHANGE_NAME = '';

/** Exchanges criadas pelo próprio broker (default e amq.*). */
export const isSystemExchange = (name: string): boolean => name === DEFAULT_EXCHANGE_NAME || name.startsWith('amq.');

/** Tipos que roteiam por routing key (pedem binding key ao conectar). */
export const usesRoutingKey = (type: ExchangeType | undefined): boolean => type === 'direct' || type === 'topic';

/** Tipo real da exchange no broker (o de plugin, quando houver). */
export const exchangeTypeName = (exchange: Pick<Exchange, 'type' | 'brokerType'>): string => exchange.brokerType ?? exchange.type;

/** Tipo de exchange que o app entende (os quatro nativos do RabbitMQ). */
export const isStandardExchangeType = (type: string): type is ExchangeType => (EXCHANGE_TYPES as readonly string[]).includes(type);
