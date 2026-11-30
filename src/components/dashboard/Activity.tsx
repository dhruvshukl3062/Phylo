"use client";

import { ChevronRight, Cpu, GitCommitHorizontal, Keyboard, Mic } from "lucide-react";
import { useState, type ReactNode } from "react";

import type { EngineeringCommit, ProjectState, TestResult, TestRun } from "../../types";
import type { DisplaySource, NodeIndex } from "./lib";
import {
  commitDeltas,
  commitSource,
  directUpstream,
  formatMinutes,
  latestRunByTest,
  nodeName,
  plural,
  reportedResult,
  safeExplain,
  sortCommitsDesc,
  supersededLabel,
  timeAgo,
} from "./lib";
import { Avatar, EmptyState, Mono, PanelHeader, SectionLabel, Segmented, StatusIcon, StatusPill, TestTag, runStatusToDisplay } from "./ui";

const SOURCE_BADGE: Partial<Record<DisplaySource, { label: string; title: string; Icon: typeof Mic }>> = {
  voice: { label: "Voice", title: "Described by voice and confirmed by the engineer", Icon: Mic },
  typed: { label: "Typed", title: "Described in text and confirmed by the engineer", Icon: Keyboard },
  rig: { label: "Rig", title: "Reported by a test rig", Icon: Cpu },
  firmware: { label: "Firmware", title: "Raised from device telemetry and confirmed by an engineer", Icon: Cpu },
};

/** How a commit was captured. Manual and unrecorded sources show nothing. */
export function SourceBadge({ commit }: { commit: EngineeringCommit }) {
  const meta = SOURCE_BADGE[commitSource(commit)];
  if (!meta) return null;
  return (
    <span title={meta.title} className="inline-flex h-4 shrink-0 items-center gap-1 rounded-[3px] bg-voice/12 px-1 text-[10.5px] font-medium text-voice">
      <meta.Icon size={10} aria-hidden />
      {meta.label}
    </span>
  );
}

export function PathChain({ path, index, tone = "commit" }: { path: string[]; index: NodeIndex; tone?: "commit" | "sim" }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
      {path.map((id, i) => (
        <span key={`${id}-${i}`} className="flex items-center gap-1">
          {i > 0 && (
            <span className="text-faint" aria-hidden>
              →
            </span>
          )}
          <span className={i === 0 ? (tone === "sim" ? "text-sim" : "text-accent") : i === path.length - 1 ? "text-fg" : "text-muted"}>{nodeName(index, id)}</span>
        </span>
      ))}
    </div>
  );
}

/** Overlay on the workspace while a just-received commit propagates. */
export function PropagationBanner({ commit, index }: { commit: EngineeringCommit; index: NodeIndex }) {
  const changed = commit.changes.map((c) => nodeName(index, c.componentId)).join(", ");
  return (
    <div role="status" className="phylo-enter relative overflow-hidden rounded-[8px] border border-line bg-raised/95 px-3 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur">
      <div className="flex items-center gap-2">
        <Avatar engineer={commit.author} size={20} />
        <p className="min-w-0 flex-1 truncate text-[12.5px]">
          <span className="font-medium">{commit.author.name}</span> <span className="text-muted">committed</span> {commit.message}
        </p>
        <SourceBadge commit={commit} />
        <Mono className="text-faint">r{commit.revision}</Mono>
      </div>
      <p className="mt-1 truncate pl-7 text-[11.5px] text-muted">
        <span className="text-fg">{changed}</span> changed · <span className="text-warn">{plural(commit.affectedTestIds.length, "test")} invalidated</span>
      </p>
      <span className="phylo-sweep absolute bottom-0 left-0 h-[2px] w-full bg-accent" />
    </div>
  );
}

type FeedFilter = "all" | "commits" | "tests";

type FeedEvent =
  | { kind: "commit"; key: string; at: string; commit: EngineeringCommit }
  | { kind: "run"; key: string; at: string; run: TestRun; phase: "started" | "finished" };

