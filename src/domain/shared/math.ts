export const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

/** Arredonda para uma casa decimal (formato usado nas taxas msg/s). */
export const round1 = (value: number): number => Math.round(value * 10) / 10;
