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
      return `List.of(${value.items.map(lit).join(', ')})`;
    case 'map':
      return `Map.of(${value.entries.map(([k, v]) => `${doubleQuoted(k)}, ${lit(v)}`).join(', ')})`;
  }
}

/** `Map.ofEntries` aceita qualquer quantidade (o `Map.of` para em 10 pares). */
function argsMap(entries: [string, unknown][]): string {
  return `Map.ofEntries(\n${entries.map(([k, v], i) => `    Map.entry(${doubleQuoted(k)}, (Object) ${lit(toLiteral(v))})${i < entries.length - 1 ? ',' : ''}`).join('\n')})`;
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
    const chain = [`ExchangeBuilder.${EXCHANGE_BUILDER[e.type]}(${doubleQuoted(e.name)})`, `.durable(${e.durable})`];
    if (e.autoDelete) chain.push('.autoDelete()');
    if (e.internal) chain.push('.internal()');
    if (e.arguments.length) chain.push(`.withArguments(${indentRest(argsMap(e.arguments), '        ')})`);
    chain.push('.build()');
    blocks.push(['@Bean', `public ${EXCHANGE_CLASS[e.type]} ${identifier(e.name, 'Exchange')}() {`, `    return ${chain.join('\n        ')};`, '}'].join('\n'));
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
