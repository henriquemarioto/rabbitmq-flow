import type { CSSProperties } from 'react';
import { COLORS } from '../../../model/theme';

/**
 * Regra visual do canvas: nada é desenhado em preto chapado sobre o fundo.
 * Traços e setas são coloridos com contorno preto, como as bordas dos cards.
 */
export const STROKE = { normal: 3, selected: 5 } as const;
const CASING = 4;

export function Casing({ path, width }: { path: string; width: number }) {
  return <path d={path} fill="none" stroke={COLORS.ink} strokeWidth={width + CASING} strokeLinecap="round" />;
}

/** Ponta de seta na cor do traço, com contorno. Referencie com `url(#id)`. */
export function ArrowMarker({ id, color }: { id: string; color: string }) {
  return (
    <defs>
      <marker id={id} viewBox="0 0 12 12" refX="10" refY="6" markerWidth="16" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
        <path d="M1,1 L11,6 L1,11 Z" fill={color} stroke={COLORS.ink} strokeWidth="1.6" strokeLinejoin="round" />
      </marker>
    </defs>
  );
}

export const strokeStyle = (color: string, width: number, dashed = false): CSSProperties => ({
  stroke: color,
  strokeWidth: width,
  strokeDasharray: dashed ? '8 6' : undefined,
});
