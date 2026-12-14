"use client";

import { AlertTriangle, Beaker, Bot, FlaskConical, GitCommitHorizontal, LayoutGrid, PanelLeftClose, PanelLeftOpen, UserPlus, UserRound, X } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import type { Engineer, ProjectState } from "../../types";
import type { DashboardMetrics, NodeIndex } from "./lib";
import { formatElapsed, invalidatingCommit, nodeName, timeAgo } from "./lib";
import { Avatar, IconButton } from "./ui";

export type Section = "workspace" | "commits" | "verification" | "simulation";
export type TestFilter = "all" | "stale" | "failed" | "running";

export const NAV: { id: Section; label: string; Icon: typeof Bot }[] = [
  { id: "workspace", label: "Workspace", Icon: LayoutGrid },
  { id: "commits", label: "Commits", Icon: GitCommitHorizontal },
  { id: "verification", label: "Verification", Icon: FlaskConical },
  { id: "simulation", label: "Simulation", Icon: Beaker },
];

export function PhyloMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden>
      <circle cx="4" cy="4" r="2.2" fill="var(--color-ok)" />
      <circle cx="4" cy="14" r="2.2" fill="var(--color-warn)" />
      <circle cx="14" cy="9" r="2.2" fill="var(--color-fg)" />
      <path d="M4 6.2v5.6M5.9 5.1l6.2 2.8M5.9 12.9l6.2-2.8" stroke="var(--color-faint)" strokeWidth="1.2" fill="none" />
    </svg>
  );
}

