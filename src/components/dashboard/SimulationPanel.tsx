"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { ComponentChange, ProjectState, SimulationResult } from "../../types";
import { PathChain } from "./CommitTimeline";
import type { NodeIndex } from "./lib";
import { formatMinutes, nodeName } from "./lib";
import { Button, Mono, Panel, TestChip } from "./ui";

const ACTIONS = ["replaced", "adjusted", "repaired", "upgraded"] as const;

export interface SimulationSelection {
  componentIds: string[];
  action: string;
}

export function SimulationPanel({
  state,
  index,
  selection,
  onSelection,
  simulate,
  onResult,
  onCommit,
  canCommit,
  busy,
  flash,
}: {
  state: ProjectState;
  index: NodeIndex;
  selection: SimulationSelection;
  onSelection: (s: SimulationSelection) => void;
  simulate: (changes: ComponentChange[]) => Promise<SimulationResult>;
  onResult: (r: SimulationResult | null) => void;
  onCommit: (changes: ComponentChange[], message: string) => Promise<void>;
  canCommit: boolean;
  busy: boolean;
  flash?: boolean;
}) {
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [picking, setPicking] = useState(false);

  const changes: ComponentChange[] = useMemo(
    () => selection.componentIds.map((componentId) => ({ componentId, action: selection.action })),
    [selection],
  );

  useEffect(() => {
    setConfirming(false);
    if (changes.length === 0) {
      setResult(null);
      setError(null);
      onResult(null);
      return;
    }
    let cancelled = false;
    setRunning(true);
    const id = setTimeout(() => {
      simulate(changes)
        .then((r) => {
          if (cancelled) return;
          setResult(r);
          setError(null);
          onResult(r);
        })
        .catch((e: unknown) => {
          if (cancelled) return;
          setResult(null);
          onResult(null);
          setError(e instanceof Error ? e.message : "Simulation unavailable");
        })
        .finally(() => !cancelled && setRunning(false));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes, state.stateVersion]);

  const toggle = (id: string) =>
    onSelection({
      ...selection,
      componentIds: selection.componentIds.includes(id) ? selection.componentIds.filter((x) => x !== id) : [...selection.componentIds, id],
    });

  const currentlyValid = result ? result.affectedTestIds.filter((id) => index.tests.get(id)?.status === "valid").length : 0;
  const verb = selection.action.charAt(0).toUpperCase() + selection.action.slice(1);
  const message =
    selection.componentIds.length === 1 ? `${verb} ${nodeName(index, selection.componentIds[0]).toLowerCase()}` : `${verb} ${selection.componentIds.length} components`;

  return (
    <Panel
      id="section-simulate"
      flash={flash}
      title="Simulation"
      meta={<span className="rounded-[4px] border border-dashed border-line px-1.5 py-px tracking-widest text-muted uppercase">Hypothetical</span>}
      right={<span className="hidden text-[12px] text-faint 2xl:inline">Never modifies real state</span>}
    >
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-3">
          <div className="flex items-center gap-2">
            <p className="text-[12.5px] text-muted">What if these components are</p>
            <select
              value={selection.action}
              onChange={(e) => onSelection({ ...selection, action: e.target.value })}
              className="h-6 rounded-[5px] border border-line bg-raised px-1 text-[12px] text-fg"
            >
              {ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            {selection.componentIds.length > 0 && (
              <button onClick={() => onSelection({ ...selection, componentIds: [] })} className="ml-auto text-[11.5px] text-faint hover:text-fg">
                Clear
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {selection.componentIds.map((id) => (
              <button
                key={id}
                onClick={() => toggle(id)}
                className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-run/45 bg-run/10 px-2.5 text-[12.5px] text-fg hover:bg-run/15"
              >
                {nodeName(index, id)}
                <X size={11} className="text-muted" />
              </button>
            ))}
            <div className="relative">
              <button
                onClick={() => setPicking(true)}
                className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-dashed border-line px-2.5 text-[12.5px] text-muted hover:border-faint hover:text-fg"
              >
                <Plus size={12} /> Add component
              </button>
            </div>
          </div>
          {picking && <ComponentPicker state={state} selected={selection.componentIds} onToggle={toggle} onClose={() => setPicking(false)} />}

          {selection.componentIds.length === 0 ? (
            <p className="mt-4 text-[12px] leading-relaxed text-faint">
              Add components here or click them on the graph to preview what would need retesting before you touch the robot.
            </p>
          ) : error ? (
            <p className="mt-4 text-[12px] text-bad">Simulation unavailable: {error}</p>
          ) : result ? (
            <div className={`mt-3.5 transition-opacity ${running ? "opacity-60" : ""}`}>
              <div className="grid grid-cols-3 overflow-hidden rounded-[8px] border border-line">
                <Stat label="Components" value={result.affectedComponentIds.length} />
                <Stat label="Tests" value={result.affectedTestIds.length} sub={currentlyValid ? `${currentlyValid} currently valid` : undefined} />
                <Stat label="Serial retest" value={formatMinutes(result.estimatedRetestMinutes)} />
              </div>
              {result.affectedTestIds.length > 0 && (
                <>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {result.affectedTestIds.map((id) => (
                      <span key={id} title={index.tests.get(id)?.name}>
                        <TestChip id={id} status="stale" />
                      </span>
                    ))}
                  </div>
                  <ul className="mt-2.5 flex flex-col gap-1">
                    {result.dependencyPaths.map((p, i) => (
                      <li key={i}>
                        <PathChain path={p} index={index} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : (
            <p className="mt-4 text-[12px] text-muted">Computing impact…</p>
          )}
        </div>

        {result && selection.componentIds.length > 0 && (
          <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2">
            {confirming ? (
              <>
                <p className="flex-1 truncate text-[11.5px] text-muted">
                  Record <span className="text-fg">&ldquo;{message}&rdquo;</span> for real?
                </p>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button variant="primary" disabled={busy || !canCommit} onClick={() => void onCommit(changes, message).then(() => onSelection({ ...selection, componentIds: [] }))}>
                  Commit
                </Button>
              </>
            ) : (
              <>
                <p className="flex-1 truncate text-[11.5px] text-faint">Change already happened? Manual fallback for voice.</p>
                <Button disabled={busy || !canCommit} onClick={() => setConfirming(true)}>
                  Commit for real…
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function ComponentPicker({ state, selected, onToggle, onClose }: { state: ProjectState; selected: string[]; onToggle: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const query = q.trim().toLowerCase();
  const categories = [...new Set(state.components.map((c) => c.category))];

  return (
    <div className="mt-2 w-full max-w-[340px] overflow-hidden rounded-[8px] border border-line bg-raised/70">
      <label className="flex h-9 items-center gap-2 border-b border-line px-2.5">
        <Search size={13} className="text-faint" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find component" className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-faint" />
        <button onClick={onClose} className="shrink-0 rounded-[4px] px-1.5 text-[11.5px] text-muted hover:bg-hover hover:text-fg">
          Done
        </button>
      </label>
      <div className="max-h-[200px] overflow-y-auto p-1">
        {categories.map((cat) => {
          const items = state.components.filter((c) => c.category === cat && (!query || c.name.toLowerCase().includes(query) || c.id.includes(query)));
          if (items.length === 0) return null;
          return (
            <div key={cat}>
              <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] tracking-wide text-faint uppercase">{cat}</div>
              {items.map((c) => (
                <label key={c.id} className="flex h-7 cursor-pointer items-center gap-2 rounded-[5px] px-2 text-[12.5px] hover:bg-hover">
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => onToggle(c.id)} className="accent-[var(--color-run)]" />
                  <span className="flex-1 truncate">{c.name}</span>
                  <Mono className="text-faint">v{c.version}</Mono>
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="border-r border-line px-3 py-2 last:border-r-0">
      <div className="text-[11px] text-faint">{label}</div>
      <div className="text-[17px] font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[10.5px] text-warn">{sub}</div>}
    </div>
  );
}
