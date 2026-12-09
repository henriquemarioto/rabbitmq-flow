'use client';

import { ReactFlowProvider, useReactFlow, type OnBeforeDelete } from '@xyflow/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { setConnectionErrorListener, setViewedConnection } from '@/shared/api/http-client';
import type { AppEvent, Topology } from '@/shared/contracts';
import { useI18n } from '@/i18n/react';
import { cn, ToastProvider, useToast } from '@/ui';
import { AccessContext } from '../commands/access-context';
import { CommandsContext } from '../commands/commands-context';
import { ToolsContext, type PlaygroundTools } from '../commands/tools-context';
import type { CommandDeps, PlaygroundCommands } from '../commands/types';
import { useConnectionCommand } from '../commands/use-connection-command';
import { useCreationCommand } from '../commands/use-creation-commands';
import { useEntityCommands } from '../commands/use-entity-commands';
import { useMessageCommands } from '../commands/use-message-commands';
import { useRemovalCommands } from '../commands/use-removal-commands';
import { useScenarioCommands } from '../commands/use-scenario-commands';
import { useDefinitionsDownload, useImportCommand } from '../commands/use-transfer-commands';
import { playgroundApi } from '../api/playground-api';
import { useAlertNotifications } from '../hooks/use-alert-notifications';
import { useCommandRunner } from '../hooks/use-command-runner';
import { useModHotkey } from '../hooks/use-hotkey';
import { useEventFeed } from '../hooks/use-event-feed';
import { usePlaygroundGraph } from '../hooks/use-playground-graph';
import { useViewFilter } from '../hooks/use-view-filter';
import { useRoutingTester } from '../hooks/use-routing-tester';
import { useScenarios } from '../hooks/use-scenarios';
import { useViewedConnection } from '../hooks/use-viewed-connection';
import { buildAccess } from '../model/access';
import { collectAlerts } from '../model/alerts';
import { buildPaletteItems, type PaletteItem } from '../model/command-palette';
import type { FlowEdge, PlaygroundNode } from '../model/graph-types';
import { applyEdgeHighlight, applyNodeHighlight } from '../model/routing-highlight';
import { getSelection } from '../model/selection';
import { filterQuery, isFiltering } from '../model/view-filter';
import { BrokerStats } from './canvas/broker-stats';
import { CommandPalette } from './command-palette/command-palette';
import { FilterBar } from './canvas/filter-bar';
import { FlowCanvas } from './canvas/flow-canvas';
import { DialogProvider } from './dialogs/dialog-provider';
import { EventLog } from './event-log/event-log';
import { Inspector } from './inspector/inspector';
import { RoutingTesterPanel } from './routing/routing-tester-panel';
import styles from './playground.module.css';
import { Sidebar } from './sidebar/sidebar';
import { DiffDialog } from './diff/diff-dialog';
import { HealthPanel } from './health/health-panel';
import type { ToolItem } from './top-bar/tools-menu';
import { TopBar } from './top-bar/top-bar';

/** Margens do enquadramento: o resumo do broker (canto superior esquerdo) e a busca (topo) não cobrem nós. */
const FIT_VIEW = { padding: { top: '130px', left: '220px', right: '40px', bottom: '40px' }, duration: 400, maxZoom: 1 } as const;

/**
 * Ponto de entrada da feature (rota `/canvas`): provê toasts, diálogos e o contexto do React Flow.
 * Sem conexão ativa, volta para a tela de conexões. Quando a conexão ou o vhost muda, a área de
 * trabalho é remontada do zero (canvas, log de eventos e cursores recomeçam para a conexão nova).
 */