export function Sidebar({
  section,
  onSection,
  collapsed,
  robotName,
  state,
  liveCommit,
  simActive,
}: {
  section: Section;
  onSection: (s: Section) => void;
  collapsed: boolean;
  robotName: string;
  state: ProjectState | null;
  liveCommit: boolean;
  simActive: boolean;
}) {
  const attention = state ? state.tests.filter((t) => t.status === "stale" || t.status === "failed").length : 0;
  const badge: Partial<Record<Section, ReactNode>> = {
    commits: liveCommit ? <span className="block h-1.5 w-1.5 rounded-full bg-accent" aria-label="New commit" /> : state?.commits.length || undefined,
    verification: attention ? <span className="text-warn">{attention}</span> : undefined,
    simulation: simActive ? <span className="block h-1.5 w-1.5 rotate-45 bg-sim" aria-label="Preview active" /> : undefined,
  };

  return (
    <aside
      className={`hidden shrink-0 flex-col border-r border-line bg-sidebar transition-[width] duration-200 lg:flex ${collapsed ? "w-14" : "w-[196px]"}`}
      aria-label="Primary"
    >
      <div className={`flex h-12 shrink-0 items-center gap-2 border-b border-line ${collapsed ? "justify-center" : "px-3.5"}`}>
        <PhyloMark />
        {!collapsed && <span className="text-[14px] font-semibold tracking-tight">Phylo</span>}
      </div>

      <div className={collapsed ? "flex justify-center py-2.5" : "p-2"}>
        {collapsed ? (
          <span title={robotName} className="grid h-8 w-8 place-items-center rounded-[6px] border border-line bg-panel text-muted">
            <Bot size={15} />
          </span>
        ) : (
          <div className="flex items-center gap-2.5 rounded-[6px] border border-line bg-panel px-2.5 py-1.5">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-[5px] bg-raised text-muted">
              <Bot size={13} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[12.5px] font-medium">{robotName}</span>
              <span className="block font-mono text-[10.5px] text-faint">{state ? `${state.components.length} parts · r${state.revision}` : "Loading"}</span>
            </span>
          </div>
        )}
      </div>

      <nav className={`flex flex-col gap-0.5 ${collapsed ? "items-center px-2" : "px-2"}`}>
        {NAV.map(({ id, label, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSection(id)}
              aria-current={active ? "page" : undefined}
              title={collapsed ? label : undefined}
              className={`relative flex h-8 items-center gap-2.5 rounded-[6px] text-[12.5px] transition-colors ${
                collapsed ? "w-9 justify-center" : "px-2.5"
              } ${active ? "bg-hover text-fg" : "text-muted hover:bg-hover/50 hover:text-fg"}`}
            >
              <Icon size={15} strokeWidth={1.8} className={active ? "text-fg" : undefined} />
              {collapsed ? <span className="sr-only">{label}</span> : label}
              {badge[id] !== undefined &&
                (collapsed ? (
                  <span className="absolute top-1 right-1 font-mono text-[9px] leading-none">{badge[id]}</span>
                ) : (
                  <span className="ml-auto font-mono text-[11px] text-faint">{badge[id]}</span>
                ))}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <p className="mt-auto border-t border-line px-3.5 py-3 text-[11px] leading-relaxed text-faint">
          A completed test is not necessarily a currently valid test.
        </p>
      )}
    </aside>
  );
}

const ADD_ENGINEER = "__add_engineer__";

export type Connection = "connecting" | "synced" | "error";

export function TopBar({
  state,
  connection,
  robotName,
  section,
  onSection,
  navCollapsed,
  onToggleNav,
  engineers,
  actingEngineerId,
  onActingEngineer,
  onAddEngineer,
  simActive,
  onExitSimulation,
  local,
  projectMenu,
}: {
  state: ProjectState | null;
  connection: Connection;
  robotName: string;
  section: Section;
  onSection: (s: Section) => void;
  navCollapsed: boolean;
  onToggleNav: () => void;
  engineers: Engineer[];
  actingEngineerId: string;
  onActingEngineer: (id: string) => void;
  /** Adds a person and selects them. Rejects with a message the form shows. */
  onAddEngineer: (name: string) => Promise<void>;
  simActive: boolean;
  onExitSimulation: () => void;
  local: boolean;
  projectMenu: ReactNode;
}) {
  const acting = engineers.find((e) => e.id === actingEngineerId);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const closeAdd = () => { setAdding(false); setNewName(""); setAddError(null); };
  const submitAdd = async (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim().replace(/\s+/g, " ");
    if (!name) return;
    const existing = engineers.find((en) => en.name.toLowerCase() === name.toLowerCase());
    if (existing) { onActingEngineer(existing.id); closeAdd(); return; }
    setSaving(true);
    try {
      await onAddEngineer(name);
      closeAdd();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not add that name.");
    } finally {
      setSaving(false);
    }
  };
  const conn = {
    connecting: { label: local ? "Opening project" : "Connecting", color: "var(--color-idle)" },
    synced: { label: local ? "Saved in this browser" : "Synced", color: "var(--color-ok)" },
    error: { label: local ? "Project unavailable" : "Engine unreachable", color: "var(--color-bad)" },
  }[connection];
  const sectionLabel = NAV.find((n) => n.id === section)?.label;

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-bg/95 px-3 backdrop-blur lg:static">
      <span className="hidden lg:block">
        <IconButton label={navCollapsed ? "Expand navigation" : "Collapse navigation"} onClick={onToggleNav}>
          {navCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </IconButton>
      </span>
      <span className="lg:hidden">
        <PhyloMark />
      </span>
      {projectMenu}

      <nav aria-label="Breadcrumb" className={`${local ? "hidden sm:flex" : "flex"} min-w-0 items-center gap-1.5 text-[13px]`}>
        <span className="hidden truncate text-muted sm:inline">{robotName}</span>
        <span className="hidden text-faint sm:inline" aria-hidden>
          /
        </span>
        <span className="truncate font-medium">{sectionLabel}</span>
      </nav>

      {state && (
        <span className="flex items-center gap-1.5 rounded-[5px] border border-line bg-panel px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap" title="Current engineering revision">
          <GitCommitHorizontal size={12} className="text-faint" />r{state.revision}
        </span>
      )}

      {simActive && (
        <span className="phylo-enter flex items-center gap-1.5 rounded-[5px] border border-dashed border-sim/50 bg-sim/[0.08] py-0.5 pr-0.5 pl-2 text-[11.5px] text-sim">
          <span className="hidden sm:inline">What-if preview</span>
          <span className="sm:hidden">What-if</span>
          <button type="button" onClick={onExitSimulation} className="grid h-5 w-5 place-items-center rounded-[4px] hover:bg-sim/15" aria-label="Exit simulation" title="Exit simulation">
            <X size={12} />
          </button>
        </span>
      )}

      <div className="ml-auto flex items-center gap-2">
        <nav aria-label="Sections" className="flex gap-0.5 lg:hidden">
          {NAV.map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              title={label}
              aria-label={label}
              aria-current={section === id ? "page" : undefined}
              onClick={() => onSection(id)}
              className={`grid h-7 w-7 place-items-center rounded-[5px] ${section === id ? "bg-hover text-fg" : "text-muted"}`}
            >
              <Icon size={14} />
            </button>
          ))}
        </nav>

        <span className="hidden items-center gap-1.5 text-[11.5px] text-muted sm:flex" role="status" title={state ? `State version ${state.stateVersion}` : undefined}>
          <span className="relative flex h-1.5 w-1.5">
            {connection === "synced" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-40 [animation-duration:2.4s]" style={{ background: conn.color }} />}
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: conn.color }} />
          </span>
          {conn.label}
          {state && connection === "synced" && <span className="hidden font-mono text-[10.5px] text-faint md:inline">v{state.stateVersion}</span>}
        </span>

        <span className="hidden h-5 w-px bg-line sm:block" aria-hidden />

        {adding || engineers.length === 0 ? (
          <form onSubmit={submitAdd} className="flex items-center gap-1 text-[11.5px]">
            <UserPlus size={14} className="text-muted" />
            <input
              autoFocus
              value={newName}
              onChange={(e) => { setNewName(e.target.value); setAddError(null); }}
              onKeyDown={(e) => e.key === "Escape" && closeAdd()}
              maxLength={60}
              placeholder="Your name"
              aria-label="Your name"
              aria-invalid={!!addError}
              title={addError ?? undefined}
              className={`h-7 w-[110px] rounded-[5px] border bg-panel px-1.5 text-[12px] text-fg sm:w-[150px] ${addError ? "border-bad" : "border-line"}`}
            />
            <button type="submit" disabled={saving || !newName.trim()} className="h-7 rounded-[5px] border border-line bg-panel px-2 text-[12px] text-fg hover:bg-raised disabled:opacity-50">
              {saving ? "Adding" : "Add"}
            </button>
            {engineers.length > 0 && (
              <IconButton label="Cancel" onClick={closeAdd}>
                <X size={13} />
              </IconButton>
            )}
            {addError && <span role="alert" className="max-w-[180px] truncate text-bad">{addError}</span>}
          </form>
        ) : (
        <label className="flex items-center gap-2 text-[11.5px] text-muted">
          <span className="hidden xl:inline">Acting as</span>
          {acting ? <Avatar engineer={acting} size={20} /> : <UserRound size={14} />}
          <select
            value={actingEngineerId}
            onChange={(e) => (e.target.value === ADD_ENGINEER ? setAdding(true) : onActingEngineer(e.target.value))}
            aria-label="Acting engineer"
            className="h-7 max-w-[64px] rounded-[5px] border border-line bg-panel px-1.5 text-[12px] text-fg hover:bg-raised sm:max-w-[150px]"
          >
            {engineers.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
            <option value={ADD_ENGINEER}>+ Add your name…</option>
          </select>
        </label>
        )}
      </div>
    </header>
  );
}

