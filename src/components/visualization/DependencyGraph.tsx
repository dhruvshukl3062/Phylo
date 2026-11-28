"use client";

import {
  Background, BaseEdge, Handle, MarkerType, Position, ReactFlow, getBezierPath, useReactFlow, useViewport,
  type Edge, type EdgeProps, type FitViewOptions, type Node, type NodeProps,
} from "@xyflow/react";
import { Box, Check, ChevronRight, CircleDashed, Crosshair, FlaskConical, Layers3, Minus, Plus, TriangleAlert, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import "@xyflow/react/dist/style.css";

import type { EngineeringCommit, ProjectState, VerificationStatus } from "../../types";
import {
  NODE_HEIGHT, NODE_WIDTH, conflictedTests, edgeId, focusTopologyKey, getPropagation, isSubsystem,
  latestCommit, layoutTopology, neighborsOf, topologyKey,
} from "./graph-model";
import { useNodeSelection, type VisualizationProps } from "./interaction";
import styles from "./visualization.module.css";

const statusDetails = {
  valid: { label: "Valid", Icon: Check },
  stale: { label: "Stale", Icon: TriangleAlert },
  failed: { label: "Failed", Icon: X },
  pending: { label: "Pending", Icon: CircleDashed },
} satisfies Record<VerificationStatus, { label: string; Icon: typeof Check }>;

const scopes = [
  { id: "all", label: "Overview" }, { id: "impact", label: "Impact" }, { id: "selection", label: "Selection" },
] as const;
type GraphScope = typeof scopes[number]["id"];

type CardData = {
  name: string;
  detail: string;
  kind: "component" | "subsystem" | "test";
  status?: VerificationStatus;
  runConflict?: boolean;
  selection: boolean;
  impact?: "modified" | "affected";
  hypothetical: boolean;
  pulseKey?: string;
  select: (id: string) => void;
};

type GraphNode = Node<CardData, "engineering">;
type GraphEdge = Edge<{ impact?: "committed" | "hypothetical"; pulseKey?: string }, "dependency">;

const cardIcons = { component: Box, subsystem: Layers3, test: FlaskConical };
const fitOptions = {
  padding: { top: "52px", right: "20px", bottom: "49px", left: "20px" },
  maxZoom: 1.15,
} satisfies FitViewOptions;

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

function GraphControls({ container, viewKey }: { container: RefObject<HTMLDivElement | null>; viewKey: string }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();
  const fittedKey = useRef(viewKey);

  useEffect(() => {
    if (viewKey === fittedKey.current) return;
    const frame = requestAnimationFrame(() => {
      fittedKey.current = viewKey;
      void fitView(fitOptions);
    });
    return () => cancelAnimationFrame(frame);
  }, [fitView, viewKey]);

  useEffect(() => {
    const graph = container.current;
    if (!graph) return;
    let size = `${graph.clientWidth}:${graph.clientHeight}`;
    let frame = 0;
    const resize = new ResizeObserver(() => {
      const nextSize = `${graph.clientWidth}:${graph.clientHeight}`;
      if (nextSize === size) return;
      size = nextSize;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void fitView(fitOptions));
    });
    resize.observe(graph);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [container, fitView]);

  return (
    <div className={`${styles.controls} nopan nowheel`} aria-label="Graph viewport controls" role="group">
      <button type="button" onClick={() => void zoomOut({ duration: 180 })} title="Zoom out" aria-label="Zoom out"><Minus size={15} /></button>
      <span className={styles.zoomPercent} aria-label={`Zoom ${Math.round(zoom * 100)} percent`}>{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={() => void zoomIn({ duration: 180 })} title="Zoom in" aria-label="Zoom in"><Plus size={15} /></button>
      <button type="button" onClick={() => void fitView({ ...fitOptions, duration: 300 })} title="Fit to view" aria-label="Fit to view"><Crosshair size={16} /></button>
    </div>
  );
}

function usePropagationTimeline(state: ProjectState, commit: EngineeringCommit | undefined, lastStage: number) {
  const reduceMotion = useReducedMotion();
  const previous = useRef(state);
  const [transition, setTransition] = useState<{ id: string; from: ProjectState }>();
  const [phase, setPhase] = useState(0);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = state;
    const previousCommit = latestCommit(from);
    if (commit?.id === previousCommit?.id) return;

    const isNew = commit && commit.revision > (previousCommit?.revision ?? -1);
    setTransition(isNew ? { id: commit.id, from } : undefined);
    setPhase(0);
  }, [commit, state]);

  const active = transition?.id === commit?.id ? transition : undefined;
  const activeId = active?.id;

  useEffect(() => {
    if (!activeId || reduceMotion || lastStage === 0) return;
    const step = Math.min(315, 2200 / lastStage);
    const timers = Array.from({ length: lastStage }, (_, index) => (
      window.setTimeout(() => setPhase(index + 1), step * (index + 1))
    ));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [activeId, lastStage, reduceMotion]);

  return {
    phase: active && !reduceMotion ? phase : lastStage,
    animateId: reduceMotion ? undefined : activeId,
    from: reduceMotion ? undefined : active?.from,
  };
}

function testDisplay(state: ProjectState) {
  const conflictIds = conflictedTests(state.testRuns);
  return new Map(state.tests.map(({ id, status }) => [id, {
    status, runConflict: conflictIds.has(id),
  }]));
}

export function DependencyGraph(props: VisualizationProps) {
  const { state, highlightedNodeIds } = props;
  const container = useRef<HTMLDivElement>(null);
  const { selectedId, select } = useNodeSelection(props);
  const [scope, setScope] = useState<GraphScope>("all");
  const key = topologyKey(state);
  const overview = useMemo(() => layoutTopology(key), [key]);
  const commit = useMemo(() => latestCommit(state), [state]);
  const propagation = useMemo(() => getPropagation(overview.edges, commit), [commit, overview.edges]);
  const timeline = usePropagationTimeline(state, commit, propagation.lastStage);
  const simulated = new Set(highlightedNodeIds);
  const impactIds = new Set([...(simulated.size ? simulated : propagation.nodeStages.keys())]
    .filter((id) => overview.positions.has(id)));
  const selectedIds = selectedId && overview.positions.has(selectedId) ? neighborsOf(overview.edges, selectedId) : undefined;
  const canFocus = { all: true, impact: impactIds.size > 0, selection: !!selectedIds };
  const activeScope = canFocus[scope] ? scope : "all";
  const focusIds = activeScope === "impact" ? impactIds : activeScope === "selection" ? selectedIds : undefined;
  const viewKey = focusIds ? focusTopologyKey(key, focusIds) : key;
  const { edges: topology, positions } = useMemo(() => viewKey === key ? overview : layoutTopology(viewKey), [key, overview, viewKey]);
  const currentTests = useMemo(() => testDisplay(state), [state]);
  const priorTests = useMemo(() => timeline.from && testDisplay(timeline.from), [timeline.from]);

  function node(id: string, data: Pick<CardData, "kind" | "name" | "detail" | "status" | "runConflict">): GraphNode {
    const stage = propagation.nodeStages.get(id);
    const arrived = stage !== undefined && stage <= timeline.phase;
    return {
      id, type: "engineering", position: positions.get(id) ?? { x: 0, y: 0 },
      width: NODE_WIDTH, height: NODE_HEIGHT, draggable: false, selectable: false, focusable: false,
      data: {
        ...data, select, selection: selectedId === id, hypothetical: simulated.has(id),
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
      const verification = before ?? currentTests.get(id);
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
          proOptions={{ hideAttribution: true }} minZoom={0.12} maxZoom={2}
          fitView fitViewOptions={fitOptions} preventScrolling={false} zoomOnScroll={false}>
          <Background gap={20} size={1} color="#28374a" />
          <GraphControls container={container} viewKey={viewKey} />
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
