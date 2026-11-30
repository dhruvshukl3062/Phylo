"use client";

import {
  Background, BaseEdge, Handle, MarkerType, Position, ReactFlow, getBezierPath, getViewportForBounds, useReactFlow, useViewport,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from "@xyflow/react";
import { Box, Check, ChevronRight, CircleDashed, Crosshair, FlaskConical, Layers3, LoaderCircle, Minus, Plus, TriangleAlert, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import "@xyflow/react/dist/style.css";
import type { EngineeringCommit } from "../../types";

import {
  NODE_HEIGHT, NODE_WIDTH, edgeId, focusTopologyKey, getPropagation, getTestDisplay, graphBounds, isSubsystem,
  latestCommit, layoutTopology, neighborsOf, topologyKey, type TestDisplayStatus,
} from "./graph-model";
import { useNodeSelection, type VisualizationProps } from "./interaction";
import { usePropagationTimeline } from "./use-propagation";
import styles from "./visualization.module.css";

const statusDetails = {
  valid: { label: "Valid", Icon: Check },
  stale: { label: "Stale", Icon: TriangleAlert },
  failed: { label: "Failed", Icon: X },
  pending: { label: "Pending", Icon: CircleDashed },
  running: { label: "Running", Icon: LoaderCircle },
} satisfies Record<TestDisplayStatus, { label: string; Icon: typeof Check }>;

const scopes = [
  { id: "all", label: "Overview" }, { id: "impact", label: "Impact" }, { id: "selection", label: "Selection" },
] as const;
type GraphScope = typeof scopes[number]["id"];

type CardData = {
  name: string;
  detail: string;
  kind: "component" | "subsystem" | "test";
  status?: TestDisplayStatus;
  runConflict?: boolean;
  selection: boolean;
  impact?: "modified" | "affected";
  hypothetical: boolean;
  systemMatch: boolean;
  pulseKey?: string;
  select: (id: string) => void;
};

type GraphNode = Node<CardData, "engineering">;
type GraphEdge = Edge<{ impact?: "committed" | "hypothetical"; pulseKey?: string }, "dependency">;

const cardIcons = { component: Box, subsystem: Layers3, test: FlaskConical };
const minZoom = 0.06;

function EngineeringNode({ data, id }: NodeProps<GraphNode>) {
  const Icon = cardIcons[data.kind];
  const status = data.status && statusDetails[data.status];

  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} className={styles.port} />
      <button
        className={`${styles.node} nodrag`}
        type="button"
        data-kind={data.kind}
        data-impact={data.impact}
        data-hypothetical={data.hypothetical}
        data-system-match={data.systemMatch || undefined}
        data-status={data.status}
        data-conflict={data.runConflict || undefined}
        aria-pressed={data.selection}
        aria-label={[data.name, data.detail, status?.label, data.runConflict ? "Conflicting test run" : "", data.impact, data.hypothetical ? "What-if impact" : ""].filter(Boolean).join(", ")}
        title={`${data.name} · ${data.detail}${status ? ` · ${status.label}` : ""}${data.runConflict ? " · Conflicting test run" : ""}`}
        onClick={() => data.select(id)}
      >
        {data.pulseKey && (
          <motion.span key={data.pulseKey} className={styles.nodePulse} aria-hidden="true"
            initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.85 }} />
        )}
        <span className={styles.nodeIcon}><Icon size={16} strokeWidth={1.7} aria-hidden="true" /></span>
        <span className={styles.nodeCopy}>
          <span className={styles.nodeName}>{data.name}</span>
          {status ? (
            <span className={styles.nodeMeta}>
              <span className={styles.status} data-status={data.status}><status.Icon size={11} aria-hidden="true" />{status.label}</span>
              {data.runConflict ? <span className={styles.conflictBadge}><TriangleAlert size={10} aria-hidden="true" />Conflict</span> : data.detail}
            </span>
          ) : <span className={styles.nodeMeta}>{data.detail}</span>}
        </span>
        {data.hypothetical ? <span className={styles.hypotheticalMark} title="What-if impact" aria-hidden="true" /> : (
          data.impact && <span className={styles.impactMark} aria-hidden="true" />
        )}
      </button>
      {data.kind !== "test" && (
        <Handle type="source" position={Position.Right} isConnectable={false} className={styles.port} />
      )}
    </>
  );
}

function DependencyEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, data }: EdgeProps<GraphEdge>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.37 });

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={0}
        className={styles.edge} data-impact={data?.impact} />
      {data?.pulseKey && (
        <motion.path key={data.pulseKey} d={path} aria-hidden="true" className={styles.edgePulse}
          initial={{ pathLength: 0, opacity: 0.95 }}
          animate={{ pathLength: 1, opacity: 0 }}
          transition={{ pathLength: { duration: 0.42, ease: "easeOut" }, opacity: { duration: 0.65, delay: 0.25 } }} />
      )}
    </>
  );
}

const nodeTypes = { engineering: EngineeringNode };
const edgeTypes = { dependency: DependencyEdge };

function GraphControls({ container, bounds, ready }: {
  container: RefObject<HTMLDivElement | null>;
  bounds: ReturnType<typeof graphBounds>;
  ready: boolean;
}) {
  const { zoomIn, zoomOut, setViewport } = useReactFlow();
  const { zoom } = useViewport();
  const fit = useCallback((duration = 0) => {
    const graph = container.current;
    if (!graph || !bounds || !graph.clientWidth || !graph.clientHeight) return;
    // Dagre positions and fixed card sizes are available before React Flow measures any DOM nodes.
    const viewport = getViewportForBounds(bounds, graph.clientWidth, graph.clientHeight, minZoom, 1.15, {
      top: "54px", right: "24px", bottom: "72px", left: "24px",
    });
    void setViewport(viewport, { duration });
  }, [bounds, container, setViewport]);

  useEffect(() => {
    const graph = container.current;
    if (!graph || !ready) return;
    let frame = 0;
    const scheduleFit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit());
    };
    const resize = new ResizeObserver(scheduleFit);
    resize.observe(graph);
    scheduleFit();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [container, fit, ready]);

  return (
    <div className={`${styles.controls} nopan nowheel`} aria-label="Graph viewport controls" role="group">
      <button type="button" onClick={() => void zoomOut({ duration: 180 })} title="Zoom out" aria-label="Zoom out"><Minus size={15} /></button>
      <span className={styles.zoomPercent} aria-label={`Zoom ${Math.round(zoom * 100)} percent`}>{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => void zoomIn({ duration: 180 })} title="Zoom in" aria-label="Zoom in"><Plus size={15} /></button>
      <button type="button" onClick={() => fit(300)} title="Fit to view" aria-label="Fit to view"><Crosshair size={16} /></button>
    </div>
  );
}