function buildEvents(state: ProjectState, filter: FeedFilter, limit: number): FeedEvent[] {
  const events: FeedEvent[] = [];
  if (filter !== "tests") for (const commit of state.commits) events.push({ kind: "commit", key: `c-${commit.id}`, at: commit.timestamp, commit });
  if (filter !== "commits") {
    for (const run of state.testRuns) {
      events.push({ kind: "run", key: `r-${run.id}-s`, at: run.startedAt, run, phase: "started" });
      if (run.completedAt) events.push({ kind: "run", key: `r-${run.id}-f`, at: run.completedAt, run, phase: "finished" });
    }
  }
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export function ActivityFeed({
  state,
  index,
  now,
  newCommitIds,
  selectedCommitId,
  onSelectCommit,
  reportedResults,
  variant = "dock",
  headerRight,
}: {
  state: ProjectState;
  index: NodeIndex;
  now: number;
  newCommitIds: Set<string>;
  selectedCommitId: string | null;
  onSelectCommit: (id: string | null) => void;
  reportedResults: ReadonlyMap<string, TestResult>;
  variant?: "dock" | "page";
  headerRight?: ReactNode;
}) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const events = buildEvents(state, filter, variant === "page" ? 80 : 40);
  const latestId = sortCommitsDesc(state.commits)[0]?.id;

  return (
    <section aria-label="Engineering activity" className="flex h-full min-h-0 min-w-0 flex-col bg-panel">
      <PanelHeader
        title={variant === "page" ? "Engineering history" : "Activity"}
        meta={`r${state.revision} · ${plural(state.commits.length, "commit")}`}
        right={
          <>
            <Segmented
              label="Filter activity"
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: "All" },
                { id: "commits", label: "Commits" },
                { id: "tests", label: "Test runs" },
              ]}
            />
            {headerRight}
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {events.length === 0 ? (
          <EmptyState icon={<GitCommitHorizontal size={20} />} title={filter === "tests" ? "No test runs yet" : "No engineering activity yet"}>
            When an engineer reports a hardware change, it arrives here as an attributed commit with the verification it invalidated.
          </EmptyState>
        ) : (
          <ol className="relative py-1 before:absolute before:top-0 before:bottom-0 before:left-[23px] before:w-px before:bg-line-soft">
            {events.map((ev) =>
              ev.kind === "commit" ? (
                <CommitEntry
                  key={ev.key}
                  commit={ev.commit}
                  state={state}
                  index={index}
                  now={now}
                  isNew={newCommitIds.has(ev.commit.id)}
                  isLatest={ev.commit.id === latestId}
                  open={selectedCommitId === ev.commit.id}
                  onToggle={() => onSelectCommit(selectedCommitId === ev.commit.id ? null : ev.commit.id)}
                />
              ) : (
                <RunEntry key={ev.key} run={ev.run} phase={ev.phase} index={index} now={now} revision={state.revision} reportedResults={reportedResults} />
              ),
            )}
          </ol>
        )}
      </div>
    </section>
  );
}

