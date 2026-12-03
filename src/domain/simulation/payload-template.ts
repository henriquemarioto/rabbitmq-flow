import type { Randomness } from './randomness';

export interface TemplateContext {
  sequence: number;
  now: Date;
  random: Randomness;
}

export const TEMPLATE_VARIABLES = ['{{n}}', '{{rand}}', '{{ts}}', '{{uuid}}'] as const;

/** Substitui as variáveis do payload: {{n}} contador, {{rand}} 0-999, {{ts}} data ISO, {{uuid}}. */
export function renderPayload(template: string, ctx: TemplateContext): string {
  return template
    .replaceAll('{{n}}', String(ctx.sequence))
    .replaceAll('{{ts}}', ctx.now.toISOString())
    .replaceAll('{{rand}}', () => String(Math.floor(ctx.random.next() * 1000)))
    .replaceAll('{{uuid}}', () => ctx.random.uuid());
}