export function DependencyGraph(props: VisualizationProps & { displayCommit?: EngineeringCommit; systemNodeIds?: string[] }) {
  const { state, highlightedNodeIds } = props;
  const container = useRef<HTMLDivElement>(null);
  const { selectedId, select } = useNodeSelection(props);
  const [scope, setScope] = useState<GraphScope>("all");
  const [ready, setReady] = useState(false);
  const handleInit = useCallback(() => setReady(true), []);
  const key = topologyKey(state);
  const overview = useMemo(() => layoutTopology(key), [key]);
  const commit = useMemo(() => props.displayCommit ?? latestCommit(state), [props.displayCommit, state]);
  const propagation = useMemo(() => getPropagation(overview.edges, commit), [commit, overview.edges]);
  const timeline = usePropagationTimeline(state, commit, propagation.lastStage);
  const simulated = new Set(highlightedNodeIds);
  const system = new Set(props.systemNodeIds);
  const impactIds = new Set([...(simulated.size ? simulated : system.size ? system : propagation.nodeStages.keys())]
    .filter((id) => overview.positions.has(id)));
  const selectedIds = selectedId && overview.positions.has(selectedId) ? neighborsOf(overview.edges, selectedId) : undefined;
  const canFocus = { all: true, impact: impactIds.size > 0, selection: !!selectedIds };
  const activeScope = canFocus[scope] ? scope : "all";
  const focusIds = activeScope === "impact" ? impactIds : activeScope === "selection" ? selectedIds : undefined;
  const viewKey = focusIds ? focusTopologyKey(key, focusIds) : key;
  const { edges: topology, positions } = useMemo(() => viewKey === key ? overview : layoutTopology(viewKey), [key, overview, viewKey]);
  const bounds = useMemo(() => graphBounds(positions), [positions]);
  const currentTests = useMemo(() => getTestDisplay(state), [state]);
  const priorTests = useMemo(() => timeline.from && getTestDisplay(timeline.from), [timeline.from]);

  function node(id: string, data: Pick<CardData, "kind" | "name" | "detail" | "status" | "runConflict">): GraphNode {
    const stage = propagation.nodeStages.get(id);
    const arrived = stage !== undefined && stage <= timeline.phase;
    return {
      id, type: "engineering", position: positions.get(id) ?? { x: 0, y: 0 },
      width: NODE_WIDTH, height: NODE_HEIGHT, draggable: false, selectable: false, focusable: false,
      data: {
        ...data, select, selection: selectedId === id, hypothetical: simulated.has(id), systemMatch: system.has(id),
        impact: propagation.modified.has(id) ? "modified" : arrived ? "affected" : undefined,
        pulseKey: arrived ? timeline.animateId : undefined,
      },
    };
  }

  const nodes = [
    ...state.components.map(({ id, name, category, version }) => node(id, {
      kind: isSubsystem(category) ? "subsystem" : "component", name, detail: `${category} · v${version}`,
    })),
    ...state.tests.map(({ id, name, durationMinutes }) => {
      const stage = propagation.nodeStages.get(id);
      const before = stage !== undefined && stage > timeline.phase ? priorTests?.get(id) : undefined;
      const current = currentTests.get(id);
      // Test execution can start or finish while dependency propagation is still animating.
      const verification = before?.status === "running" || current?.status === "running" ? current : before ?? current;
      return node(id, {
        kind: "test", name, detail: `${durationMinutes} min`,
        status: verification?.status, runConflict: verification?.runConflict,
      });
    }),
  ].filter(({ id }) => positions.has(id));

  const edges: GraphEdge[] = topology.map(({ source, target }) => {
    const id = edgeId(source, target);
    const stage = propagation.edgeStages.get(id);
    const committed = stage !== undefined && stage <= timeline.phase;
    const hypothetical = simulated.has(source) && simulated.has(target);
    const impact = hypothetical ? "hypothetical" : committed ? "committed" : undefined;
    return {
      id, source, target, type: "dependency", selectable: false,
      markerEnd: {
        type: MarkerType.ArrowClosed, width: 13, height: 13,
        color: hypothetical ? "#b39ae9" : committed ? "#5899f3" : "#47576e",
      },
      data: { impact, pulseKey: committed ? timeline.animateId : undefined },
    };
  });

  return (
    <div ref={container} className={styles.graph} role="region" aria-label="Dependency graph">
      {nodes.length ? (
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false}
          attributionPosition="bottom-left" minZoom={minZoom} maxZoom={2}
          onInit={handleInit} preventScrolling={false} zoomOnScroll={false}>
          <Background gap={20} size={1} color="#28374a" />
          <GraphControls container={container} bounds={bounds} ready={ready} />
          <div role="group" aria-label="Graph focus" className={`${styles.graphModes} nopan nowheel`}>
            {scopes.map(({ id, label }) => (
              <button key={id} type="button" disabled={!canFocus[id]} aria-pressed={activeScope === id} onClick={() => setScope(id)}>{label}</button>
            ))}
          </div>
        </ReactFlow>
      ) : <div className={styles.emptyGraph}>No components or verification tests</div>}
      <div className={styles.graphHint} aria-hidden="true">Upstream <ChevronRight size={12} /> Downstream</div>
    </div>
  );
}