export function StatusStrip({
  state,
  index,
  metrics,
  conflicts,
  now,
  onOpen,
}: {
  state: ProjectState;
  index: NodeIndex;
  metrics: DashboardMetrics;
  conflicts: number;
  now: number;
  onOpen: (f: TestFilter) => void;
}) {
  const { total, valid, stale, failed, pending, validityPercent, activeRuns, latestCommit } = metrics;
  const seg = (n: number, color: string, label: string) =>
    n > 0 ? <span title={`${n} ${label}`} style={{ flexGrow: n, background: color }} /> : null;

  const staleTests = state.tests.filter((t) => t.status === "stale");
  const cause = staleTests.length ? invalidatingCommit(state, staleTests[0].id) : null;
  const causeChange = cause?.changes[0];
  const running = state.testRuns.filter((r) => r.status === "running");
  const longest = running.reduce((m, r) => Math.max(m, now - Date.parse(r.startedAt)), 0);

  return (
    <div className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line bg-panel text-[12px] [scrollbar-width:none]">
      <StripItem onClick={() => onOpen("all")} label="Verification validity">
        <span className="flex h-1 w-24 gap-px overflow-hidden rounded-full bg-line xl:w-32" aria-hidden>
          {seg(valid, "var(--color-ok)", "valid")}
          {seg(stale, "var(--color-warn)", "stale")}
          {seg(failed, "var(--color-bad)", "failed")}
          {seg(pending, "var(--color-idle)", "not verified")}
        </span>
        <span className="font-mono text-[12px] font-medium text-fg tabular-nums">{validityPercent}%</span>
        <span className="text-faint">
          {valid}/{total} valid
        </span>
      </StripItem>

      <StripItem onClick={() => onOpen("stale")} label="Stale tests">
        <Count n={stale} color="var(--color-warn)" />
        <span className="text-muted">Stale</span>
        {cause && causeChange && (
          <span className="hidden truncate text-faint 2xl:inline">
            after {nodeName(index, causeChange.componentId)} v{cause.afterVersions[causeChange.componentId] ?? ""} · r{cause.revision}
          </span>
        )}
      </StripItem>

      <StripItem onClick={() => onOpen("failed")} label="Failed tests">
        <Count n={failed} color="var(--color-bad)" />
        <span className="text-muted">Failed</span>
      </StripItem>

      <StripItem onClick={() => onOpen("all")} label="Verification conflicts">
        {conflicts > 0 ? <AlertTriangle size={12} className="text-bad" /> : null}
        <Count n={conflicts} color="var(--color-bad)" />
        <span className="text-muted">{conflicts === 1 ? "Conflict" : "Conflicts"}</span>
      </StripItem>

      <StripItem onClick={() => onOpen("running")} label="Active test runs">
        <Count n={activeRuns} color="var(--color-run)" />
        <span className="text-muted">Running</span>
        {running.length > 0 && <span className="hidden font-mono text-[11px] text-faint xl:inline">longest {formatElapsed(longest)}</span>}
      </StripItem>

      {latestCommit && (
        <div className="ml-auto hidden min-w-0 items-center gap-2 px-4 text-faint xl:flex">
          <span className="truncate">
            Last change {timeAgo(latestCommit.timestamp, now)} by <span className="text-muted">{latestCommit.author.name}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function StripItem({ label, children, onClick }: { label: string; children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${label} · open verification`}
      className="flex shrink-0 items-center gap-2 border-r border-line px-4 whitespace-nowrap transition-colors first:pl-4 hover:bg-raised/60"
    >
      {children}
    </button>
  );
}

function Count({ n, color }: { n: number; color: string }) {
  return (
    <span className="font-mono text-[12px] font-medium tabular-nums" style={{ color: n > 0 ? color : "var(--color-faint)" }}>
      {n}
    </span>
  );
}
