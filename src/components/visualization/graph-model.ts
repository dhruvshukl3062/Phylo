import { Graph, layout } from "@dagrejs/dagre";

import type { Dependency, EngineeringCommit, ProjectState, TestRun, VerificationStatus } from "../../types";

export const NODE_WIDTH = 196;
export const NODE_HEIGHT = 60;

export function graphBounds(positions: ReadonlyMap<string, { x: number; y: number }>) {
  if (!positions.size) return undefined;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of positions.values()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + NODE_WIDTH);
    bottom = Math.max(bottom, y + NODE_HEIGHT);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

type Topology = { nodeIds: string[]; edges: Dependency[] };

export function topologyKey(state: ProjectState): string {
  const nodeIds = [...state.components, ...state.tests].map(({ id }) => id).sort();
  const componentIds = new Set(state.components.map(({ id }) => id));
  const validIds = new Set(nodeIds);
  const edges = new Map<string, Dependency>();

  for (const { source, target } of state.dependencies) {
    if (componentIds.has(source) && validIds.has(target)) {
      edges.set(edgeId(source, target), { source, target });
    }
  }

  return JSON.stringify({
    nodeIds,
    edges: [...edges.keys()].sort().map((id) => edges.get(id)),
  });
}

export function edgeId(source: string, target: string): string {
  return JSON.stringify([source, target]);
}

export function neighborsOf(edges: Dependency[], id: string): Set<string> {
  const neighbors = new Set([id]);
  for (const { source, target } of edges) {
    if (source === id) neighbors.add(target);
    if (target === id) neighbors.add(source);
  }
  return neighbors;
}

export function focusTopologyKey(key: string, ids: ReadonlySet<string>): string {
  const { nodeIds, edges }: Topology = JSON.parse(key);
  return JSON.stringify({
    nodeIds: nodeIds.filter((id) => ids.has(id)),
    edges: edges.filter(({ source, target }) => ids.has(source) && ids.has(target)),
  });
}

export function layoutTopology(key: string) {
  const { nodeIds, edges }: Topology = JSON.parse(key);
  const graph = new Graph()
    .setGraph({ rankdir: "LR", nodesep: 13, ranksep: 48, marginx: 4, marginy: 4 })
    .setDefaultEdgeLabel(() => ({}));

  for (const id of nodeIds) graph.setNode(id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const { source, target } of edges) graph.setEdge(source, target);
  if (nodeIds.length) layout(graph);

  const positions = new Map(nodeIds.map((id) => {
    const { x, y } = graph.node(id);
    return [id, { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }];
  }));

  return { edges, positions };
}

export function latestCommit(state: ProjectState): EngineeringCommit | undefined {
  return state.commits.reduce<EngineeringCommit | undefined>((latest, commit) => (
    !latest || commit.revision > latest.revision ? commit : latest
  ), undefined);
}

export function getPropagation(edges: Dependency[], commit?: EngineeringCommit) {
  const modified = new Set(commit?.changes.map(({ componentId }) => componentId));
  const impacted = new Set([
    ...modified,
    ...(commit?.affectedComponentIds ?? []),
    ...(commit?.affectedTestIds ?? []),
  ]);
  const nodeStages = new Map<string, number>();
  const edgeStages = new Map<string, number>();
  const outgoing = new Map<string, Dependency[]>();

  for (const edge of edges) {
    if (!impacted.has(edge.source) || !impacted.has(edge.target)) continue;
    const siblings = outgoing.get(edge.source) ?? [];
    siblings.push(edge);
    outgoing.set(edge.source, siblings);
  }

  const queued = [...modified];
  for (const id of queued) nodeStages.set(id, 0);

  for (const source of queued) {
    const sourceStage = nodeStages.get(source) ?? 0;
    for (const edge of outgoing.get(source) ?? []) {
      if (!nodeStages.has(edge.target)) {
        queued.push(edge.target);
        nodeStages.set(edge.target, sourceStage + 1);
      }

      // Keep the wave moving forward through cycles and converging paths.
      if ((nodeStages.get(edge.target) ?? 0) > sourceStage) {
        edgeStages.set(edgeId(source, edge.target), sourceStage);
      }
    }
  }

  let lastStage = 0;
  for (const stage of nodeStages.values()) lastStage = Math.max(lastStage, stage);

  // An authoritative impact may refer to nodes absent from the displayed paths.
  const unlinkedStage = lastStage + 1;
  for (const id of impacted) {
    if (!nodeStages.has(id)) {
      nodeStages.set(id, unlinkedStage);
      lastStage = unlinkedStage;
    }
  }

  return { modified, nodeStages, edgeStages, lastStage };
}

function latestCompletedRuns(runs: TestRun[]): TestRun[] {
  const latestCompleted = new Map<string, { time: number; run: TestRun }>();

  for (const run of runs) {
    if (run.status === "running") continue;
    const time = Date.parse(run.completedAt ?? run.startedAt);
    const previous = latestCompleted.get(run.testId);
    if (!previous || time > previous.time || (time === previous.time && run.id > previous.run.id)) {
      latestCompleted.set(run.testId, { time, run });
    }
  }

  return [...latestCompleted.values()].map(({ run }) => run);
}

export function conflictedTests(runs: TestRun[]): Set<string> {
  return new Set(latestCompletedRuns(runs).filter(({ status }) => status === "conflict").map(({ testId }) => testId));
}

export function conflictingComponents(runs: TestRun[]): Set<string> {
  return new Set(latestCompletedRuns(runs).flatMap((run) => run.status === "conflict" ? run.conflictingComponentIds ?? [] : []));
}

export type TestDisplayStatus = VerificationStatus | "running";

export function getTestDisplay({ tests, testRuns }: Pick<ProjectState, "tests" | "testRuns">) {
  const latest = new Map<string, { time: number; run: TestRun }>();
  for (const run of testRuns) {
    const time = Date.parse(run.startedAt);
    const previous = latest.get(run.testId);
    if (!previous || time > previous.time || (time === previous.time && run.id > previous.run.id)) {
      latest.set(run.testId, { time, run });
    }
  }

  const conflicts = conflictedTests(testRuns);
  return new Map(tests.map(({ id, status }) => {
    const displayStatus: TestDisplayStatus = latest.get(id)?.run.status === "running" ? "running" : status;
    return [id, { status: displayStatus, runConflict: conflicts.has(id) }];
  }));
}

export function isSubsystem(category: string): boolean {
  return /\bsub[\s-]?systems?\b/i.test(category);
}
