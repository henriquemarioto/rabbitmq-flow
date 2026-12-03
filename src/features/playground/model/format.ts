/** 1234 → "1.2k". */
export const compact = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export const perSecond = (rate: number): string => `${rate}/s`;
