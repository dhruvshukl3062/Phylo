"use client";

import { AlertTriangle, Beaker, Bot, ChevronsUpDown, FlaskConical, GitCommitHorizontal, LayoutGrid, Network, Radio, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import type { Engineer, ProjectState } from "../../types";
import { USING_DEV_MOCK } from "./dataSource";
import type { DashboardMetrics, NodeIndex } from "./lib";
import { commitSource, invalidatingCommit, nodeName, timeAgo } from "./lib";
import { Avatar } from "./ui";

export type Section = "overview" | "graph" | "commits" | "tests" | "simulate" | "schematic" | "activity";

const NAV: { id: Section; label: string; Icon: typeof Radio }[] = [
  { id: "overview", label: "Overview", Icon: LayoutGrid },
  { id: "graph", label: "Dependency graph", Icon: Network },
  { id: "commits", label: "Commits", Icon: GitCommitHorizontal },
  { id: "tests", label: "Verification", Icon: FlaskConical },
  { id: "simulate", label: "Simulation", Icon: Beaker },
  { id: "schematic", label: "Robot schematic", Icon: Bot },
  { id: "activity", label: "Voice activity", Icon: Radio },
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
  robotName,
  state,
  liveVoice,
  activeCategory,
  onCategory,
}: {
  section: Section;
  onSection: (s: Section) => void;
  robotName: string;
  state: ProjectState | null;
  liveVoice: boolean;
  activeCategory: string | null;
  onCategory: (c: string | null) => void;
}) {
  const stale = state ? state.tests.filter((t) => t.status === "stale" || t.status === "failed").length : 0;
  const counts: Partial<Record<Section, ReactNode>> = {
    commits: state?.commits.length || undefined,
    tests: stale ? <span className="text-warn">{stale}</span> : undefined,
    activity: liveVoice ? <span className="block h-1.5 w-1.5 rounded-full bg-voice" /> : undefined,
  };
  const categories = state ? [...new Set(state.components.map((c) => c.category))] : [];

  return (
    <aside className="hidden w-[220px] shrink-0 flex-col border-r border-line bg-panel lg:flex">
      <div className="flex h-12 items-center gap-2 border-b border-line px-4">
        <PhyloMark />
        <span className="text-[14px] font-semibold tracking-tight">Phylo</span>
        <span className="ml-auto rounded-[4px] border border-line px-1.5 font-mono text-[10px] text-faint" title={USING_DEV_MOCK ? "NEXT_PUBLIC_PHYLO_MOCK=1" : undefined}>
          {USING_DEV_MOCK ? "dev data" : "beta"}
        </span>
      </div>

      <div className="p-2">
        <div className="flex h-9 items-center gap-2 rounded-[6px] border border-line bg-raised px-2.5 text-[12.5px]">
          <Bot size={14} className="text-muted" />
          <span className="truncate">{robotName}</span>
          <ChevronsUpDown size={12} className="ml-auto text-faint" />
        </div>
      </div>

      <nav className="flex flex-col gap-px px-2">
        <div className="px-2 pt-2 pb-1 text-[10.5px] tracking-wide text-faint uppercase">Workspace</div>
        {NAV.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => onSection(id)}
            className={`flex h-7 items-center gap-2 rounded-[5px] px-2 text-[12.5px] transition-colors ${
              section === id ? "bg-hover text-fg" : "text-muted hover:bg-hover/60 hover:text-fg"
            }`}
          >
            <Icon size={14} />
            {label}
            {counts[id] !== undefined && <span className="ml-auto font-mono text-[11px] text-faint">{counts[id]}</span>}
          </button>
        ))}
      </nav>

      {categories.length > 0 && (
        <nav className="mt-3 flex flex-col gap-px px-2">
          <div className="px-2 pt-2 pb-1 text-[10.5px] tracking-wide text-faint uppercase">Systems</div>
          {categories.map((cat) => {
            const comps = state!.components.filter((c) => c.category === cat);
            return (
              <button
                key={cat}
                onClick={() => onCategory(activeCategory === cat ? null : cat)}
                title="Highlight on graph"
                className={`flex h-7 items-center gap-2 rounded-[5px] px-2 text-[12.5px] transition-colors ${
                  activeCategory === cat ? "bg-hover text-fg" : "text-muted hover:bg-hover/60 hover:text-fg"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-faint" />
                {cat}
                <span className="ml-auto font-mono text-[11px] text-faint">{comps.length}</span>
              </button>
            );
          })}
        </nav>
      )}

      <div className="mt-auto border-t border-line p-3 text-[11px] leading-relaxed text-faint">
        A completed test is not necessarily a currently valid test.
      </div>
    </aside>
  );
}

export type Connection = "connecting" | "synced" | "error";

export function ProjectHeader({
  state,
  connection,
  robotName,
  engineers,
  actingEngineerId,
  onActingEngineer,
  section,
  onSection,
}: {
  state: ProjectState | null;
  connection: Connection;
  robotName: string;
  engineers: Engineer[];
  actingEngineerId: string;
  onActingEngineer: (id: string) => void;
  section: Section;
  onSection: (s: Section) => void;
}) {
  const acting = engineers.find((e) => e.id === actingEngineerId);
  const conn = {
    connecting: { label: "Connecting", detail: "", color: "var(--color-idle)" },
    synced: { label: "Engine", detail: "synced", color: "var(--color-ok)" },
    error: { label: "Engine", detail: "unreachable", color: "var(--color-bad)" },
  }[connection];

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel/95 px-3 backdrop-blur lg:px-5">
      <span className="lg:hidden">
        <PhyloMark />
      </span>
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <span className="hidden text-muted sm:inline">Robots</span>
        <span className="hidden text-faint sm:inline">/</span>
        <span className="hidden truncate font-medium sm:inline">{robotName}</span>
        {state && (
          <span className="rounded-[5px] border border-line bg-raised px-1.5 py-px font-mono text-[11.5px] whitespace-nowrap" title="Engineering revision">
            rev {state.revision}
          </span>
        )}
        {state && <span className="hidden font-mono text-[11.5px] text-faint md:inline">state v{state.stateVersion}</span>}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-[6px] border border-line px-2 py-1 text-[11.5px] sm:flex">
          <span className="relative flex h-2 w-2">
            {connection === "synced" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-40" style={{ background: conn.color }} />}
            <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: conn.color }} />
          </span>
          <span className="text-muted">{conn.label}</span>
          {conn.detail && <span className="text-fg">{conn.detail}</span>}
        </span>

        <nav className="flex gap-px lg:hidden">
          {NAV.filter((n) => ["overview", "commits", "tests", "simulate", "activity"].includes(n.id)).map(({ id, Icon, label }) => (
            <button key={id} title={label} onClick={() => onSection(id)} className={`grid h-7 w-7 place-items-center rounded-[5px] ${section === id ? "bg-hover text-fg" : "text-muted"}`}>
              <Icon size={14} />
            </button>
          ))}
        </nav>

        <label className="flex items-center gap-2 text-[11.5px] text-muted">
          <span className="hidden xl:inline">Acting as</span>
          {acting ? <Avatar engineer={acting} size={20} /> : <UserRound size={14} />}
          <select
            value={actingEngineerId}
            onChange={(e) => onActingEngineer(e.target.value)}
            disabled={engineers.length === 0}
            className="h-7 max-w-[140px] rounded-[5px] border border-line bg-raised px-1.5 text-[12px] text-fg"
          >
            {engineers.length === 0 && <option value="">No engineers</option>}
            {engineers.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      </div>
    </header>
  );
}

export function MetricsStrip({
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
  onOpen: (s: Section) => void;
}) {
  const { total, valid, stale, failed, pending, validityPercent, activeRuns } = metrics;
  const seg = (n: number, color: string) => (n > 0 ? <span style={{ flexGrow: n, background: color }} /> : null);

  const staleTests = state.tests.filter((t) => t.status === "stale");
  const cause = staleTests.length ? invalidatingCommit(state, staleTests[0].id) : null;
  const causeChange = cause?.changes[0];
  const failedTests = state.tests.filter((t) => t.status === "failed");
  const running = state.testRuns.filter((r) => r.status === "running");
  const longest = running.reduce((m, r) => Math.max(m, now - Date.parse(r.startedAt)), 0);
  const lastFailures = state.testRuns.filter((r) => r.status === "failed" && failedTests.some((t) => t.id === r.testId) && r.completedAt);
  const oldestFail = lastFailures.reduce<string | null>((m, r) => (!m || r.completedAt! < m ? r.completedAt! : m), null);

  return (
    <div className="grid shrink-0 grid-cols-2 border-b border-line bg-panel xl:grid-cols-4">
      <Metric label="Verification validity" onClick={() => onOpen("tests")}>
        <div className="flex items-baseline gap-2">
          <span className="text-[26px] leading-none font-semibold tabular-nums">{validityPercent}%</span>
          <span className="text-[12px] text-muted">
            {valid} of {total} valid
          </span>
        </div>
        <div className="mt-3 flex h-1 gap-px overflow-hidden rounded-full bg-line">
          {seg(valid, "var(--color-ok)")}
          {seg(stale, "var(--color-warn)")}
          {seg(failed, "var(--color-bad)")}
          {seg(pending, "var(--color-idle)")}
        </div>
      </Metric>

      <Metric label="Stale tests" onClick={() => onOpen("tests")}>
        <Big n={stale} color="var(--color-warn)">
          of {total}
          {cause && causeChange ? ` · after ${nodeName(index, causeChange.componentId).toLowerCase()} v${cause.afterVersions[causeChange.componentId] ?? ""}` : ""}
        </Big>
        <Sub>
          {cause ? (
            <>
              Invalidated {timeAgo(cause.timestamp, now)} by {cause.author.name.split(" ")[0]}
              {commitSource(cause) === "voice" ? " · voice commit" : ""}
            </>
          ) : (
            "Nothing needs retesting"
          )}
        </Sub>
      </Metric>

      <Metric label="Failed tests" onClick={() => onOpen("tests")}>
        <Big n={failed} color="var(--color-bad)">
          {failedTests.length ? failedTests.slice(0, 2).map((t) => t.name.toLowerCase()).join(", ") : "none"}
        </Big>
        <Sub>{oldestFail ? `Oldest open ${timeAgo(oldestFail, now).replace(" ago", "")}` : "No open failures"}</Sub>
      </Metric>

      <Metric label="Active test runs" onClick={() => onOpen("tests")}>
        <Big n={activeRuns} color="var(--color-run)">
          {conflicts > 0 ? (
            <span className="inline-flex items-center gap-1 text-warn">
              <AlertTriangle size={12} /> {conflicts} conflict{conflicts > 1 ? "s" : ""}
            </span>
          ) : (
            "in progress"
          )}
        </Big>
        <Sub>{running.length ? `Longest running ${formatDuration(longest)}` : "No tests running"}</Sub>
      </Metric>
    </div>
  );
}

function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

function Metric({ label, children, onClick }: { label: string; children: ReactNode; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="flex min-w-0 flex-col border-r border-b border-line px-5 py-3.5 text-left transition-colors last:border-r-0 hover:bg-raised/50 xl:border-b-0">
      <span className="mb-2 text-[12px] text-muted">{label}</span>
      {children}
    </button>
  );
}

function Big({ n, color, children }: { n: number; color: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-baseline gap-2">
      <span className="text-[26px] leading-none font-semibold tabular-nums" style={{ color: n > 0 ? color : undefined }}>
        {n}
      </span>
      <span className="truncate text-[12px] text-muted">{children}</span>
    </div>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <span className="mt-2.5 truncate text-[11.5px] text-faint">{children}</span>;
}
