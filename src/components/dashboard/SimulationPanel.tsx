"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { ComponentChange, ProjectState, SimulationResult } from "../../types";
import { PathChain } from "./Activity";
import type { NodeIndex } from "./lib";
import { formatMinutes, nodeName } from "./lib";
import { Button, IconButton, Mono, PanelHeader, SectionLabel, TestTag } from "./ui";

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
  onClose,
  canCommit,
  busy,
}: {
  state: ProjectState;
  index: NodeIndex;
  selection: SimulationSelection;
  onSelection: (s: SimulationSelection) => void;
  simulate: (changes: ComponentChange[]) => Promise<SimulationResult>;
  onResult: (r: SimulationResult | null) => void;
  onCommit: (changes: ComponentChange[], message: string) => Promise<void>;
  onClose: () => void;
  canCommit: boolean;
  busy: boolean;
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
    <section id="section-simulate" aria-label="What-if simulation" className="flex h-full min-h-0 min-w-0 flex-col bg-panel">
      <PanelHeader
        title="What-if simulation"
        right={
          <>
            <span className="rounded-[4px] border border-dashed border-sim/50 px-1.5 py-px font-mono text-[10px] tracking-wider text-sim uppercase">Hypothetical</span>
            <IconButton label="Exit simulation" onClick={onClose}>
              <X size={14} />
            </IconButton>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <p className="text-[11.5px] leading-relaxed text-faint">Predicts downstream impact without modifying the project. Highlights appear in violet on the robot and graph.</p>

        <div className="mt-3 flex items-center gap-2 text-[12.5px] text-muted">
          <span>What if these are</span>
          <select
            aria-label="Hypothetical action"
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
        </div>

        <div className="mt-3">
          <SectionLabel
            right={
              selection.componentIds.length > 0 ? (
                <button type="button" onClick={() => onSelection({ ...selection, componentIds: [] })} className="text-[11px] text-faint hover:text-fg">
                  Clear
                </button>
              ) : undefined
            }
          >
            Selected components · {selection.componentIds.length}
          </SectionLabel>
          <div className="flex flex-wrap items-center gap-1.5">
            {selection.componentIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => toggle(id)}
                aria-label={`Remove ${nodeName(index, id)}`}
                className="inline-flex h-6 items-center gap-1.5 rounded-[5px] border border-dashed border-sim/50 bg-sim/[0.08] px-2 text-[12px] text-fg hover:bg-sim/15"
              >
                {nodeName(index, id)}
                <X size={11} className="text-muted" aria-hidden />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPicking((p) => !p)}
              aria-expanded={picking}
              className="inline-flex h-6 items-center gap-1 rounded-[5px] border border-dashed border-line px-2 text-[12px] text-muted hover:border-faint hover:text-fg"
            >
              <Plus size={12} aria-hidden /> Add component
            </button>
          </div>
          {picking && <ComponentPicker state={state} selected={selection.componentIds} onToggle={toggle} onClose={() => setPicking(false)} />}
        </div>

        {selection.componentIds.length === 0 ? (
          <p className="mt-4 rounded-[6px] border border-dashed border-line px-3 py-3 text-[12px] leading-relaxed text-muted">
            Add components here, or select a part on the robot or graph and choose <span className="text-fg">Simulate change</span>, to preview what would need
            retesting before anyone touches the hardware.
          </p>
        ) : error ? (
          <p className="mt-4 text-[12px] text-bad">Simulation unavailable: {error}</p>
        ) : result ? (
          <div className={`mt-4 flex flex-col gap-4 transition-opacity ${running ? "opacity-60" : ""}`} aria-busy={running}>
            <div className="grid grid-cols-3 overflow-hidden rounded-[6px] border border-sim/25 bg-sim/[0.04]">
              <Stat label="Components" value={result.affectedComponentIds.length} />
              <Stat label="Tests" value={result.affectedTestIds.length} sub={currentlyValid ? `${currentlyValid} currently valid` : undefined} />
              <Stat label="Serial retest" value={formatMinutes(result.estimatedRetestMinutes)} />
            </div>

            {result.affectedTestIds.length > 0 ? (
              <>
                <div>
                  <SectionLabel>Verification that would go stale</SectionLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {result.affectedTestIds.map((id) => (
                      <TestTag key={id} name={nodeName(index, id)} status={index.tests.get(id)?.status ?? "pending"} title={id} />
                    ))}
                  </div>
                </div>
                {result.dependencyPaths.length > 0 && (
                  <div>
                    <SectionLabel>Dependency paths</SectionLabel>
                    <ul className="flex flex-col gap-1.5">
                      {result.dependencyPaths.map((p, i) => (
                        <li key={i}>
                          <PathChain path={p} index={index} tone="sim" />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <p className="text-[12px] text-muted">No verification depends on these components.</p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-[12px] text-muted">Computing impact…</p>
        )}
      </div>

      {result && selection.componentIds.length > 0 && (
        <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2">
          {confirming ? (
            <>
              <p className="min-w-0 flex-1 truncate text-[11.5px] text-muted">
                Record <span className="text-fg">&ldquo;{message}&rdquo;</span> as a real commit?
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
              <p className="min-w-0 flex-1 truncate text-[11.5px] text-faint">Change already happened?</p>
              <Button disabled={busy || !canCommit} onClick={() => setConfirming(true)}>
                Commit for real…
              </Button>
            </>
          )}
        </div>
      )}
    </section>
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
    <div className="mt-2 w-full overflow-hidden rounded-[6px] border border-line bg-raised/60">
      <label className="flex h-8 items-center gap-2 border-b border-line px-2.5">
        <Search size={13} className="text-faint" aria-hidden />
        <span className="sr-only">Find component</span>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find component" className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-faint" />
        <button type="button" onClick={onClose} className="shrink-0 rounded-[4px] px-1.5 text-[11.5px] text-muted hover:bg-hover hover:text-fg">
          Done
        </button>
      </label>
      <div className="max-h-[220px] overflow-y-auto p-1">
        {categories.map((cat) => {
          const items = state.components.filter((c) => c.category === cat && (!query || c.name.toLowerCase().includes(query) || c.id.includes(query)));
          if (items.length === 0) return null;
          return (
            <div key={cat}>
              <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] text-faint">{cat}</div>
              {items.map((c) => (
                <label key={c.id} className="flex h-7 cursor-pointer items-center gap-2 rounded-[4px] px-2 text-[12.5px] hover:bg-hover">
                  <input type="checkbox" checked={selected.includes(c.id)} onChange={() => onToggle(c.id)} className="accent-[var(--color-sim)]" />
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

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="border-r border-sim/20 px-3 py-2 last:border-r-0">
      <div className="text-[11px] text-faint">{label}</div>
      <div className="mt-0.5 text-[16px] font-semibold text-fg tabular-nums">{value}</div>
      {sub && <div className="text-[10.5px] text-warn">{sub}</div>}
    </div>
  );
}
