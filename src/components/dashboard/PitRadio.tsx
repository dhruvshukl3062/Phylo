"use client";

import { ArrowRight, Check, Radio } from "lucide-react";

import type { EngineeringCommit, ProjectState } from "../../types";
import { VoiceBadge } from "./CommitTimeline";
import type { NodeIndex } from "./lib";
import { plural, commitDeltas, commitSource, nodeName, sortCommitsDesc, timeAgo } from "./lib";
import { Avatar, EmptyState, Mono, Panel, StatusIcon, runStatusToDisplay } from "./ui";

type Event =
  | { kind: "commit"; at: string; commit: EngineeringCommit }
  | { kind: "run"; at: string; runId: string; testId: string; engineerId: string; phase: "started" | "finished"; status: string };

function buildEvents(state: ProjectState, skipCommitId?: string): Event[] {
  const events: Event[] = state.commits.filter((c) => c.id !== skipCommitId).map((commit) => ({ kind: "commit", at: commit.timestamp, commit }));
  for (const r of state.testRuns) {
    events.push({ kind: "run", at: r.startedAt, runId: r.id, testId: r.testId, engineerId: r.engineerId, phase: "started", status: "running" });
    if (r.completedAt) events.push({ kind: "run", at: r.completedAt, runId: r.id, testId: r.testId, engineerId: r.engineerId, phase: "finished", status: r.status });
  }
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
}

