/**
 * Valores de argumentos como literais tipados: o broker compara tipos ao redeclarar
 * (`x-max-length` 10 como texto ≠ 10 como inteiro → PRECONDITION_FAILED), então cada
 * linguagem precisa emitir o tipo certo.
 */
export type Literal =
  | { kind: 'string'; value: string }
  | { kind: 'int'; value: number }
  | { kind: 'float'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'null' }
  | { kind: 'list'; items: Literal[] }
  | { kind: 'map'; entries: [string, Literal][] };

export function toLiteral(value: unknown): Literal {
  if (value === null || value === undefined) return { kind: 'null' };
  if (typeof value === 'string') return { kind: 'string', value };
  if (typeof value === 'boolean') return { kind: 'bool', value };
  if (typeof value === 'number') return Number.isInteger(value) ? { kind: 'int', value } : { kind: 'float', value };
  if (Array.isArray(value)) return { kind: 'list', items: value.map(toLiteral) };
  if (typeof value === 'object') return { kind: 'map', entries: Object.entries(value).map(([k, v]) => [k, toLiteral(v)]) };
  return { kind: 'string', value: String(value) };
}

export const INT32_MAX = 2_147_483_647;
export const INT32_MIN = -2_147_483_648;
export const fitsInt32 = (n: number) => n >= INT32_MIN && n <= INT32_MAX;

/** Texto entre aspas duplas com escapes no estilo C (válido em JS, Java, Go e C#). */
export function doubleQuoted(text: string): string {
  let out = '"';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x2028 || code === 0x2029) out += `\\u${code.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

/** Aspas simples (JS e Python): escapa `'` e `\`. */
export function singleQuoted(text: string): string {
  return `'${doubleQuoted(text).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
}

/** Nome de identificador em camelCase a partir do nome do recurso (ex.: "orders.dlq-1" → "ordersDlq1"). */
export function identifier(name: string, suffix: string): string {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const camel = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join('');
  const base = camel || 'resource';
  return `${/^[0-9]/.test(base) ? `_${base}` : base}${suffix}`;
}

/** Indenta todas as linhas (menos a primeira) de um bloco já renderizado. */
export const indentRest = (text: string, pad: string) => text.replaceAll('\n', `\n${pad}`);
