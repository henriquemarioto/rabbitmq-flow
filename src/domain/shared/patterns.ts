/** Converte um glob (`*` e `?`) em RegExp ancorada. */
export function globToRegExp(pattern: string, flags = ''): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, flags);
}

/** `true` se o nome casa com algum dos globs. */
export const matchesAnyGlob = (patterns: readonly string[], name: string): boolean => patterns.some((p) => globToRegExp(p).test(name));

/** Lista separada por vírgula/quebra de linha → padrões não vazios. */
export function parsePatternList(raw: string | undefined | null): string[] {
  return (raw ?? '')
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Busca digitada pelo usuário: termos separados por vírgula, sem diferenciar maiúsculas.
 * Termos com `*`/`?` são globs (nome inteiro); os demais casam como trecho do nome.
 */
export function searchMatcher(terms: readonly string[]): (name: string) => boolean {
  const tests = terms.map((term) =>
    /[*?]/.test(term) ? (name: string) => globToRegExp(term, 'i').test(name) : (name: string) => name.toLowerCase().includes(term.toLowerCase()),
  );
  return (name) => tests.some((test) => test(name));
}
