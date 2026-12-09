import { isStandardExchangeType } from '@/domain/broker';
import type { Declarations } from './types';
import { doubleQuoted, fitsInt32, indentRest, toLiteral, type Literal } from './values';

/** C#: `int` quando cabe em 32 bits (o tipo que o broker espera em `x-max-length` etc.), senão `long`. */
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
      return `new List<object?> { ${value.items.map(lit).join(', ')} }`;
    case 'map':
      return `new Dictionary<string, object?> { ${value.entries.map(([k, v]) => `[${doubleQuoted(k)}] = ${lit(v)}`).join(', ')} }`;
  }
}

function dictionary(entries: [string, unknown][]): string {
  if (!entries.length) return 'null';
  return `new Dictionary<string, object?>\n{\n${entries.map(([k, v]) => `    [${doubleQuoted(k)}] = ${lit(toLiteral(v))},`).join('\n')}\n}`;
}

const EXCHANGE_TYPE = { direct: 'ExchangeType.Direct', fanout: 'ExchangeType.Fanout', topic: 'ExchangeType.Topic', headers: 'ExchangeType.Headers' } as const;

/** RabbitMQ.Client 7 (`IChannel channel = await connection.CreateChannelAsync()`). */
export function renderDotnet(decl: Declarations): string {
  const blocks: string[] = [];
  if (decl.queue) {
    const q = decl.queue;
    blocks.push(
      [
        'await channel.QueueDeclareAsync(',
        `    queue: ${doubleQuoted(q.name)},`,
        `    durable: ${q.durable},`,
        `    exclusive: ${q.exclusive},`,
        `    autoDelete: ${q.autoDelete},`,
        `    arguments: ${indentRest(dictionary(q.arguments), '    ')});`,
      ].join('\n'),
    );
  }
  if (decl.exchange) {
    const e = decl.exchange;
    // O cliente .NET não declara exchanges internas (sem parâmetro `internal`): o aviso vai no código.
    // Tipos de plugin não têm constante em `ExchangeType`: vão como texto.
    blocks.push(
      [
        ...(decl.internalNote ? [`// ${decl.internalNote}`] : []),
        'await channel.ExchangeDeclareAsync(',
        `    exchange: ${doubleQuoted(e.name)},`,
        `    type: ${isStandardExchangeType(e.type) ? EXCHANGE_TYPE[e.type] : doubleQuoted(e.type)},`,
        `    durable: ${e.durable},`,
        `    autoDelete: ${e.autoDelete},`,
        `    arguments: ${indentRest(dictionary(e.arguments), '    ')});`,
      ].join('\n'),
    );
  }
  for (const b of decl.bindings) {
    const args = indentRest(dictionary(b.arguments), '    ');
    blocks.push(
      b.destinationType === 'queue'
        ? `await channel.QueueBindAsync(\n    queue: ${doubleQuoted(b.destination)},\n    exchange: ${doubleQuoted(b.source)},\n    routingKey: ${doubleQuoted(b.routingKey)},\n    arguments: ${args});`
        : `await channel.ExchangeBindAsync(\n    destination: ${doubleQuoted(b.destination)},\n    source: ${doubleQuoted(b.source)},\n    routingKey: ${doubleQuoted(b.routingKey)},\n    arguments: ${args});`,
    );
  }
  const note = decl.policyNote ? `// ${decl.policyNote}\n` : '';
  return note + blocks.join('\n\n');
}