function CommitEntry({
  commit,
  state,
  index,
  now,
  isNew,
  isLatest,
  open,
  onToggle,
}: {
  commit: EngineeringCommit;
  state: ProjectState;
  index: NodeIndex;
  now: number;
  isNew: boolean;
  isLatest: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const deltas = commitDeltas(commit);
  const tests = commit.affectedTestIds.length;
  return (
    <li className={`relative ${isNew ? "phylo-arrive phylo-enter" : ""} ${open ? "bg-raised/40" : ""}`}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full gap-3 px-3 py-2.5 text-left transition-colors hover:bg-hover/40">
        <span className="relative z-[1] mt-px rounded-full ring-4 ring-panel">
          <Avatar engineer={commit.author} size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[12px] text-muted">
            <span className="truncate font-medium text-fg">{commit.author.name}</span>
            <span className="shrink-0">committed</span>
            <Mono className="shrink-0 rounded-[3px] bg-raised px-1 text-[11px] text-fg">r{commit.revision}</Mono>
            <SourceBadge commit={commit} />
            {isLatest && <span className="shrink-0 text-[10.5px] font-medium text-accent">Latest</span>}
            <time dateTime={commit.timestamp} title={new Date(commit.timestamp).toLocaleString()} className="ml-auto shrink-0 pl-2 font-mono text-[11px] text-faint">
              {timeAgo(commit.timestamp, now)}
            </time>
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug text-fg">{commit.message}</span>
          <span className="mt-1.5 flex items-center gap-1.5">
            <span className="flex min-w-0 flex-wrap gap-1">
              {deltas.slice(0, 3).map((d) => (
                <span key={d.componentId} className="inline-flex h-5 max-w-full items-center gap-1.5 rounded-[4px] border border-line bg-bg/40 px-1.5 text-[11px]">
                  <span className="truncate text-muted">{nodeName(index, d.componentId)}</span>
                  <Mono className="shrink-0 text-[10.5px] text-faint">
                    v{d.from ?? "—"}→<span className="text-fg">v{d.to ?? "—"}</span>
                  </Mono>
                </span>
              ))}
              {deltas.length > 3 && <span className="text-[11px] text-faint">+{deltas.length - 3}</span>}
            </span>
            <span className={`ml-auto shrink-0 text-[11.5px] ${tests ? "text-warn" : "text-faint"}`}>{plural(tests, "test")}</span>
            <ChevronRight size={13} aria-hidden className={`shrink-0 text-faint transition-transform ${open ? "rotate-90" : ""}`} />
          </span>
        </span>
      </button>
      {open && <CommitBody commit={commit} state={state} index={index} />}
    </li>
  );
}

function RunEntry({
  run,
  phase,
  index,
  now,
  revision,
  reportedResults,
}: {
  run: TestRun;
  phase: "started" | "finished";
  index: NodeIndex;
  now: number;
  revision: number;
  reportedResults: ReadonlyMap<string, TestResult>;
}) {
  const who = index.engineers.get(run.engineerId);
  const at = phase === "started" ? run.startedAt : (run.completedAt ?? run.startedAt);
  const display = phase === "started" ? "running" : runStatusToDisplay(run.status);
  const reported = phase === "finished" ? reportedResult(run, reportedResults) : undefined;
  const verb = phase === "started" ? "started" : reported ? `reported ${reported}` : run.status === "conflict" ? "reported" : `reported ${run.status}`;

  return (
    <li className="flex items-center gap-3 px-3 py-1.5">
      <span className="relative z-[1] grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line bg-panel ring-4 ring-panel">
        <StatusIcon status={phase === "started" ? "running" : display} size={11} />
      </span>
      <p className="min-w-0 flex-1 truncate text-[12px] text-muted">
        <span className="text-fg">{who?.name ?? run.engineerId}</span> {verb} <span className="text-fg">{nodeName(index, run.testId)}</span>
        {run.source === "rig" && <span className="ml-1.5 text-faint" title="Reported by a test rig through the ingestion API">· via rig</span>}
        {phase === "finished" && run.status === "conflict" && (
          <span className="ml-1.5 font-medium text-bad">· {supersededLabel(run, revision, reportedResults)?.toLowerCase() ?? "conflict"} · retest</span>
        )}
      </p>
      <time dateTime={at} className="shrink-0 font-mono text-[11px] text-faint">
        {timeAgo(at, now)}
      </time>
    </li>
  );
}

function CommitBody({ commit, state, index }: { commit: EngineeringCommit; state: ProjectState; index: NodeIndex }) {
  const changedIds = commit.changes.map((c) => c.componentId);
  const runs = latestRunByTest(state.testRuns);
  const downstream = commit.affectedComponentIds.filter((id) => !changedIds.includes(id));
  const retest = commit.affectedTestIds.reduce((s, id) => s + (index.tests.get(id)?.durationMinutes ?? 0), 0);

  const pathFor = (testId: string): string[] | null => {
    for (const source of changedIds) {
      const p = safeExplain(state, source, testId);
      if (p) return p;
    }
    const direct = changedIds.find((id) => directUpstream(state, testId).includes(id));
    return direct ? [direct, testId] : null;
  };

  return (
    <div className="flex flex-col gap-3 pr-3 pb-3 pl-[48px]">
      {commit.reason && (
        <p className="border-l-2 border-line pl-2.5 text-[12px] leading-relaxed text-muted">
          <span className="text-faint">Reason · </span>
          {commit.reason}
        </p>
      )}

      <div>
        <SectionLabel>Component versions</SectionLabel>
        <div className="overflow-hidden rounded-[6px] border border-line font-mono text-[11.5px]">
          {commitDeltas(commit).map((d) => {
            const change = commit.changes.find((c) => c.componentId === d.componentId);
            return (
              <div key={d.componentId} className="border-b border-line last:border-b-0">
                <div className="flex items-center gap-2 bg-bad/[0.07] px-2.5 py-1">
                  <span className="w-2 text-bad" aria-label="before">
                    −
                  </span>
                  <span className="min-w-0 flex-1 truncate font-sans text-muted">{nodeName(index, d.componentId)}</span>
                  <span className="text-muted">v{d.from ?? "—"}</span>
                </div>
                <div className="flex items-center gap-2 bg-ok/[0.07] px-2.5 py-1">
                  <span className="w-2 text-ok" aria-label="after">
                    +
                  </span>
                  <span className="min-w-0 flex-1 truncate font-sans text-fg">{nodeName(index, d.componentId)}</span>
                  {change && <span className="truncate font-sans text-[11px] text-faint">{change.action}</span>}
                  <span className="text-fg">v{d.to ?? "—"}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <SectionLabel right={retest > 0 ? <Mono className="text-[11px] text-faint">{formatMinutes(retest)} serial retest</Mono> : undefined}>
          Affected verification · {commit.affectedTestIds.length}
        </SectionLabel>
        {commit.affectedTestIds.length === 0 ? (
          <p className="text-[12px] text-muted">No verification depends on these components.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {commit.affectedTestIds.map((id) => {
              const test = index.tests.get(id);
              const running = runs.get(id)?.status === "running";
              const path = pathFor(id);
              return (
                <li key={id} className="flex flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <TestTag name={test?.name ?? id} status={running ? "running" : (test?.status ?? "pending")} title={id} />
                    <StatusPill status={running ? "running" : (test?.status ?? "pending")} />
                  </span>
                  {path && path.length > 2 && (
                    <span className="pl-1">
                      <PathChain path={path} index={index} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {downstream.length > 0 && (
        <p className="text-[12px] text-muted">
          <span className="text-faint">Downstream components · </span>
          {downstream.map((id) => nodeName(index, id)).join(", ")}
        </p>
      )}
    </div>
  );
}
