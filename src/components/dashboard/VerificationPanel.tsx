"use client";

import { AlertTriangle, ChevronRight, FlaskConical, Play } from "lucide-react";
import { useMemo, useState } from "react";

import type { ProjectState, TestResult, TestRun, VerificationStatus, VerificationTest } from "../../types";
import type { NodeIndex } from "./lib";
import { formatMinutes, invalidatingCommit, latestRunByTest, nodeName, sortCommitsDesc, timeAgo, versionDrift } from "./lib";
import { Avatar, Button, EmptyState, Mono, Panel, Segmented, StatusIcon, StatusPill, VersionChange, runStatusToDisplay } from "./ui";

type Filter = "all" | "stale" | "running";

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
  flash?: boolean;
}

export function VerificationPanel(props: Props) {
  const { state, index, flash } = props;
  const [filter, setFilter] = useState<Filter>("all");
  const latestRuns = useMemo(() => latestRunByTest(state.testRuns), [state.testRuns]);
  const running = state.testRuns.filter((r) => r.status === "running");
  const conflicted = running.filter((r) => versionDrift(r.componentVersions, index).length > 0);

  const order: Record<VerificationStatus, number> = { failed: 0, stale: 1, pending: 2, valid: 3 };
  const tests = [...state.tests]
    .filter((t) => (filter === "stale" ? t.status !== "valid" : filter === "running" ? latestRuns.get(t.id)?.status === "running" : true))
    .sort((a, b) => {
      const ra = latestRuns.get(a.id)?.status === "running" ? -1 : 0;
      const rb = latestRuns.get(b.id)?.status === "running" ? -1 : 0;
      return ra - rb || order[a.status] - order[b.status] || a.id.localeCompare(b.id);
    });

  return (
    <Panel
      id="section-tests"
      flash={flash}
      title="Verification"
      meta={`${state.tests.length} tests`}
      right={
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: "All" },
            { id: "stale", label: "Stale" },
            { id: "running", label: `Running${running.length ? ` ${running.length}` : ""}` },
          ]}
        />
      }
    >
      {state.tests.length === 0 ? (
        <EmptyState icon={<FlaskConical size={22} />} title="No verification tests defined">
          Tests come from the project&apos;s dependency model.
        </EmptyState>
      ) : (
        <div className="pb-3">
          {conflicted.map((run) => (
            <ConflictCallout key={run.id} run={run} state={state} index={index} />
          ))}
          <ul className="mt-1">
            {tests.map((test) => (
              <TestRow key={test.id} {...props} test={test} run={latestRuns.get(test.id)} />
            ))}
            {tests.length === 0 && <p className="px-4 py-6 text-center text-[12px] text-muted">Nothing in this view.</p>}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** Explains, while it is still running, why a test's pass will not count. */
function ConflictCallout({ run, state, index }: { run: TestRun; state: ProjectState; index: NodeIndex }) {
  const drift = versionDrift(run.componentVersions, index);
  const first = drift[0];
  const change = sortCommitsDesc(state.commits)
    .reverse()
    .find((c) => c.timestamp >= run.startedAt && drift.some((d) => c.changes.some((ch) => ch.componentId === d.componentId)));
  const minutesIn = change ? Math.max(0, Math.round((Date.parse(change.timestamp) - Date.parse(run.startedAt)) / 60000)) : null;
  const name = nodeName(index, first.componentId);

  return (
    <div className="mx-4 mt-3 flex gap-3 rounded-[10px] border border-warn/45 bg-warn/[0.06] px-3.5 py-3">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warn" />
      <div className="min-w-0 text-[12.5px] leading-relaxed">
        <p className="text-[13.5px] font-medium text-fg">
          {run.testId} pass result will not be valid
        </p>
        <p className="mt-0.5 text-muted">
          Started against <Mono className="text-fg">{first.componentId} v{first.from}</Mono>. {name} changed to{" "}
          <span className="text-warn">v{first.to}</span>
          {minutesIn !== null ? ` ${minutesIn === 0 ? "less than a minute" : `${minutesIn}m`} into the run` : " during the run"}
          {change ? ` (r${change.revision}, ${change.author.name.split(" ")[0]})` : ""}, so a pass only proves v{first.from} worked.
          {drift.length > 1 && ` ${drift.length - 1} more component${drift.length > 2 ? "s" : ""} also changed.`} Re-run required.
        </p>
      </div>
    </div>
  );
}

function TestRow({ test, run, state, index, now, actingEngineerId, busy, reportedResults, onStart, onComplete, selectedNodeId, onSelectNode }: Props & { test: VerificationTest; run?: TestRun }) {
  const [open, setOpen] = useState(false);
  const selected = selectedNodeId === test.id;
  const isRunning = run?.status === "running";
  const liveDrift = isRunning ? versionDrift(run.componentVersions, index) : [];
  const staleDrift = test.status === "stale" ? versionDrift(test.verifiedVersions, index) : [];
  const cause = test.status === "stale" ? invalidatingCommit(state, test.id) : null;
  const runner = run ? index.engineers.get(run.engineerId) : undefined;
  const lastConflict = run?.status === "conflict" ? run : undefined;
  const display = isRunning ? (liveDrift.length ? "conflict" : "running") : test.status;
  const expanded = open || selected;

  const subtitle = isRunning
    ? `${runner?.name ?? "Someone"} · started ${timeAgo(run.startedAt, now)}`
    : lastConflict && test.status !== "valid"
      ? "Last result invalid · hardware changed mid-run"
      : cause
        ? `Stale since r${cause.revision} · ${cause.author.name.split(" ")[0]}`
        : test.status === "failed"
          ? "Failing"
          : formatMinutes(test.durationMinutes);

  return (
    <li className={`border-b border-line-soft last:border-b-0 ${selected ? "bg-raised/60" : ""}`}>
      <div className="flex items-center gap-2.5 px-4 py-2">
        <button
          onClick={() => {
            setOpen(!expanded);
            onSelectNode(test.id);
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <StatusIcon status={display} />
          <span title={test.id} className="w-[64px] shrink-0 truncate font-mono text-[11.5px] text-faint">{test.id}</span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] text-fg">{test.name}</span>
            <span className={`block truncate text-[11.5px] ${lastConflict && !isRunning && test.status !== "valid" ? "text-warn" : "text-muted"}`}>{subtitle}</span>
          </span>
          <ChevronRight size={12} className={`ml-auto shrink-0 text-faint transition-transform ${expanded ? "rotate-90" : ""}`} />
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {isRunning ? (
            <>
              <Button variant="ok" disabled={busy || !actingEngineerId} onClick={() => onComplete(run.id, "passed")}>
                Pass
              </Button>
              <Button variant="bad" disabled={busy || !actingEngineerId} onClick={() => onComplete(run.id, "failed")}>
                Fail
              </Button>
            </>
          ) : (
            <Button disabled={busy || !actingEngineerId} onClick={() => onStart(test.id)} title={`Start ${test.name} (${formatMinutes(test.durationMinutes)})`}>
              <Play size={11} />
              {test.status === "valid" ? "Re-run" : "Start"}
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mx-4 mb-3 rounded-[8px] border border-line bg-raised/40 px-3 py-2.5 text-[12px]">
          <div className="flex items-center gap-2">
            <StatusPill status={display} />
            <Mono className="text-faint">{formatMinutes(test.durationMinutes)}</Mono>
          </div>
          <p className="mt-2 text-muted">{test.description}</p>

          {lastConflict && !isRunning && test.status !== "valid" && (
            <p className="mt-2 text-muted">
              {index.engineers.get(lastConflict.engineerId)?.name ?? "An engineer"} reported{" "}
              {reportedResults.get(lastConflict.id) ? <span className="text-fg">{reportedResults.get(lastConflict.id)}</span> : "a result"}, but{" "}
              {(lastConflict.conflictingComponentIds ?? []).map((id) => nodeName(index, id)).join(", ") || "relevant components"} changed while it ran. It is
              kept in history and does not validate the current configuration.
            </p>
          )}

          {test.status === "stale" && (
            <div className="mt-2.5">
              <p className="text-[11px] tracking-wide text-faint uppercase">Why it&apos;s stale</p>
              {staleDrift.length > 0 ? (
                <ul className="mt-1 flex flex-col gap-0.5">
                  {staleDrift.map((d) => (
                    <li key={d.componentId} className="flex items-center justify-between gap-2">
                      <span className="truncate">{nodeName(index, d.componentId)}</span>
                      <VersionChange from={d.from} to={d.to} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted">An upstream component changed after the last passing run.</p>
              )}
              {cause && (
                <p className="mt-1.5 flex items-center gap-1.5 text-muted">
                  <Avatar engineer={cause.author} size={16} />r{cause.revision} · {cause.message}
                </p>
              )}
            </div>
          )}
          <RunHistory runs={state.testRuns.filter((r) => r.testId === test.id)} index={index} now={now} />
        </div>
      )}
    </li>
  );
}

function RunHistory({ runs, index, now }: { runs: TestRun[]; index: NodeIndex; now: number }) {
  if (runs.length === 0) return <p className="mt-2 text-[11.5px] text-faint">No runs recorded yet.</p>;
  const sorted = [...runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5);
  return (
    <div className="mt-2.5">
      <p className="text-[11px] tracking-wide text-faint uppercase">Runs</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {sorted.map((r) => (
          <li key={r.id} className="flex items-center gap-1.5 text-[11.5px] text-muted">
            <StatusIcon status={runStatusToDisplay(r.status)} size={11} />
            <span className="truncate">{index.engineers.get(r.engineerId)?.name ?? r.engineerId}</span>
            <span className="ml-auto shrink-0 text-faint">{timeAgo(r.completedAt ?? r.startedAt, now)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
