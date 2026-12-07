import type { Declarations } from './types';
import { doubleQuoted, fitsInt32, indentRest, toLiteral, type Literal } from './values';

/** amqp091-go valida os tipos da tabela: inteiros como `int32` (ou `int64` se não couberem). */
function lit(value: Literal): string {
  switch (value.kind) {
    case 'string':
      return doubleQuoted(value.value);
    case 'int':
      return fitsInt32(value.value) ? `int32(${value.value})` : `int64(${value.value})`;
    case 'float':
      return `float64(${value.value})`;
    case 'bool':
      return String(value.value);
    case 'null':
      return 'nil';
    case 'list':
      return `[]interface{}{${value.items.map(lit).join(', ')}}`;
    case 'map':
      return `amqp.Table{${value.entries.map(([k, v]) => `${doubleQuoted(k)}: ${lit(v)}`).join(', ')}}`;
  }
}

function table(entries: [string, unknown][]): string {
  if (!entries.length) return 'nil';
  return `amqp.Table{\n${entries.map(([k, v]) => `\t${doubleQuoted(k)}: ${lit(toLiteral(v))},`).join('\n')}\n}`;
}

const check = 'if err != nil {\n\treturn err\n}';

/** amqp091-go (`ch, err := conn.Channel()`). */
export function renderGo(decl: Declarations): string {
  const blocks: string[] = [];
  if (decl.queue) {
    const q = decl.queue;
    blocks.push(
      [
        '_, err = ch.QueueDeclare(',
        `\t${doubleQuoted(q.name)},`,
        `\t${q.durable}, // durable`,
        `\t${q.autoDelete}, // autoDelete`,
        `\t${q.exclusive}, // exclusive`,
        '\tfalse, // noWait',
        `\t${indentRest(table(q.arguments), '\t')},`,
        ')',
        check,
      ].join('\n'),
    );
  }
  if (decl.exchange) {
    const e = decl.exchange;
    blocks.push(
      [
        'err = ch.ExchangeDeclare(',
        `\t${doubleQuoted(e.name)},`,
        `\t${doubleQuoted(e.type)},`,
        `\t${e.durable}, // durable`,
        `\t${e.autoDelete}, // autoDelete`,
        `\t${e.internal}, // internal`,
        '\tfalse, // noWait',
        `\t${indentRest(table(e.arguments), '\t')},`,
        ')',
        check,
      ].join('\n'),
    );
  }
  for (const b of decl.bindings) {
    const args = table(b.arguments);
    blocks.push(
      b.destinationType === 'queue'
        ? `err = ch.QueueBind(${doubleQuoted(b.destination)}, ${doubleQuoted(b.routingKey)}, ${doubleQuoted(b.source)}, false, ${args})\n${check}`
        : `err = ch.ExchangeBind(${doubleQuoted(b.destination)}, ${doubleQuoted(b.routingKey)}, ${doubleQuoted(b.source)}, false, ${args})\n${check}`,
    );
  }
  const note = decl.policyNote ? `// ${decl.policyNote}\n` : '';
  return note + blocks.join('\n\n');
}
