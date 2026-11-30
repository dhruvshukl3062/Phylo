"use client";

import { AlertTriangle, ChevronRight, FlaskConical, Play } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import type { ProjectState, TestResult, TestRun, VerificationStatus, VerificationTest } from "../../types";
import type { NodeIndex, VerificationConflict } from "./lib";
import { formatMinutes, invalidatingCommit, latestRunByTest, nodeName, reportedResult, sortCommitsDesc, supersededLabel, timeAgo, verificationConflicts, versionDrift } from "./lib";
import type { TestFilter } from "./Shell";
import { Avatar, Button, EmptyState, Mono, PanelHeader, SectionLabel, Segmented, StatusIcon, StatusPill, VersionChange, runStatusToDisplay } from "./ui";

interface Props {
  state: ProjectState;
  index: NodeIndex;
  now: number;
  actingEngineerId: string;
  busy: boolean;
  reportedResults: Map<string, TestResult>;
  onStart: (testId: string) => void;
  onComplete: (runId: string, result: TestResult) => void;
  selectedNodeId?: string;
  onSelectNode: (id: string) => void;
  filter?: TestFilter;
  onFilter?: (f: TestFilter) => void;
  headerRight?: ReactNode;
}

const ROW_GRID = "grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 @xl:grid-cols-[100px_minmax(0,1fr)_64px_140px_auto]";

