"use client";

import { GitCommitHorizontal, Mic } from "lucide-react";

import type { EngineeringCommit, ProjectState } from "../../types";
import type { NodeIndex } from "./lib";
import { plural, commitDeltas, commitSource, directUpstream, formatMinutes, latestRunByTest, nodeName, safeExplain, shortId, sortCommitsDesc, timeAgo } from "./lib";
import { Avatar, EmptyState, Mono, Panel, TestChip } from "./ui";

export function VoiceBadge() {
  return (
    <span title="Created through VoiceOS" className="inline-flex items-center gap-1 rounded-[4px] border border-voice/40 px-1 text-[10.5px] font-medium text-voice">
      <Mic size={10} />
      voice
    </span>
  );
}

export function PathChain({ path, index }: { path: string[]; index: NodeIndex }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
      {path.map((id, i) => (
        <span key={`${id}-${i}`} className="flex items-center gap-1">
          {i > 0 && <span className="text-faint">→</span>}
          <span className={i === 0 ? "text-warn" : i === path.length - 1 ? "text-fg" : "text-muted"}>{nodeName(index, id)}</span>
        </span>
      ))}
    </div>
  );
}

export function CommitTimeline({
  state,
  index,
  now,
  newCommitIds,
  selectedId,
  onSelect,
  flash,
}: {
  state: ProjectState;
  index: NodeIndex;
  now: number;
  newCommitIds: Set<string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  flash?: boolean;
}) {
  const commits = sortCommitsDesc(state.commits);
  const openId = selectedId ?? commits[0]?.id ?? null;

  return (
    <Panel id="section-commits" flash={flash} title="Commit history" meta={`rev ${state.revision} · ${commits.length} commits`}>
      {commits.length === 0 ? (
        <EmptyState icon={<GitCommitHorizontal size={22} />} title="No engineering commits yet">
          When an engineer reports a change through VoiceOS, it lands here as an attributed commit with the tests it invalidated.
        </EmptyState>
      ) : (
        <ol className="flex flex-col gap-2 p-3">
          {commits.map((commit) => {
            const open = commit.id === openId;
            const isNew = newCommitIds.has(commit.id);
            return (
              <li
                key={commit.id}
                className={`overflow-hidden rounded-[10px] border transition-colors ${open ? "border-line bg-raised/40" : "border-transparent hover:border-line-soft hover:bg-raised/30"} ${
                  isNew ? "phylo-arrive" : ""
                }`}
              >
                <button onClick={() => onSelect(open ? "__none__" : commit.id)} className="flex w-full gap-3 px-3 py-2.5 text-left">
                  <Avatar engineer={commit.author} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span className={`flex-1 text-[13.5px] leading-snug ${open ? "font-medium" : ""}`}>{commit.message}</span>
                      {isNew && <span className="shrink-0 rounded-[4px] bg-voice px-1.5 py-px text-[10px] font-semibold text-bg">NEW</span>}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
                      <Mono className="text-faint">{shortId(commit.id)}</Mono>
                      <span className="text-faint">·</span>
                      {commit.author.name}
                      <span className="text-faint">·</span>
                      <span title={commit.timestamp}>{timeAgo(commit.timestamp, now)}</span>
                      {commitSource(commit) === "voice" && <VoiceBadge />}
                      {!open && (
                        <span className={`ml-auto text-[11.5px] ${commit.affectedTestIds.length ? "text-warn" : "text-faint"}`}>
                          {plural(commit.affectedTestIds.length, "test")}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
                {open && <CommitBody commit={commit} state={state} index={index} />}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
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
    <div className="border-t border-line-soft px-3 pt-2.5 pb-3 pl-[50px]">
      {commit.reason && <p className="mb-2.5 text-[12px] text-muted">{commit.reason}</p>}

      <p className="mb-1.5 text-[11px] tracking-wide text-faint uppercase">Component versions</p>
      <div className="overflow-hidden rounded-[6px] font-mono text-[12px]">
        {commitDeltas(commit).map((d) => {
          const change = commit.changes.find((c) => c.componentId === d.componentId);
          return (
            <div key={d.componentId}>
              <div className="flex items-center gap-2 bg-bad/[0.08] px-2.5 py-1">
                <span className="text-bad">−</span>
                <span className="flex-1 truncate text-muted">{d.componentId}</span>
                <span className="text-muted">v{d.from ?? "—"}</span>
              </div>
              <div className="flex items-center gap-2 bg-ok/[0.08] px-2.5 py-1">
                <span className="text-ok">+</span>
                <span className="flex-1 truncate text-fg">{d.componentId}</span>
                {change && <span className="truncate font-sans text-[11px] text-faint">{change.action}</span>}
                <span className="text-fg">v{d.to ?? "—"}</span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-3 mb-1.5 flex items-center text-[11px] tracking-wide text-faint uppercase">
        Affected tests · {commit.affectedTestIds.length}
        {retest > 0 && <span className="ml-auto font-mono normal-case">{formatMinutes(retest)} retest</span>}
      </p>
      {commit.affectedTestIds.length === 0 ? (
        <p className="text-[12px] text-muted">No verification depends on these components.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {commit.affectedTestIds.map((id) => {
              const test = index.tests.get(id);
              const running = runs.get(id)?.status === "running";
              return (
                <span key={id} title={test?.name}>
                  <TestChip id={id} status={running ? "running" : (test?.status ?? "pending")} running={running} />
                </span>
              );
            })}
          </div>
          <ul className="mt-2.5 flex flex-col gap-1">
            {commit.affectedTestIds.map((id) => {
              const path = pathFor(id);
              return path && path.length > 2 ? (
                <li key={id}>
                  <PathChain path={path} index={index} />
                </li>
              ) : null;
            })}
          </ul>
        </>
      )}

      {downstream.length > 0 && (
        <p className="mt-2.5 text-[12px] text-muted">
          <span className="text-faint">Downstream · </span>
          {downstream.map((id) => nodeName(index, id)).join(", ")}
        </p>
      )}
    </div>
  );
}
