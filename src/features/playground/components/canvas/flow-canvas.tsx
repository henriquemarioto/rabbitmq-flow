'use client';

import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  type Connection,
  type OnBeforeDelete,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import type { DragEvent, ReactNode } from 'react';
import type { NodeKind, Position } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import { EmptyState } from '@/ui';
import { playgroundApi } from '../../api/playground-api';
import { isValidConnection } from '../../model/connection-rules';
import type { FlowEdge, PlaygroundNode } from '../../model/graph-types';
import { COLORS, NODE_COLORS } from '../../model/theme';
import { PALETTE_DRAG_TYPE } from '../sidebar/palette';
import styles from './canvas.module.css';
import { ConnectionLine } from './edges/connection-line';
import { edgeTypes } from './edges/flow-edge';
import { nodeTypes } from './nodes';

export interface FlowCanvasProps {
  nodes: PlaygroundNode[];
  edges: FlowEdge[];
  onNodesChange: OnNodesChange<PlaygroundNode>;
  onEdgesChange: OnEdgesChange<FlowEdge>;
  onConnect(connection: Connection): void;
  onBeforeDelete: OnBeforeDelete<PlaygroundNode, FlowEdge>;
  onCreate(kind: NodeKind, position: Position): void;
  status: 'loading' | 'busy' | 'empty' | 'ready';
  /** Conteúdo fixo no canto superior esquerdo (ex.: resumo do broker). */
  overlay?: ReactNode;
  /** Conteúdo fixo no topo, centralizado (ex.: busca). */
  toolbar?: ReactNode;
  /** Painel fixo no canto superior direito (ex.: testador de roteamento). */
  panel?: ReactNode;
  /** Há um filtro ativo: o canvas vazio mostra outra mensagem. */
  filtered?: boolean;
  /** Somente leitura: sem conectar, apagar ou soltar itens (arrastar para organizar continua valendo). */
  readOnly?: boolean;
}

/** Superfície do React Flow: arrastar, conectar, soltar itens da paleta. */
export function FlowCanvas({ nodes, edges, onNodesChange, onEdgesChange, onConnect, onBeforeDelete, onCreate, status, overlay, toolbar, panel, filtered, readOnly = false }: FlowCanvasProps) {
  const { screenToFlowPosition } = useReactFlow();
  const { t } = useI18n();

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData(PALETTE_DRAG_TYPE) as NodeKind;
    if (!kind || readOnly) return;
    const point = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    onCreate(kind, { x: point.x - 110, y: point.y - 40 });
  };

  const saveLayout = (_: unknown, node: PlaygroundNode, dragged: PlaygroundNode[]) => {
    if (readOnly) return; // posições são compartilhadas: o servidor recusaria
    const moved = dragged.length ? dragged : [node];
    playgroundApi.saveLayout(Object.fromEntries(moved.map((n) => [n.id, n.position]))).catch(() => undefined);
  };

  return (
    <div className={styles.canvas} onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow<PlaygroundNode, FlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        connectionLineComponent={ConnectionLine}
        isValidConnection={(c) => isValidConnection(c)}
        onBeforeDelete={onBeforeDelete}
        onNodeDragStop={saveLayout}
        nodesConnectable={!readOnly}
        deleteKeyCode={readOnly ? null : ['Delete', 'Backspace']}
        defaultViewport={{ x: 40, y: 40, zoom: 0.85 }}
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={2} color="#d9ccb4" />
        {overlay && <Panel position="top-left">{overlay}</Panel>}
        {toolbar && <Panel position="top-center">{toolbar}</Panel>}
        {panel && <Panel position="top-right">{panel}</Panel>}
        <Controls showInteractive={false} />
        <MiniMap<PlaygroundNode>
          pannable
          zoomable
          nodeColor={(n) => NODE_COLORS[n.type]}
          nodeStrokeColor={COLORS.ink}
          nodeStrokeWidth={6}
          maskColor="rgba(255, 246, 229, 0.7)"
        />
      </ReactFlow>
      {status === 'empty' && (
        <div className={styles.overlay}>
          <div className={styles.overlayCard}>
            {filtered ? (
              <EmptyState title={t('canvas.noMatchTitle')}>{t('canvas.noMatchMessage')}</EmptyState>
            ) : (
              <EmptyState title={t('canvas.emptyTitle')}>{t('canvas.emptyMessage')}</EmptyState>
            )}
          </div>
        </div>
      )}
      {status === 'busy' && (
        <div className={styles.overlay}>
          <div className={styles.overlayCard}>
            <EmptyState title={t('canvas.building')} />
          </div>
        </div>
      )}
    </div>
  );
}