export function VerificationPanel(props: Props) {
  const { state, index, now, reportedResults, headerRight } = props;
  const [localFilter, setLocalFilter] = useState<TestFilter>("all");
  const filter = props.filter ?? localFilter;
  const setFilter = props.onFilter ?? setLocalFilter;
  const latestRuns = useMemo(() => latestRunByTest(state.testRuns), [state.testRuns]);
  const conflicts = useMemo(() => verificationConflicts(state, index), [state, index]);
  const runningCount = state.testRuns.filter((r) => r.status === "running").length;
  const staleCount = state.tests.filter((t) => t.status === "stale").length;
  const failedCount = state.tests.filter((t) => t.status === "failed").length;

  const order: Record<VerificationStatus, number> = { failed: 0, stale: 1, pending: 2, valid: 3 };
  const tests = [...state.tests]
    .filter((t) =>
      filter === "stale" ? t.status === "stale" : filter === "failed" ? t.status === "failed" : filter === "running" ? latestRuns.get(t.id)?.status === "running" : true,
    )
    .sort((a, b) => {
      const ra = latestRuns.get(a.id)?.status === "running" ? -1 : 0;
      const rb = latestRuns.get(b.id)?.status === "running" ? -1 : 0;
      return ra - rb || order[a.status] - order[b.status] || a.name.localeCompare(b.name);
    });

  const count = (n: number) => (n ? <span className="ml-1 font-mono text-[10.5px] opacity-70">{n}</span> : null);

  return (
    <section id="section-tests" aria-label="Verification" className="@container flex h-full min-h-0 min-w-0 flex-col bg-panel">
      <PanelHeader
        title="Verification"
        meta={`${state.tests.length} tests`}
        right={
          <>
            <Segmented
              label="Filter verification"
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: "All" },
                { id: "stale", label: <>Stale{count(staleCount)}</> },
                { id: "failed", label: <>Failed{count(failedCount)}</> },
                { id: "running", label: <>Running{count(runningCount)}</> },
              ]}
            />
            {headerRight}
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {state.tests.length === 0 ? (
          <EmptyState icon={<FlaskConical size={22} />} title="No verification tests defined">
            Tests come from the project&apos;s dependency model.
          </EmptyState>
        ) : (
          <>
            {conflicts.length > 0 && (
              <div className="flex flex-col gap-2 border-b border-line p-3">
                {conflicts.map((c) => (
                  <ConflictCard key={c.run.id} conflict={c} state={state} index={index} now={now} reportedResults={reportedResults} />
                ))}
              </div>
            )}
            <div role="table" aria-label="Verification tests">
              <div role="row" className={`${ROW_GRID} sticky top-0 z-[1] border-b border-line bg-panel px-3 py-1.5 text-[11px] text-faint`}>
                <span role="columnheader">Status</span>
                <span role="columnheader">Verification</span>
                <span role="columnheader" className="hidden @xl:block">
                  Duration
                </span>
                <span role="columnheader" className="hidden @xl:block">
                  Engineer
                </span>
                <span role="columnheader" className="text-right">
                  <span className="sr-only">Actions</span>
                </span>
              </div>
              <div role="rowgroup">
                {tests.map((test) => (
                  <TestRow key={test.id} {...props} test={test} run={latestRuns.get(test.id)} />
                ))}
              </div>
              {tests.length === 0 && <p className="px-4 py-6 text-center text-[12px] text-muted">No tests match this filter.</p>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function ConflictCard({
  conflict,
  state,
  index,
  now,
  reportedResults,
}: {
  conflict: VerificationConflict;
  state: ProjectState;
  index: NodeIndex;
  now: number;
  reportedResults: ReadonlyMap<string, TestResult>;
}) {
  const { run, live, drift } = conflict;
  const test = index.tests.get(run.testId);
  const engineer = index.engineers.get(run.engineerId);
  const reported = live ? undefined : reportedResult(run, reportedResults);
  const change = sortCommitsDesc(state.commits)
    .reverse()
    .find((c) => c.timestamp >= run.startedAt && drift.some((d) => c.changes.some((ch) => ch.componentId === d.componentId)));
  const superseded = live ? null : supersededLabel(run, state.revision, reportedResults);
  const minutesIn = change ? Math.max(0, Math.round((Date.parse(change.timestamp) - Date.parse(run.startedAt)) / 60000)) : null;

  return (
    <div className="overflow-hidden rounded-[6px] border border-bad/30 bg-bad/[0.04]">
      <div className="flex items-center gap-2 px-3 py-2">
        <AlertTriangle size={13} className="shrink-0 text-bad" />
        <p className="min-w-0 truncate text-[12.5px]">
          <span className="font-medium text-fg">{superseded ?? "Verification conflict"}</span>
          <span className="text-muted"> · {test?.name ?? run.testId}</span>
        </p>
        <span className="ml-auto shrink-0 font-mono text-[11px] text-faint">
          {live ? `running · ${engineer?.name.split(" ")[0] ?? ""}` : `reported ${timeAgo(run.completedAt ?? run.startedAt, now)}`}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-px border-y border-bad/20 bg-bad/20 @lg:grid-cols-4">
        <Cell label="Reported result">
          {live ? (
            <span className="text-muted">In progress</span>
          ) : reported ? (
            <StatusPill status={reported === "passed" ? "valid" : "failed"} label={reported === "passed" ? "Passed" : "Failed"} />
          ) : (
            <span className="text-muted">Not recorded</span>
          )}
        </Cell>
        <Cell label="Run status">{live ? <StatusPill status="running" label="Running · drifted" /> : <StatusPill status="conflict" />}</Cell>
        <Cell label="Current status">{test ? <StatusPill status={test.status} /> : <span className="text-muted">—</span>}</Cell>
        <Cell label="Captured → current">
          <span className="flex flex-col gap-0.5">
            {drift.length === 0 ? (
              <span className="text-muted">—</span>
            ) : (
              drift.slice(0, 2).map((d) => (
                <span key={d.componentId} className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-[11.5px] text-muted">{nodeName(index, d.componentId)}</span>
                  <VersionChange from={d.from} to={d.to} />
                </span>
              ))
            )}
          </span>
        </Cell>
      </dl>
      <p className="px-3 py-2 text-[11.5px] leading-relaxed text-muted">
        {drift[0] ? nodeName(index, drift[0].componentId) : "A relevant component"} changed
        {minutesIn !== null ? ` ${minutesIn === 0 ? "under a minute" : `${minutesIn}m`} into the run` : " during the run"}
        {change ? ` (r${change.revision} by ${change.author.name.split(" ")[0]})` : ""}.{" "}
        {live ? "A pass now would only prove the captured configuration." : "The result is kept in history but does not validate the current configuration."}{" "}
        <span className="text-fg">Retest required.</span>
      </p>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-panel px-3 py-2">
      <dt className="mb-1 text-[10.5px] text-faint">{label}</dt>
      <dd className="min-w-0 text-[12px]">{children}</dd>
    </div>
  );
}

function TestRow({
  test,
  run,
  state,
  index,
  now,
  actingEngineerId,
  busy,
  reportedResults,
  onStart,
  onComplete,
  selectedNodeId,
  onSelectNode,
}: Props & { test: VerificationTest; run?: TestRun }) {
  const [open, setOpen] = useState(false);
  const selected = selectedNodeId === test.id;
  const isRunning = run?.status === "running";
  const liveDrift = isRunning ? versionDrift(run.componentVersions, index) : [];
  const staleDrift = test.status === "stale" ? versionDrift(test.verifiedVersions, index) : [];
  const cause = test.status === "stale" ? invalidatingCommit(state, test.id) : null;
  const engineer = run ? index.engineers.get(run.engineerId) : undefined;
  const lastConflict = run?.status === "conflict" && test.status !== "valid" ? run : undefined;
  const display = isRunning ? (liveDrift.length ? "conflict" : "running") : lastConflict ? "conflict" : test.status;
  const expanded = open || selected;
  const rail =
    display === "conflict" || test.status === "failed"
      ? "shadow-[inset_2px_0_0_var(--color-bad)]"
      : test.status === "stale"
        ? "shadow-[inset_2px_0_0_var(--color-warn)]"
        : "";

  const subtitle = isRunning
    ? liveDrift.length
      ? "Hardware changed during this run"
      : `Started ${timeAgo(run.startedAt, now)}`
    : lastConflict
      ? `${supersededLabel(lastConflict, state.revision, reportedResults) ?? "Last result conflicted with current hardware"} · retest`
      : cause
        ? `Stale since r${cause.revision} · ${cause.author.name.split(" ")[0]}`
        : test.status === "failed"
          ? "Last run failed"
          : test.status === "valid" && run?.completedAt
            ? `Verified ${timeAgo(run.completedAt, now)}`
            : test.status === "pending"
              ? "Never verified"
              : "";

  return (
    <div role="row" className={`border-b border-line-soft last:border-b-0 ${selected ? "bg-raised/50" : ""} ${rail}`}>
      <div className={`${ROW_GRID} px-3 py-2`}>
        <span role="cell">
          <StatusPill status={display} label={display === "conflict" && isRunning ? "Drifted" : undefined} />
        </span>
        <span role="cell" className="min-w-0">
          <button
            type="button"
            aria-expanded={expanded}
            title={test.id}
            onClick={() => {
              setOpen(!expanded);
              onSelectNode(test.id);
            }}
            className="flex w-full min-w-0 items-center gap-1.5 text-left"
          >
            <span className="min-w-0">
              <span className="block truncate text-[13px] text-fg">{test.name}</span>
              {subtitle && (
                <span className={`block truncate text-[11.5px] ${display === "conflict" ? "text-bad" : test.status === "stale" ? "text-warn/90" : "text-faint"}`}>{subtitle}</span>
              )}
            </span>
            <ChevronRight size={12} aria-hidden className={`ml-auto shrink-0 text-faint transition-transform ${expanded ? "rotate-90" : ""}`} />
          </button>
        </span>
        <span role="cell" className="hidden font-mono text-[11.5px] text-muted @xl:block">
          {formatMinutes(test.durationMinutes)}
        </span>
        <span role="cell" className="hidden min-w-0 items-center gap-1.5 text-[12px] text-muted @xl:flex">
          {engineer ? (
            <>
              <Avatar engineer={engineer} size={18} />
              <span className="truncate">{engineer.name.split(" ")[0]}</span>
              {isRunning && <span className="shrink-0 text-[10.5px] text-run">running</span>}
            </>
          ) : (
            <span className="text-faint">—</span>
          )}
        </span>
        <span role="cell" className="flex shrink-0 items-center justify-end gap-1">
          {isRunning ? (
            <>
              <Button variant="ok" disabled={busy || !actingEngineerId} onClick={() => onComplete(run.id, "passed")} ariaLabel={`Report ${test.name} passed`}>
                Pass
              </Button>
              <Button variant="bad" disabled={busy || !actingEngineerId} onClick={() => onComplete(run.id, "failed")} ariaLabel={`Report ${test.name} failed`}>
                Fail
              </Button>
            </>
          ) : (
            <Button disabled={busy || !actingEngineerId} onClick={() => onStart(test.id)} title={`Start ${test.name} (${formatMinutes(test.durationMinutes)})`}>
              <Play size={10} aria-hidden />
              {test.status === "valid" ? "Re-run" : "Start"}
            </Button>
          )}
        </span>
      </div>

      {expanded && (
        <div className="mx-3 mb-3 grid gap-3 rounded-[6px] border border-line bg-bg/40 px-3 py-2.5 text-[12px] @xl:ml-[124px]">
          <div className="flex flex-wrap items-center gap-2">
            <Mono className="text-faint">{test.id}</Mono>
            <span className="text-faint">·</span>
            <Mono className="text-faint">{formatMinutes(test.durationMinutes)}</Mono>
          </div>
          {test.description && <p className="text-muted">{test.description}</p>}

          {lastConflict && (
            <p className="text-muted">
              {index.engineers.get(lastConflict.engineerId)?.name ?? "An engineer"} reported{" "}
              <span className="text-fg">{reportedResult(lastConflict, reportedResults) ?? "a result"}</span>, but{" "}
              {(lastConflict.conflictingComponentIds ?? []).map((id) => nodeName(index, id)).join(", ") || "relevant components"} changed while it ran. It is kept in history and
              does not validate the current configuration.
            </p>
          )}

          {test.status === "stale" && (
            <div>
              <SectionLabel>Why it&apos;s stale</SectionLabel>
              {staleDrift.length > 0 ? (
                <ul className="flex flex-col gap-0.5">
                  {staleDrift.map((d) => (
                    <li key={d.componentId} className="flex items-center justify-between gap-2">
                      <span className="truncate">{nodeName(index, d.componentId)}</span>
                      <VersionChange from={d.from} to={d.to} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted">An upstream component changed after the last passing run.</p>
              )}
              {cause && (
                <p className="mt-1.5 flex items-center gap-1.5 text-muted">
                  <Avatar engineer={cause.author} size={16} />
                  <Mono className="text-fg">r{cause.revision}</Mono> {cause.message}
                </p>
              )}
            </div>
          )}
          <RunHistory runs={state.testRuns.filter((r) => r.testId === test.id)} index={index} now={now} reportedResults={reportedResults} />
        </div>
      )}
    </div>
  );
}

function RunHistory({ runs, index, now, reportedResults }: { runs: TestRun[]; index: NodeIndex; now: number; reportedResults: ReadonlyMap<string, TestResult> }) {
  if (runs.length === 0) return <p className="text-[11.5px] text-faint">No runs recorded yet.</p>;
  const sorted = [...runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5);
  return (
    <div>
      <SectionLabel>Recent runs</SectionLabel>
      <ul className="flex flex-col gap-1">
        {sorted.map((r) => {
          const reported = r.status === "conflict" ? reportedResult(r, reportedResults) : undefined;
          return (
            <li key={r.id} className="flex items-center gap-1.5 text-[11.5px] text-muted">
              <StatusIcon status={runStatusToDisplay(r.status)} size={11} />
              <span className="truncate">{index.engineers.get(r.engineerId)?.name ?? r.engineerId}</span>
              <span className="text-faint">
                · {r.status}
                {reported ? ` (reported ${reported})` : ""}
              </span>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-faint">{timeAgo(r.completedAt ?? r.startedAt, now)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
