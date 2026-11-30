"use client";

import { Beaker, FlaskConical, X } from "lucide-react";
import type { ReactNode } from "react";

import type { ProjectState } from "../../types";
import { VoiceBadge } from "./Activity";
import type { NodeIndex } from "./lib";
import { commitSource, directDependents, directUpstream, invalidatingCommit, nodeName, sortCommitsDesc, timeAgo } from "./lib";
import { Button, IconButton, Mono, STATUS_META, StatusPill } from "./ui";

/** Compact strip attached under the graph describing the selected node. */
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
  const dotColor = test ? STATUS_META[test.status].color : lastChange ? "var(--color-accent)" : "var(--color-faint)";
  const upstream = directUpstream(state, id).map((x) => nodeName(index, x));

  return (
    <div className="phylo-enter flex h-11 shrink-0 items-center gap-3 overflow-hidden border-t border-line bg-raised/60 px-3 text-[12px]" aria-live="polite">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} aria-hidden />
      <span className="min-w-0 shrink truncate font-medium text-fg">{component?.name ?? test?.name}</span>
      {component && <span className="hidden shrink-0 text-faint xl:inline">{component.category}</span>}

      <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden text-muted">
        {component && (
          <>
            <Fact label="Version">
              {lastChange && lastChange.beforeVersions[id] !== undefined ? (
                <Mono>
                  <span className="text-faint line-through">v{lastChange.beforeVersions[id]}</span> <span className="text-accent">v{component.version}</span>
                </Mono>
              ) : (
                <Mono className="text-fg">v{component.version}</Mono>
              )}
            </Fact>
            <Fact label={lastChange ? "Downstream" : "Feeds"}>
              <Mono className="text-fg">{lastChange ? lastChange.affectedComponentIds.filter((c) => c !== id).length : directDependents(state, id).length}</Mono>
            </Fact>
            {lastChange && (
              <>
                <Fact label="Invalidated">
                  <Mono className="text-warn">{lastChange.affectedTestIds.length}</Mono>
                </Fact>
                <span className="hidden shrink-0 items-center gap-1.5 2xl:flex">
                  <span className="text-faint">by</span> {lastChange.author.name.split(" ")[0]} <span className="text-faint">{timeAgo(lastChange.timestamp, now)}</span>
                  {commitSource(lastChange) === "voice" && <VoiceBadge />}
                </span>
              </>
            )}
          </>
        )}
        {test && (
          <>
            <StatusPill status={test.status} />
            <Mono className="shrink-0 text-faint">{test.durationMinutes} min</Mono>
            {stale && (
              <span className="shrink-0 truncate">
                <span className="text-faint">since</span> r{stale.revision} · {stale.author.name.split(" ")[0]}
              </span>
            )}
            {upstream.length > 0 && (
              <span className="hidden min-w-0 truncate 2xl:inline">
                <span className="text-faint">depends on</span> {upstream.join(", ")}
              </span>
            )}
          </>
        )}
      </div>

      {component && (
        <Button variant="sim" onClick={() => onSimulate(id)}>
          <Beaker size={11} aria-hidden /> Simulate change
        </Button>
      )}
      {test && (
        <Button onClick={onOpenTests}>
          <FlaskConical size={11} aria-hidden /> Open in verification
        </Button>
      )}
      <IconButton label="Clear selection" onClick={onClose}>
        <X size={13} />
      </IconButton>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <span className="text-faint">{label}</span>
      {children}
    </span>
  );
}
