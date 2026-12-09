export const DESTINATION_TYPES = ['queue', 'exchange'] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

/** Argumentos ao criar um binding pela interface (sempre texto). */
export type BindingArguments = Record<string, string>;

export interface BindingSpec {
  source: string;
  destination: string;
  destinationType: DestinationType;
  routingKey: string;
  arguments: BindingArguments;
}

/**
 * Binding existente: o broker o identifica pelo `propertiesKey`.
 * Os argumentos ficam com os tipos originais do broker (número, booleano...): a simulação de
 * roteamento por headers e a geração de código precisam deles. Só os rótulos da interface viram texto.
 */
export interface Binding extends Omit<BindingSpec, 'arguments'> {
  arguments: Record<string, unknown>;
  propertiesKey: string;
}

export type BindingRef = Pick<Binding, 'source' | 'destination' | 'destinationType' | 'propertiesKey'>;

/** Argumentos como texto (rótulos, exportação no formato do snapshot e formulários). */
export const stringifyArguments = (args: Record<string, unknown> | undefined): BindingArguments =>
  Object.fromEntries(Object.entries(args ?? {}).map(([key, value]) => [key, typeof value === 'string' ? value : stringifyValue(value)]));

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
