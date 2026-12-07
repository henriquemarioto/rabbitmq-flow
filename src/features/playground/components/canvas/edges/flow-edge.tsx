'use client';

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import { cn } from '@/ui';
import type { FlowEdge as FlowEdgeType } from '../../../model/graph-types';
import { COLORS } from '../../../model/theme';
import styles from './flow-edge.module.css';
import { ArrowMarker, Casing, STROKE, strokeStyle } from './outlined-stroke';

const PARTICLE_DELAYS = [0, 0.5, 1] as const;

/** Aresta com rótulo e partículas animadas quando há tráfego. */
export function FlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<FlowEdgeType>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const color = data?.color ?? COLORS.gray;
  const width = selected ? STROKE.selected : STROKE.normal;
  const markerId = `arrow-${id}`;

  return (
    <>
      <ArrowMarker id={markerId} color={color} />
      <Casing path={path} width={width} />
      <BaseEdge id={id} path={path} markerEnd={`url(#${markerId})`} interactionWidth={20} style={strokeStyle(color, width, data?.dashed)} />
      {data?.active &&
        PARTICLE_DELAYS.map((delay) => (
          <rect key={delay} x={-5} y={-5} width={10} height={10} fill={color} stroke={COLORS.ink} strokeWidth={2}>
            <animateMotion dur="1.5s" begin={`${delay}s`} repeatCount="indefinite" path={path} rotate="auto" />
          </rect>
        ))}
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className={cn(styles.label, selected && styles.selected, data.route === 'dim' && styles.dimmed)}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, color: data.link.kind === 'deadLetter' ? '#c4161c' : undefined }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { flow: FlowEdge };