function clock(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

/** Floating banner on the workspace while a just-received change propagates. */
export function PropagationBanner({ commit, index }: { commit: EngineeringCommit; index: NodeIndex }) {
  const changed = commit.changes.map((c) => nodeName(index, c.componentId)).join(", ");
  return (
    <div className="relative overflow-hidden rounded-[8px] border border-warn/40 bg-panel/95 px-3 py-2 shadow-[0_10px_40px_rgba(0,0,0,0.5)] backdrop-blur">
      <div className="flex items-center gap-2">
        <Avatar engineer={commit.author} size={20} />
        <p className="min-w-0 flex-1 truncate text-[12.5px]">
          <span className="font-medium">{commit.author.name}</span> <span className="text-muted">committed</span> {commit.message}
        </p>
        {commitSource(commit) === "voice" && <VoiceBadge />}
        <Mono className="text-faint">r{commit.revision}</Mono>
      </div>
      <p className="mt-1 text-[11.5px] text-muted">
        {changed} changed → <span className="text-warn">{plural(commit.affectedTestIds.length, "test")} invalidated</span>
      </p>
      <span className="phylo-sweep absolute bottom-0 left-0 h-[2px] w-full bg-warn" />
    </div>
  );
}

function FeaturedCommit({ commit, index, isNew, onOpen }: { commit: EngineeringCommit; index: NodeIndex; isNew: boolean; onOpen: () => void }) {
  const voice = commitSource(commit) === "voice";
  const deltas = commitDeltas(commit);
  const downstream = commit.affectedComponentIds.filter((id) => !commit.changes.some((c) => c.componentId === id)).length;
  return (
    <button
      onClick={onOpen}
      className={`mx-4 mt-4 block w-[calc(100%-2rem)] rounded-[10px] border px-4 py-3.5 text-left transition-colors hover:bg-raised/60 ${
        voice ? "border-voice/35 bg-voice/[0.04]" : "border-line bg-raised/40"
      } ${isNew ? "phylo-arrive" : ""}`}
    >
      <div className="flex items-center gap-2.5">
        <Avatar engineer={commit.author} size={26} />
        <span className="text-[13.5px] font-medium">{commit.author.name}</span>
        {voice && <VoiceBadge />}
        <Mono className="ml-auto text-faint">{clock(commit.timestamp)}</Mono>
      </div>
      <p className="mt-2.5 text-[14.5px] leading-snug text-fg">{commit.message}</p>
      {commit.reason && <p className="mt-1 text-[12px] text-muted">{commit.reason}</p>}
      <ul className="mt-3 flex flex-col gap-1.5 text-[12.5px] text-muted">
        <li className="flex items-center gap-2">
          <Check size={13} className="text-ok" />
          Committed <Mono className="text-fg">r{commit.revision}</Mono>
          {deltas[0] && (
            <span className="truncate">
              · {nodeName(index, deltas[0].componentId).toLowerCase()} v{deltas[0].from} → v{deltas[0].to}
              {deltas.length > 1 ? ` +${deltas.length - 1}` : ""}
            </span>
          )}
        </li>
        <li className="flex items-center gap-2">
          <ArrowRight size={13} className="text-warn" />
          <span>
            Propagated to <span className="text-fg">{plural(downstream, "component")}</span>, invalidated{" "}
            <span className="text-warn">{plural(commit.affectedTestIds.length, "test")}</span>
          </span>
        </li>
      </ul>
    </button>
  );
}

export function PitRadio({
  state,
  index,
  now,
  newCommitIds,
  live,
  onOpenCommit,
  flash,
}: {
  state: ProjectState;
  index: NodeIndex;
  now: number;
  newCommitIds: Set<string>;
  live: boolean;
  onOpenCommit: (id: string) => void;
  flash?: boolean;
}) {
  const featured = sortCommitsDesc(state.commits)[0];
  const events = buildEvents(state, featured?.id);

  return (
    <Panel
      id="section-activity"
      flash={flash}
      title="Voice activity"
      meta="via VoiceOS"
      right={
        <span className="flex items-center gap-1.5 text-[12px] text-run">
          <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-run" : "bg-faint"}`} />
          {live ? "Live" : "Offline"}
        </span>
      }
    >
      {!featured && events.length === 0 ? (
        <EmptyState icon={<Radio size={20} />} title="Quiet on the radio">
          Say a change into VoiceOS, like &ldquo;I replaced the front-left drive motor,&rdquo; and it appears here with who said it and what it
          invalidated.
        </EmptyState>
      ) : (
        <>
          {featured && <FeaturedCommit commit={featured} index={index} isNew={newCommitIds.has(featured.id)} onOpen={() => onOpenCommit(featured.id)} />}
          <ul className="py-2">
            {events.map((ev) => {
              if (ev.kind === "commit") {
                const c = ev.commit;
                return (
                  <li key={`c-${c.id}`} className={newCommitIds.has(c.id) ? "phylo-arrive" : undefined}>
                    <button onClick={() => onOpenCommit(c.id)} className="flex w-full gap-3 px-4 py-2 text-left hover:bg-raised/60">
                      <Avatar engineer={c.author} size={26} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[13px]">
                          <span>{c.author.name}</span>
                          <span className="text-muted">committed</span>
                          <Mono className="text-fg">r{c.revision}</Mono>
                          {commitSource(c) === "voice" && <VoiceBadge />}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-faint">
                          {timeAgo(ev.at, now)} · {c.message}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              }
              const who = index.engineers.get(ev.engineerId);
              const display = runStatusToDisplay(ev.status as never);
              const verb = ev.phase === "started" ? "started" : ev.status === "conflict" ? "reported (conflict)" : `reported ${ev.status}`;
              return (
                <li key={`r-${ev.runId}-${ev.phase}`} className="flex gap-3 px-4 py-2">
                  {who ? <Avatar engineer={who} size={26} /> : <span className="w-[26px]" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px]">
                      <span>{who?.name.split(" ")[0] ?? ev.engineerId}</span>
                      <span className="text-muted">{verb}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[12px]" style={{ color: ev.phase === "started" ? "var(--color-run)" : undefined }}>
                        {ev.phase === "finished" && <StatusIcon status={display} size={12} />}
                        {ev.testId}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-faint">
                      {timeAgo(ev.at, now)} · {nodeName(index, ev.testId)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Panel>
  );
}