export function Playground() {
  const router = useRouter();
  const [generation, setGeneration] = useState(0);
  // Troca feita fora desta tela (outra aba, edição da conexão): a tela nova avisa para qual conexão foi.
  const announce = useRef(false);
  const remount = useCallback((announceNext: boolean) => {
    announce.current = announceNext;
    setGeneration((n) => n + 1);
  }, []);
  const consumeAnnouncement = useCallback(() => {
    const pending = announce.current;
    announce.current = false;
    return pending;
  }, []);

  useEffect(() => {
    setConnectionErrorListener((code) => (code === 'NO_CONNECTION' ? router.replace('/') : remount(true)));
    return () => {
      setConnectionErrorListener(null);
      setViewedConnection(null);
    };
  }, [router, remount]);

  return (
    <ToastProvider>
      <DialogProvider>
        <ReactFlowProvider>
          <Workspace key={generation} onConnectionChanged={remount} consumeAnnouncement={consumeAnnouncement} />
        </ReactFlowProvider>
      </DialogProvider>
    </ToastProvider>
  );
}

interface WorkspaceProps {
  /** Remonta a área de trabalho; `announce` mostra para qual conexão a tela foi. */
  onConnectionChanged(announce: boolean): void;
  /** `true` uma única vez depois de uma troca externa de conexão. */
  consumeAnnouncement(): boolean;
}

