"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";

import type { ProjectState } from "../../types";
import { VoiceBadge } from "./CommitTimeline";
import type { NodeIndex } from "./lib";
import { commitSource, directDependents, directUpstream, invalidatingCommit, nodeName, sortCommitsDesc, timeAgo } from "./lib";
import { Button, Mono, STATUS_META, StatusPill } from "./ui";

export function NodeInspector({
  id,
  state,
  index,
  now,
  onClose,
  onSimulate,
  onOpenTests,
}: {
  id: string;
  state: ProjectState;
  index: NodeIndex;
  now: number;
  onClose: () => void;
  onSimulate: (id: string) => void;
  onOpenTests: () => void;
}) {
  const component = index.components.get(id);
  const test = index.tests.get(id);
  if (!component && !test) return null;

  const lastChange = component ? sortCommitsDesc(state.commits).find((c) => c.changes.some((ch) => ch.componentId === id)) : null;
  const stale = test?.status === "stale" ? invalidatingCommit(state, id) : null;
  const dotColor = test ? STATUS_META[test.status].color : lastChange && lastChange.affectedTestIds.some((t) => index.tests.get(t)?.status === "stale") ? "var(--color-warn)" : "var(--color-ok)";

  return (
    <div className="absolute bottom-14 left-4 z-20 w-[268px] max-w-[calc(100%-2rem)] rounded-[10px] border border-line bg-panel/95 p-3 text-[12.5px] shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur">
      <div className="flex items-center gap-2.5">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dotColor }} />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{component?.name ?? test?.name}</span>
        <Mono className="max-w-[90px] truncate text-faint">{id}</Mono>
        <button onClick={onClose} className="text-faint hover:text-fg" title="Close">
          <X size={14} />
        </button>
      </div>

      <dl className="mt-2 flex flex-col gap-1.5 text-[12.5px]">
        {component && (
          <>
            <Row label="Version">
              {lastChange && lastChange.beforeVersions[id] !== undefined ? (
                <Mono className="text-[12px]">
                  <span className="text-faint line-through">v{lastChange.beforeVersions[id]}</span> → <span className="text-warn">v{component.version}</span>
                </Mono>
              ) : (
                <Mono className="text-[12px]">v{component.version}</Mono>
              )}
            </Row>
            <Row label={lastChange ? "Downstream" : "Feeds"}>
              <Mono className="text-[12px]">
                {lastChange ? lastChange.affectedComponentIds.filter((c) => c !== id).length : directDependents(state, id).length} components
              </Mono>
            </Row>
            {lastChange && (
              <Row label="Tests invalidated">
                <span className="text-warn">{lastChange.affectedTestIds.length}</span>
              </Row>
            )}
            {lastChange && (
              <Row label="Changed by">
                <span className="flex items-center gap-1.5 text-voice">
                  {lastChange.author.name.split(" ")[0]}
                  <span className="text-faint">· {timeAgo(lastChange.timestamp, now)}</span>
                  {commitSource(lastChange) === "voice" && <VoiceBadge />}
                </span>
              </Row>
            )}
            {!lastChange && <Row label="Depends on">{directUpstream(state, id).map((x) => nodeName(index, x)).join(", ") || "—"}</Row>}
          </>
        )}
        {test && (
          <>
            <Row label="Status">
              <StatusPill status={test.status} />
            </Row>
            <Row label="Duration">
              <Mono className="text-[12px]">{test.durationMinutes} min</Mono>
            </Row>
            <Row label="Depends on">{directUpstream(state, id).map((x) => nodeName(index, x)).join(", ") || "—"}</Row>
            {stale && (
              <Row label="Invalidated by">
                <span>
                  r{stale.revision} · {stale.author.name.split(" ")[0]}
                </span>
              </Row>
            )}
          </>
        )}
      </dl>

      <div className="mt-2.5 flex gap-1.5">
        {component && <Button onClick={() => onSimulate(id)}>Simulate a change</Button>}
        {test && <Button onClick={onOpenTests}>Open in verification</Button>}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right">{children}</dd>
    </div>
  );
}
