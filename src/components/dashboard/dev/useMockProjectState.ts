"use client";

// TEMPORARY development data source, enabled only with NEXT_PUBLIC_PHYLO_MOCK=1.
// It lets the dashboard run before the backend (Developer 4) and engine
// (Developer 2) branches are merged. It calls the shared engine first and only
// falls back to a minimal local stand-in while the engine still throws its
// contract placeholder. Delete this folder before final integration.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import * as engine from "../../../engine";
import type { UseProjectStateResult } from "../../../hooks/useProjectState";
import type {
  ApiError,
  CommitRequest,
  CompleteTestRequest,
  ComponentChange,
  ComponentVersions,
  ProjectState,
  SimulationResult,
  StartTestRequest,
  TestResponse,
} from "../../../types";
import { createDevFixture } from "./fixture";

type Listener = () => void;
let current: ProjectState | null = null;
const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!channel) {
    channel = new BroadcastChannel("phylo-dev-mock");
    channel.onmessage = (e: MessageEvent<ProjectState>) => {
      if (!current || e.data.stateVersion > current.stateVersion) set(e.data, false);
    };
  }
  return channel;
}

function set(next: ProjectState, broadcast = true) {
  current = next;
  listeners.forEach((l) => l());
  if (broadcast) getChannel()?.postMessage(next);
}

function subscribe(l: Listener) {
  listeners.add(l);
  getChannel();
  return () => listeners.delete(l);
}

const newId = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();

function conflict(): ApiError & Error {
  return Object.assign(new Error("State changed since this view loaded"), {
    error: "State changed since this view loaded",
    code: "STATE_VERSION_CONFLICT",
  });
}

function isPlaceholder(e: unknown) {
  return e instanceof Error && e.message.includes("contract placeholder");
}

/* ---------- fallback stand-in (only while the engine is unimplemented) ---------- */

function downstream(state: ProjectState, ids: readonly string[]) {
  const testIds = new Set(state.tests.map((t) => t.id));
  const seen = new Set(ids);
  const parent = new Map<string, string>();
  const queue = [...ids];
  while (queue.length) {
    const id = queue.shift()!;
    for (const d of state.dependencies) if (d.source === id && !seen.has(d.target)) {
      seen.add(d.target);
      parent.set(d.target, id);
      queue.push(d.target);
    }
  }
  const all = [...seen];
  const pathTo = (target: string) => {
    const path = [target];
    while (parent.has(path[0])) path.unshift(parent.get(path[0])!);
    return path;
  };
  return {
    affectedComponentIds: all.filter((id) => !testIds.has(id)),
    affectedTestIds: all.filter((id) => testIds.has(id)),
    pathTo,
  };
}

function upstreamVersions(state: ProjectState, testId: string): ComponentVersions {
  const seen = new Set<string>();
  const stack = [testId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const d of state.dependencies) if (d.target === id && !seen.has(d.source)) {
      seen.add(d.source);
      stack.push(d.source);
    }
  }
  const versions: ComponentVersions = {};
  for (const comp of state.components) if (seen.has(comp.id)) versions[comp.id] = comp.version;
  return versions;
}

