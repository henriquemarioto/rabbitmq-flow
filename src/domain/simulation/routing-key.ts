import { pickOne, type Randomness } from './randomness';

export const ROUTING_KEY_SEPARATOR = '|';

/** Uma routing key "a|b|c" sorteia uma das opções a cada publicação. */
export function pickRoutingKey(pattern: string, random: Randomness): string {
  const options = pattern.split(ROUTING_KEY_SEPARATOR).map((option) => option.trim());
  return pickOne(options, random) ?? '';
}