function Workspace({ onConnectionChanged, consumeAnnouncement }: WorkspaceProps) {
  const view = useViewFilter();
  const graph = usePlaygroundGraph(view.applied);
  const { topology } = graph;
  const notify = useToast();
  const { f, t, locale, setLocale } = useI18n();
  const router = useRouter();
  const changedElsewhere = useCallback(() => onConnectionChanged(true), [onConnectionChanged]);
  // Escritas recusadas por troca de conexão remontam a tela: o aviso diz em qual broker ela está agora,
  // com destaque quando é produção.
  const announceConnection = useCallback(
    (bound: Topology) => {
      if (!consumeAnnouncement()) return;
      const { name, environment } = bound.settings.connection;
      const text = t('connection.nowViewing', { name, environment: t(`environment.${environment}`), vhost: bound.settings.vhost });
      notify(text, environment === 'prod' ? 'error' : 'info');
    },
    [consumeAnnouncement, notify, t],
  );
  useViewedConnection(topology, changedElsewhere, announceConnection);
  const access = useMemo(() => buildAccess(topology, f), [topology, f]);
  const { fitView, getNode, getNodes } = useReactFlow<PlaygroundNode, FlowEdge>();

  // ------------------------------------------------------------------ comandos
  const run = useCommandRunner(graph.refresh);
  const getPosition = useCallback((id: string) => getNode(id)?.position, [getNode]);
  const deps = useMemo<CommandDeps>(() => ({ topology, run, getPosition }), [topology, run, getPosition]);
  const fit = useCallback(() => void fitView(FIT_VIEW), [fitView]);

  const entityCommands = useEntityCommands(deps);
  const removalCommands = useRemovalCommands(deps);
  const messageCommands = useMessageCommands(deps);
  const commands = useMemo<PlaygroundCommands>(
    () => ({ ...entityCommands, ...removalCommands, message: messageCommands }),
    [entityCommands, removalCommands, messageCommands],
  );
  const createNode = useCreationCommand(deps);
  const connect = useConnectionCommand(deps);
  const importTopology = useImportCommand(deps);
  const snapshotLayout = useCallback(() => Object.fromEntries(getNodes().map((n) => [n.id, n.position])), [getNodes]);
  const { busy, loadScenario, resetAll } = useScenarioCommands({ ...deps, clearGraph: graph.clear, fitView: fit, snapshotLayout });

  // ------------------------------------------------------------------ dados auxiliares
  const scenarios = useScenarios();
  const notifyError = useCallback((event: AppEvent) => notify(`${event.source}: ${f(event.message)}`, 'error'), [notify, f]);
  const feed = useEventFeed(notifyError);

  // Enquadra o canvas na primeira vez que houver nós.
  const didInitialFit = useRef(false);
  useEffect(() => {
    if (didInitialFit.current || graph.nodes.length === 0) return;
    didInitialFit.current = true;
    setTimeout(fit, 150);
  }, [graph.nodes.length, fit]);

  // O estado vem do servidor: a remoção local é cancelada e o próximo refresh reflete o resultado.
  // As confirmações (inclusive digitar o nome de filas/exchanges) ficam nos comandos de remoção.
  const onBeforeDelete = useCallback<OnBeforeDelete<PlaygroundNode, FlowEdge>>(
    async ({ nodes, edges }) => {
      if (nodes.length) await commands.removeNodes(nodes);
      const removed = new Set(nodes.map((n) => n.id));
      await commands.removeEdges(edges.filter((e) => !removed.has(e.source) && !removed.has(e.target)));
      return false;
    },
    [commands],
  );

  const alerts = useMemo(() => collectAlerts(graph.nodes), [graph.nodes]);
  const { select } = graph;
  const focusNode = useCallback(
    (id: string) => {
      select(id);
      void fitView({ nodes: [{ id }], padding: 0.6, duration: 400, maxZoom: 1.1 });
    },
    [select, fitView],
  );

  // ------------------------------------------------------------------ ferramentas
  const routing = useRoutingTester();
  const showRouting = routing.show;
  const [healthOpen, setHealthOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  // Saúde, diff e definitions.json são só para administradores (o servidor também recusa leitores).
  // Sem topologia carregada ainda não se sabe o papel: nada de liberar ações de administrador.
  const isAdmin = topology?.session.role === 'admin';
  const downloadDefinitions = useDefinitionsDownload();
  const tools = useMemo<PlaygroundTools>(
    () => ({
      openRoutingTester: showRouting,
      openHealth: () => isAdmin && setHealthOpen(true),
      openDiff: () => isAdmin && setDiffOpen(true),
    }),
    [showRouting, isAdmin],
  );
  const toolItems = useMemo<ToolItem[]>(() => {
    const adminHint = (hint: string) => (isAdmin ? hint : t('topbar.adminOnly'));
    return [
      { key: 'health', label: t('topbar.health'), hint: adminHint(t('topbar.healthHint')), disabled: !isAdmin, onSelect: () => setHealthOpen(true) },
      { key: 'routing', label: t('routing.title'), hint: t('routing.subtitle'), onSelect: () => showRouting() },
      { key: 'diff', label: t('topbar.diff'), hint: adminHint(t('topbar.diffHint')), disabled: !isAdmin, onSelect: () => setDiffOpen(true) },
      {
        key: 'definitions',
        label: t('topbar.exportDefinitions'),
        hint: adminHint(t('topbar.exportDefinitionsHint')),
        disabled: !isAdmin,
        onSelect: () => void downloadDefinitions(),
      },
    ];
  }, [t, showRouting, isAdmin, downloadDefinitions]);
  // ------------------------------------------------------------------ notificações e paleta
  const notifications = useAlertNotifications(alerts, topology !== null, topology?.settings.connection.name ?? '');
  const { status: notifyStatus, enable: enableNotify, disable: disableNotify } = notifications;
  const toggleNotifications = useCallback(() => {
    if (notifyStatus === 'on') return disableNotify();
    void enableNotify().then((next) => {
      if (next === 'on') notify(t('notify.enabled'), 'ok');
      else if (next === 'denied') notify(t('notify.denied'), 'error');
      else if (next === 'unsupported') notify(t('notify.unsupported'), 'error');
    });
  }, [notifyStatus, enableNotify, disableNotify, notify, t]);

  const [paletteOpen, setPaletteOpen] = useState(false);
  useModHotkey('k', () => topology && setPaletteOpen((open) => !open));
  // Só o que o canvas mostra (já recortado por VISIBLE_RESOURCES e pelo limite do canvas).
  const paletteItems = useMemo(
    () =>
      buildPaletteItems({
        queues: graph.nodes.flatMap((n) => (n.type === 'queue' ? [n.data.queue.name] : [])),
        exchanges: graph.nodes.flatMap((n) => (n.type === 'exchange' ? [n.data.exchange.name] : [])),
        isAdmin,
        t,
      }),
    [graph.nodes, isAdmin, t],
  );
  const runPaletteItem = useCallback(
    ({ action }: PaletteItem) => {
      if (action.type === 'focus') focusNode(action.nodeId);
      else if (action.type === 'home') router.push('/');
      else if (action.type === 'health') tools.openHealth();
      else if (action.type === 'diff') tools.openDiff();
      else if (action.type === 'routing') showRouting();
      else if (action.type === 'language') setLocale(locale === 'en' ? 'pt' : 'en');
      else fit();
    },
    [focusNode, router, tools, showRouting, setLocale, locale, fit],
  );

  const nodes = useMemo(() => applyNodeHighlight(graph.nodes, routing.highlight), [graph.nodes, routing.highlight]);
  const edges = useMemo(() => applyEdgeHighlight(graph.edges, routing.highlight), [graph.edges, routing.highlight]);

  const selection = getSelection(graph.nodes, graph.edges);
  const status = busy ? 'busy' : !topology ? 'loading' : graph.nodes.length === 0 ? 'empty' : 'ready';

  return (
    <AccessContext.Provider value={access}>
    <CommandsContext.Provider value={commands}>
    <ToolsContext.Provider value={tools}>
      <div className={cn(styles.app, selection && styles.withInspector)}>
        <div className={styles.top}>
          <TopBar
            topology={topology}
            online={graph.online}
            busy={busy}
            readOnly={access.readOnly}
            onFitView={fit}
            onVhostSwitched={(vhost, connection) => {
              setViewedConnection({ id: connection.id, vhost, epoch: connection.epoch });
              onConnectionChanged(false);
            }}
            alerts={alerts}
            onFocusNode={focusNode}
            exportHref={playgroundApi.exportUrl(filterQuery(view.applied))}
            onImport={(file) => void importTopology(file)}
            tools={toolItems}
            notifications={{ status: notifyStatus, onToggle: toggleNotifications }}
            onOpenPalette={() => setPaletteOpen(true)}
          />
        </div>
        <div className={styles.side}>
          <Sidebar
            scenarios={scenarios}
            busy={busy}
            readOnly={access.readOnly}
            onCreate={(kind) => void createNode(kind)}
            onLoadScenario={(s) => void loadScenario(s.key, f(s.title))}
            onReset={() => void resetAll()}
          />
        </div>
        <main className={styles.canvas}>
          <FlowCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={graph.onNodesChange}
            onEdgesChange={graph.onEdgesChange}
            onConnect={(c) => void connect(c)}
            onBeforeDelete={onBeforeDelete}
            onCreate={(kind, position) => void createNode(kind, position)}
            status={status}
            overlay={topology && <BrokerStats topology={topology} />}
            toolbar={topology && <FilterBar filter={view.filter} onChange={view.setFilter} topology={topology} />}
            panel={
              topology &&
              routing.open && (
                <RoutingTesterPanel
                  // Pedido novo com outra exchange (ex.: pelo inspector) reinicia o formulário.
                  key={routing.preset?.at ?? 0}
                  topology={topology}
                  state={routing.state}
                  preset={routing.preset}
                  onTest={(input) => void routing.test(input)}
                  onClear={routing.clear}
                  onClose={routing.close}
                  onFocusNode={focusNode}
                />
              )
            }
            filtered={isFiltering(view.applied)}
            readOnly={!!access.readOnly}
          />
        </main>
        {selection && (
          <div className={styles.inspector}>
            <Inspector selection={selection} topology={topology} />
          </div>
        )}
        <div className={styles.log}>
          <EventLog events={feed.events} onClear={feed.clear} />
        </div>
      </div>
      {paletteOpen && <CommandPalette items={paletteItems} onRun={runPaletteItem} onClose={() => setPaletteOpen(false)} />}
      {healthOpen && <HealthPanel onClose={() => setHealthOpen(false)} />}
      {diffOpen && topology && (
        <DiffDialog active={{ id: topology.settings.connection.id, vhost: topology.settings.vhost }} onClose={() => setDiffOpen(false)} />
      )}
    </ToolsContext.Provider>
    </CommandsContext.Provider>
    </AccessContext.Provider>
  );
}