const fallback = {
  simulate(state: ProjectState, changes: readonly ComponentChange[]): SimulationResult {
    const ids = changes.map((ch) => ch.componentId);
    const r = downstream(state, ids);
    return {
      affectedComponentIds: r.affectedComponentIds,
      affectedTestIds: r.affectedTestIds,
      estimatedRetestMinutes: state.tests
        .filter((t) => r.affectedTestIds.includes(t.id))
        .reduce((sum, t) => sum + t.durationMinutes, 0),
      dependencyPaths: r.affectedTestIds.map(r.pathTo),
    };
  },
  commit(state: ProjectState, req: CommitRequest) {
    const ids = [...new Set(req.changes.map((ch) => ch.componentId))];
    const r = downstream(state, ids);
    const before: ComponentVersions = {};
    const after: ComponentVersions = {};
    const components = state.components.map((comp) => {
      if (!ids.includes(comp.id)) return comp;
      before[comp.id] = comp.version;
      after[comp.id] = comp.version + 1;
      return { ...comp, version: comp.version + 1 };
    });
    const revision = state.revision + 1;
    const commit = {
      id: newId("cmt"),
      revision,
      author: state.engineers.find((e) => e.id === req.engineerId) ?? state.engineers[0],
      message: req.message,
      reason: req.reason,
      timestamp: now(),
      changes: req.changes,
      affectedComponentIds: r.affectedComponentIds,
      affectedTestIds: r.affectedTestIds,
      beforeVersions: before,
      afterVersions: after,
    };
    const next: ProjectState = {
      ...state,
      revision,
      stateVersion: state.stateVersion + 1,
      components,
      tests: state.tests.map((t) => (r.affectedTestIds.includes(t.id) ? { ...t, status: "stale" } : t)),
      commits: [...state.commits, commit],
    };
    return { state: next, commit };
  },
  start(state: ProjectState, req: StartTestRequest): TestResponse {
    const run = {
      id: newId("run"),
      testId: req.testId,
      engineerId: req.engineerId,
      startedAt: now(),
      componentVersions: upstreamVersions(state, req.testId),
      status: "running" as const,
    };
    return { state: { ...state, stateVersion: state.stateVersion + 1, testRuns: [...state.testRuns, run] }, run };
  },
  complete(state: ProjectState, req: CompleteTestRequest): TestResponse {
    const existing = state.testRuns.find((r) => r.id === req.runId);
    if (!existing) throw Object.assign(new Error("Unknown test run"), { error: "Unknown test run", code: "NOT_FOUND" });
    const currentVersions = upstreamVersions(state, existing.testId);
    const changed = Object.keys(existing.componentVersions).filter(
      (id) => existing.componentVersions[id] !== currentVersions[id],
    );
    const run = {
      ...existing,
      completedAt: now(),
      status: changed.length ? ("conflict" as const) : req.result,
      conflictingComponentIds: changed.length ? changed : undefined,
    };
    const tests = state.tests.map((t) => {
      if (t.id !== existing.testId || changed.length) return t;
      return req.result === "passed"
        ? { ...t, status: "valid" as const, verifiedVersions: existing.componentVersions }
        : { ...t, status: "failed" as const };
    });
    return {
      state: {
        ...state,
        stateVersion: state.stateVersion + 1,
        tests,
        testRuns: state.testRuns.map((r) => (r.id === run.id ? run : r)),
      },
      run,
    };
  },
};

function run<T>(real: () => T, stand: () => T): T {
  try {
    return real();
  } catch (e) {
    if (isPlaceholder(e)) return stand();
    throw e;
  }
}

/* ---------- hook with the same shape as useProjectState ---------- */

export function useMockProjectState(): UseProjectStateResult {
  const state = useSyncExternalStore(subscribe, () => current, () => null);
  const [loading, setLoading] = useState(current === null);
  const [error, setError] = useState<ApiError | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    await new Promise((r) => setTimeout(r, 250));
    if (!current) set(createDevFixture(), false);
    setLoading(false);
    return current!;
  }, []);

  useEffect(() => {
    if (!current) void refresh();
  }, [refresh]);

  const mutate = useCallback(async <T extends { state: ProjectState }>(expected: number | undefined, fn: (s: ProjectState) => T) => {
    try {
      if (!current) throw Object.assign(new Error("No snapshot loaded"), { error: "No snapshot loaded", code: "NO_STATE" });
      if (expected !== current.stateVersion) throw conflict();
      const res = fn(current);
      set(res.state);
      setError(null);
      return res;
    } catch (e) {
      const err = e as ApiError & Error;
      setError({ error: err.error ?? err.message, code: err.code ?? "UNKNOWN" });
      throw err;
    }
  }, []);

  return {
    state,
    loading,
    error,
    refresh,
    commitChanges: (request) => {
      const expectedStateVersion = state?.stateVersion ?? -1;
      return mutate(state?.stateVersion, (s) => {
        const full: CommitRequest = { ...request, expectedStateVersion };
        return run(() => engine.applyCommit(s, full, { id: newId("cmt"), timestamp: now() }), () => fallback.commit(s, full));
      });
    },
    simulateChanges: async (changes) => {
      if (!current) throw new Error("No snapshot loaded");
      const s = current;
      return run(() => engine.simulateCommit(s, changes), () => fallback.simulate(s, changes));
    },
    startTest: (request) => {
      const expectedStateVersion = state?.stateVersion ?? -1;
      return mutate(state?.stateVersion, (s) => {
        const full: StartTestRequest = { ...request, action: "start", expectedStateVersion };
        return run(() => engine.startTest(s, full, { id: newId("run"), timestamp: now() }), () => fallback.start(s, full));
      });
    },
    completeTest: (request) => {
      const expectedStateVersion = state?.stateVersion ?? -1;
      return mutate(state?.stateVersion, (s) => {
        const full: CompleteTestRequest = { ...request, action: "complete", expectedStateVersion };
        return run(() => engine.completeTest(s, full, { timestamp: now() }), () => fallback.complete(s, full));
      });
    },
  };
}
