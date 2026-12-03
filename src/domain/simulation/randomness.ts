/** Fonte de aleatoriedade injetável (facilita testes determinísticos). */
export interface Randomness {
  /** Número em [0, 1). */
  next(): number;
  uuid(): string;
}

export const pickOne = <T>(items: readonly T[], random: Randomness): T | undefined =>
  items[Math.floor(random.next() * items.length)];
