// Pure display helpers for the dashboard. Nothing here decides verification
// validity: statuses, versions and affected IDs always come from backend state.
import { explainDependency, getReportedTestResult, guestEngineer } from "../../engine";
import { COMMIT_SOURCES } from "../../types";
import type {
  CommitSource,
  Component,
  ComponentVersions,
  DependencyPath,
  EngineeringCommit,
  Engineer,
  ProjectState,
  TestResult,
  TestRun,
  VerificationStatus,
  VerificationTest,
} from "../../types";

export interface DashboardMetrics {
  total: number;
  valid: number;
  stale: number;
  failed: number;
  pending: number;
  validityPercent: number;
  activeRuns: number;
  latestCommit: EngineeringCommit | null;
}

export function computeMetrics(state: ProjectState): DashboardMetrics {
  const count = (s: VerificationStatus) => state.tests.filter((t) => t.status === s).length;
  const total = state.tests.length;
  const valid = count("valid");
  return {
    total,
    valid,
    stale: count("stale"),
    failed: count("failed"),
    pending: count("pending"),
    validityPercent: total === 0 ? 0 : Math.round((valid / total) * 100),
    activeRuns: state.testRuns.filter((r) => r.status === "running").length,
    latestCommit: latestCommit(state),
  };
}

export function sortCommitsDesc(commits: readonly EngineeringCommit[]): EngineeringCommit[] {
  return [...commits].sort((a, b) => b.revision - a.revision || b.timestamp.localeCompare(a.timestamp));
}

export function latestCommit(state: ProjectState): EngineeringCommit | null {
  return sortCommitsDesc(state.commits)[0] ?? null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_HUES = [212, 152, 32, 280, 340, 188, 96, 8];
export function avatarHue(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_HUES[h % AVATAR_HUES.length];
}

export function timeAgo(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function shortId(id: string): string {
  return id.replace(/[^a-z0-9]/gi, "").slice(0, 7).toLowerCase();
}

export interface NodeIndex {
  components: Map<string, Component>;
  tests: Map<string, VerificationTest>;
  engineers: Map<string, Engineer>;
}

export function indexState(state: ProjectState): NodeIndex {
  return {
    components: new Map(state.components.map((c) => [c.id, c])),
    tests: new Map(state.tests.map((t) => [t.id, t])),
    engineers: new Map(
      [...state.engineers, ...[...state.testRuns.map((r) => r.engineerId), ...state.commits.map((c) => c.author.id)].flatMap((id) => guestEngineer(id) ?? [])].map((e) => [e.id, e]),
    ),
  };
}

export function nodeName(index: NodeIndex, id: string): string {
  return index.components.get(id)?.name ?? index.tests.get(id)?.name ?? id;
}

export interface VersionDelta {
  componentId: string;
  from: number | undefined;
  to: number | undefined;
}

/** Components whose current version differs from a recorded snapshot. */
export function versionDrift(snapshot: ComponentVersions, index: NodeIndex): VersionDelta[] {
  const out: VersionDelta[] = [];
  for (const [componentId, from] of Object.entries(snapshot)) {
    const to = index.components.get(componentId)?.version;
    if (from !== undefined && to !== undefined && from !== to) out.push({ componentId, from, to });
  }
  return out;
}

export function commitDeltas(commit: EngineeringCommit): VersionDelta[] {
  const ids = new Set([...Object.keys(commit.beforeVersions), ...Object.keys(commit.afterVersions)]);
  return [...ids].map((componentId) => ({
    componentId,
    from: commit.beforeVersions[componentId],
    to: commit.afterVersions[componentId],
  }));
}

/** Most recent commit that listed this test as affected. */
export function invalidatingCommit(state: ProjectState, testId: string): EngineeringCommit | null {
  return sortCommitsDesc(state.commits).find((c) => c.affectedTestIds.includes(testId)) ?? null;
}

/** Latest run per test (by start time). */
export function latestRunByTest(runs: readonly TestRun[]): Map<string, TestRun> {
  const out = new Map<string, TestRun>();
  for (const run of runs) {
    const prev = out.get(run.testId);
    if (!prev || run.startedAt > prev.startedAt) out.set(run.testId, run);
  }
  return out;
}

/**
 * A capture source is shown only when the commit explicitly records one, so the UI
 * never claims an origin it was not told. Commits stored before the source rename
 * used "dashboard" for what is now "manual".
 */
export type DisplaySource = CommitSource | "unknown";
export function commitSource(commit: EngineeringCommit): DisplaySource {
  const source: unknown = commit.source;
  if (source === "dashboard") return "manual";
  return (COMMIT_SOURCES as readonly unknown[]).includes(source) ? (source as CommitSource) : "unknown";
}

/**
 * Dependency path from the shared deterministic engine. Returns null if the
 * engine branch has not been merged yet or no directed path exists.
 */
export function safeExplain(state: ProjectState, sourceId: string, targetId: string): DependencyPath | null {
  try {
    return explainDependency(state, sourceId, targetId);
  } catch {
    return null;
  }
}

export function directDependents(state: ProjectState, id: string): string[] {
  return state.dependencies.filter((d) => d.source === id).map((d) => d.target);
}

export function directUpstream(state: ProjectState, id: string): string[] {
  return state.dependencies.filter((d) => d.target === id).map((d) => d.source);
}

/** The result an engineer reported for a completed run, as recorded by the engine. */
export function reportedResult(run: TestRun, sessionReports?: ReadonlyMap<string, TestResult>): TestResult | undefined {
  return getReportedTestResult(run) ?? sessionReports?.get(run.id);
}

export interface VerificationConflict {
  run: TestRun;
  /** True while the run is still in progress against hardware that has since changed. */
  live: boolean;
  drift: VersionDelta[];
}

/**
 * Runs whose captured component versions no longer match the current robot:
 * in-progress runs with drift, plus the latest recorded conflict per test that
 * has not been superseded by a valid run.
 */
export function verificationConflicts(state: ProjectState, index: NodeIndex): VerificationConflict[] {
  const out: VerificationConflict[] = [];
  for (const run of state.testRuns) {
    if (run.status !== "running") continue;
    const drift = versionDrift(run.componentVersions, index);
    if (drift.length) out.push({ run, live: true, drift });
  }
  for (const run of latestRunByTest(state.testRuns).values()) {
    if (run.status !== "conflict" || index.tests.get(run.testId)?.status === "valid") continue;
    const ids = run.conflictingComponentIds?.length ? run.conflictingComponentIds : Object.keys(run.componentVersions);
    const drift = ids
      .map((componentId) => ({ componentId, from: run.componentVersions[componentId], to: index.components.get(componentId)?.version }))
      .filter((d) => d.from !== d.to);
    out.push({ run, live: false, drift });
  }
  return out;
}

/**
 * "Passed on r0 · hardware now r1" for a result reported against hardware that changed
 * while the test ran. Null for any other run, and for runs recorded before revisions
 * were stamped.
 */
export function supersededLabel(run: TestRun, currentRevision: number, sessionReports?: ReadonlyMap<string, TestResult>): string | null {
  if (run.status !== "conflict" || run.startedRevision === undefined) return null;
  const reported = reportedResult(run, sessionReports);
  const verb = reported === "passed" ? "Passed" : reported === "failed" ? "Failed" : "Reported";
  return `${verb} on r${run.startedRevision} · hardware now r${currentRevision}`;
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
