import type { Declarations } from './types';
import { indentRest, singleQuoted, toLiteral, type Literal } from './values';

/** JavaScript: números são `number` (o amqplib envia inteiros como inteiros). */
function lit(value: Literal): string {
  switch (value.kind) {
    case 'string':
      return singleQuoted(value.value);
    case 'int':
    case 'float':
      return String(value.value);
    case 'bool':
      return String(value.value);
    case 'null':
      return 'null';
    case 'list':
      return `[${value.items.map(lit).join(', ')}]`;
    case 'map':
      return value.entries.length ? `{ ${value.entries.map(([k, v]) => `${singleQuoted(k)}: ${lit(v)}`).join(', ')} }` : '{}';
  }
}

function args(entries: [string, unknown][]): string {
  if (!entries.length) return '{}';
  return `{\n${entries.map(([k, v]) => `  ${singleQuoted(k)}: ${lit(toLiteral(v))},`).join('\n')}\n}`;
}

/** amqplib (`channel` de `connection.createChannel()`). */
export function renderNode(decl: Declarations): string {
  const lines: string[] = [];
  if (decl.policyNote) lines.push(`// ${decl.policyNote}`);
  if (decl.queue) {
    const q = decl.queue;
    lines.push(
      `await channel.assertQueue(${singleQuoted(q.name)}, {`,
      `  durable: ${q.durable},`,
      `  autoDelete: ${q.autoDelete},`,
      `  exclusive: ${q.exclusive},`,
      `  arguments: ${indentRest(args(q.arguments), '  ')},`,
      '});',
    );
  }
  if (decl.exchange) {
    const e = decl.exchange;
    lines.push(
      `await channel.assertExchange(${singleQuoted(e.name)}, ${singleQuoted(e.type)}, {`,
      `  durable: ${e.durable},`,
      `  autoDelete: ${e.autoDelete},`,
      `  internal: ${e.internal},`,
      `  arguments: ${indentRest(args(e.arguments), '  ')},`,
      '});',
    );
  }
  for (const b of decl.bindings) {
    const method = b.destinationType === 'queue' ? 'bindQueue' : 'bindExchange';
    const tail = b.arguments.length ? `, ${indentRest(args(b.arguments), '')}` : '';
    lines.push(`await channel.${method}(${singleQuoted(b.destination)}, ${singleQuoted(b.source)}, ${singleQuoted(b.routingKey)}${tail});`);
  }
  return lines.join('\n');
}
