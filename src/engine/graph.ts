import type { AffectedNodes, DependencyPath, ProjectState } from "../types";
import { EngineValidationError } from "./versioning";

export interface DependencyGraph {
  componentIds: Set<string>;
  testIds: Set<string>;
  downstream: Map<string, Set<string>>;
  upstream: Map<string, Set<string>>;
}

/** Edges point from an upstream component to a dependent component or test. */
export function buildDependencyGraph(state: ProjectState): DependencyGraph {
  const graph: DependencyGraph = {
    componentIds: new Set(),
    testIds: new Set(),
    downstream: new Map(),
    upstream: new Map(),
  };
  for (const node of [...state.components, ...state.tests]) {
    if (!node.id || graph.downstream.has(node.id)) {
      throw new EngineValidationError("INVALID_GRAPH", `Empty or duplicate node ID: ${node.id}.`);
    }
    graph.downstream.set(node.id, new Set());
    graph.upstream.set(node.id, new Set());
  }
  for (const component of state.components) graph.componentIds.add(component.id);
  for (const test of state.tests) graph.testIds.add(test.id);
  for (const { source, target } of state.dependencies) {
    if (!graph.componentIds.has(source) || !graph.downstream.has(target)) {
      throw new EngineValidationError("INVALID_GRAPH", `Invalid dependency: ${source} -> ${target}.`);
    }
    graph.downstream.get(source)!.add(target);
    graph.upstream.get(target)!.add(source);
  }
  return graph;
}

function requireComponents(graph: DependencyGraph, componentIds: readonly string[]): void {
  for (const id of componentIds) {
    if (!graph.componentIds.has(id)) {
      throw new EngineValidationError("UNKNOWN_COMPONENT", `Unknown component: ${id}.`);
    }
  }
}

/** BFS uses a queue cursor instead of shift(), preserving linear traversal cost. */
function walk(
  adjacency: Map<string, Set<string>>,
  sourceIds: readonly string[],
): Map<string, string | null> {
  const parents = new Map<string, string | null>();
  const queue: string[] = [];
  for (const id of sourceIds) {
    if (!parents.has(id)) {
      parents.set(id, null);
      queue.push(id);
    }
  }
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const source = queue[cursor];
    for (const target of adjacency.get(source) ?? []) {
      if (!parents.has(target)) {
        parents.set(target, source);
        queue.push(target);
      }
    }
  }
  return parents;
}

function pathTo(parents: Map<string, string | null>, targetId: string): DependencyPath | null {
  if (!parents.has(targetId)) return null;
  const path: string[] = [];
  let current: string | null = targetId;
  while (current !== null) {
    path.push(current);
    current = parents.get(current)!;
  }
  return path.reverse();
}

/** Includes the changed components themselves. Runs in O(V + E), even for cycles. */
export function getAffectedNodes(state: ProjectState, componentIds: readonly string[]): AffectedNodes {
  const graph = buildDependencyGraph(state);
  requireComponents(graph, componentIds);
  const reachable = walk(graph.downstream, componentIds);
  const affectedComponentIds: string[] = [];
  const affectedTestIds: string[] = [];
  for (const id of reachable.keys()) {
    if (graph.componentIds.has(id)) affectedComponentIds.push(id);
    else affectedTestIds.push(id);
  }
  return { affectedComponentIds, affectedTestIds };
}

/** One shortest directed explanation; dependency insertion order breaks ties. */
export function explainDependency(
  state: ProjectState,
  sourceId: string,
  targetId: string,
): DependencyPath | null {
  const graph = buildDependencyGraph(state);
  if (!graph.downstream.has(sourceId) || !graph.downstream.has(targetId)) return null;
  return pathTo(walk(graph.downstream, [sourceId]), targetId);
}

export function getUpstreamComponentIds(state: ProjectState, testId: string): string[] {
  const graph = buildDependencyGraph(state);
  if (!graph.testIds.has(testId)) {
    throw new EngineValidationError("UNKNOWN_TEST", `Unknown verification test: ${testId}.`);
  }
  const reachable = walk(graph.upstream, [testId]);
  return [...graph.componentIds].filter((id) => reachable.has(id));
}

/** One path per reachable (changed component, test) pair, never every cyclic route. */
export function getDependencyPaths(state: ProjectState, componentIds: readonly string[]): DependencyPath[] {
  const graph = buildDependencyGraph(state);
  requireComponents(graph, componentIds);
  const paths: DependencyPath[] = [];
  for (const sourceId of new Set(componentIds)) {
    const parents = walk(graph.downstream, [sourceId]);
    for (const testId of graph.testIds) {
      const path = pathTo(parents, testId);
      if (path) paths.push(path);
    }
  }
  return paths;
}
