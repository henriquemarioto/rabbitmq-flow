'use client';

import { getBezierPath, type ConnectionLineComponentProps } from '@xyflow/react';
import type { PlaygroundNode } from '../../../model/graph-types';
import { COLORS, outputColor } from '../../../model/theme';
import { ArrowMarker, Casing, STROKE, strokeStyle } from './outlined-stroke';

const MARKER_ID = 'connection-line-arrow';

/** Linha exibida enquanto o usuário arrasta uma conexão: cor da porta de origem; cinza sobre destino inválido. */
export function ConnectionLine({ fromNode, fromHandle, fromX, fromY, toX, toY, fromPosition, toPosition, connectionStatus }: ConnectionLineComponentProps<PlaygroundNode>) {
  const [path] = getBezierPath({ sourceX: fromX, sourceY: fromY, sourcePosition: fromPosition, targetX: toX, targetY: toY, targetPosition: toPosition });
  const color = connectionStatus === 'invalid' ? COLORS.gray : outputColor(fromNode.type ?? 'producer', fromHandle.id);

  return (
    <g>
      <ArrowMarker id={MARKER_ID} color={color} />
      <Casing path={path} width={STROKE.normal} />
      <path d={path} fill="none" style={strokeStyle(color, STROKE.normal, connectionStatus === 'invalid')} markerEnd={`url(#${MARKER_ID})`} />
    </g>
  );
}
