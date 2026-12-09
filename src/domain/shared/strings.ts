/** Contador opcional de células calculadas (testes medem o custo da busca de quase-acertos). */
export interface EditMeter {
  cells: number;
}

/**
 * Levenshtein limitado: devolve `max + 1` assim que a distância passa de `max`.
 * Calcula só a faixa diagonal de largura `2·max + 1` e para quando a linha inteira já excede o limite,
 * então o custo é O(min(|a|,|b|)·max) em vez de O(|a|·|b|): nomes longos não viram vetor de DoS.
 */
export function levenshteinWithin(a: string, b: string, max: number, meter?: EditMeter): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (!a.length || !b.length) return Math.max(a.length, b.length);
  const over = max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => (j <= max ? j : over));
  for (let i = 1; i <= a.length; i++) {
    const from = Math.max(1, i - max);
    const to = Math.min(b.length, i + max);
    const current = Array.from({ length: b.length + 1 }, () => over);
    current[0] = i <= max ? i : over;
    let rowMin = current[0];
    for (let j = from; j <= to; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min((previous[j] ?? over) + 1, (current[j - 1] ?? over) + 1, (previous[j - 1] ?? over) + cost, over);
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (meter) meter.cells += to - from + 1;
    if (rowMin > max) return over;
    previous = current;
  }
  return Math.min(previous[b.length] ?? over, over);
}
