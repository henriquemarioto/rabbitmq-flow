import { isStandardExchangeType } from '@/domain/broker';
import type { Declarations } from './types';
import { doubleQuoted, fitsInt32, identifier, indentRest, toLiteral, type Literal } from './values';

/** Java: inteiros cabem em `Integer` (sufixo `L` só se passarem de 32 bits). */
function lit(value: Literal): string {
  switch (value.kind) {
    case 'string':
      return doubleQuoted(value.value);
    case 'int':
      return fitsInt32(value.value) ? String(value.value) : `${value.value}L`;
    case 'float':
      return `${value.value}d`;
    case 'bool':
      return String(value.value);
    case 'null':
      return 'null';
    case 'list':
      // `List.of` lança NullPointerException com elementos nulos; `Arrays.asList` aceita.
      return value.items.some((item) => item.kind === 'null')
        ? `java.util.Arrays.asList(${value.items.map(lit).join(', ')})`
        : `List.of(${value.items.map(lit).join(', ')})`;
    case 'map':
      return mapOf(value.entries, '');
  }
}

/**
 * Mapa Java para os argumentos. `Map.of`/`Map.entry` lançam NullPointerException com valor nulo
 * (válido no AMQP, ex.: header que só precisa existir), então nesse caso usa um `HashMap`.
 * `Map.ofEntries` aceita qualquer quantidade (o `Map.of` para em 10 pares).
 */
function mapOf(entries: readonly [string, Literal][], pad: string): string {
  if (!entries.length) return 'Map.of()';
  const sep = pad ? `\n${pad}` : ' ';
  if (entries.some(([, v]) => v.kind === 'null')) {
    const puts = entries.map(([k, v]) => `put(${doubleQuoted(k)}, ${lit(v)});`).join(sep);
    return pad ? `new java.util.HashMap<String, Object>() {{${sep}${puts}\n}}` : `new java.util.HashMap<String, Object>() {{ ${puts} }}`;
  }
  if (!pad) return `Map.ofEntries(${entries.map(([k, v]) => `Map.entry(${doubleQuoted(k)}, (Object) ${lit(v)})`).join(', ')})`;
  return `Map.ofEntries(\n${entries.map(([k, v], i) => `${pad}Map.entry(${doubleQuoted(k)}, (Object) ${lit(v)})${i < entries.length - 1 ? ',' : ''}`).join('\n')})`;
}

function argsMap(entries: [string, unknown][]): string {
  return mapOf(
    entries.map(([k, v]) => [k, toLiteral(v)]),
    '    ',
  );
}

const EXCHANGE_BUILDER = { direct: 'directExchange', fanout: 'fanoutExchange', topic: 'topicExchange', headers: 'headersExchange' } as const;
const EXCHANGE_CLASS = { direct: 'DirectExchange', fanout: 'FanoutExchange', topic: 'TopicExchange', headers: 'HeadersExchange' } as const;

/** Spring AMQP: beans declarados pelo `RabbitAdmin` na inicialização. */
export function renderJava(decl: Declarations): string {
  const blocks: string[] = [];
  if (decl.queue) {
    const q = decl.queue;
    const chain = [`QueueBuilder.${q.durable ? 'durable' : 'nonDurable'}(${doubleQuoted(q.name)})`];
    if (q.exclusive) chain.push('.exclusive()');
    if (q.autoDelete) chain.push('.autoDelete()');
    if (q.arguments.length) chain.push(`.withArguments(${indentRest(argsMap(q.arguments), '        ')})`);
    chain.push('.build()');
    blocks.push(['@Bean', `public Queue ${identifier(q.name, 'Queue')}() {`, `    return ${chain.join('\n        ')};`, '}'].join('\n'));
  }
  if (decl.exchange) {
    const e = decl.exchange;
    // Tipo de plugin: o construtor genérico do ExchangeBuilder aceita o nome do tipo.
    const standard = isStandardExchangeType(e.type) ? e.type : null;
    const builder = standard ? `ExchangeBuilder.${EXCHANGE_BUILDER[standard]}(${doubleQuoted(e.name)})` : `new ExchangeBuilder(${doubleQuoted(e.name)}, ${doubleQuoted(e.type)})`;
    const chain = [builder, `.durable(${e.durable})`];
    if (e.autoDelete) chain.push('.autoDelete()');
    if (e.internal) chain.push('.internal()');
    if (e.arguments.length) chain.push(`.withArguments(${indentRest(argsMap(e.arguments), '        ')})`);
    chain.push('.build()');
    blocks.push(['@Bean', `public ${standard ? EXCHANGE_CLASS[standard] : 'Exchange'} ${identifier(e.name, 'Exchange')}() {`, `    return ${chain.join('\n        ')};`, '}'].join('\n'));
  }
  decl.bindings.forEach((b, i) => {
    const args = b.arguments.length ? indentRest(argsMap(b.arguments), '        ') : 'Map.of()';
    const destinationType = b.destinationType === 'queue' ? 'QUEUE' : 'EXCHANGE';
    blocks.push(
      [
        '@Bean',
        `public Binding ${identifier(`${b.source} ${b.destination}`, `Binding${decl.bindings.length > 1 ? i + 1 : ''}`)}() {`,
        `    return new Binding(${doubleQuoted(b.destination)}, Binding.DestinationType.${destinationType}, ${doubleQuoted(b.source)}, ${doubleQuoted(b.routingKey)},`,
        `        ${args});`,
        '}',
      ].join('\n'),
    );
  });
  const note = decl.policyNote ? `// ${decl.policyNote}\n` : '';
  return note + blocks.join('\n\n');
}
