/** Converte "chave=valor" (um por linha ou separados por vírgula) em objeto. */
export function parseHeadersText(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split(/[\n,]/)) {
    const [key, ...rest] = line.split('=');
    if (key?.trim() && rest.length) headers[key.trim()] = rest.join('=').trim();
  }
  return headers;
}

export function headersToText(headers: Record<string, unknown> | undefined): string {
  return Object.entries(headers ?? {})
    .filter(([key]) => key !== 'x-match')
    .map(([key, value]) => `${key}=${String(value)}`)
    .join('\n');
}

/** Resumo para rótulos: "all: formato=pdf, area=financeiro". */
export function summarizeHeaders(args: Record<string, unknown> | undefined): string {
  const entries = Object.entries(args ?? {});
  if (!entries.length) return '';
  const match = String(args?.['x-match'] ?? 'all');
  return `${match}: ${headersToText(args).replaceAll('\n', ', ')}`;
}
