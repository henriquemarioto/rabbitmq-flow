export const DESTINATION_TYPES = ['queue', 'exchange'] as const;
export type DestinationType = (typeof DESTINATION_TYPES)[number];

export type BindingArguments = Record<string, string>;

export interface BindingSpec {
  source: string;
  destination: string;
  destinationType: DestinationType;
  routingKey: string;
  arguments: BindingArguments;
}

/** Binding existente: o broker o identifica pelo `propertiesKey`. */
export interface Binding extends BindingSpec {
  propertiesKey: string;
}

export type BindingRef = Pick<Binding, 'source' | 'destination' | 'destinationType' | 'propertiesKey'>;
