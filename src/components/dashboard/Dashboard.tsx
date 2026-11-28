"use client";

import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiError, ComponentChange, SimulationResult, TestResult } from "../../types";
import { CommitTimeline } from "./CommitTimeline";
import { useDashboardState } from "./dataSource";
import { useArrivals, useNow, useStoredState } from "./hooks";
import { commitSource, computeMetrics, indexState, versionDrift } from "./lib";
import { NodeInspector } from "./NodeInspector";
import { PitRadio, PropagationBanner } from "./PitRadio";
import type { Connection, Section } from "./Shell";
import { MetricsStrip, PhyloMark, ProjectHeader, Sidebar } from "./Shell";
import type { SimulationSelection } from "./SimulationPanel";
import { SimulationPanel } from "./SimulationPanel";
import { Button, Mono, Segmented } from "./ui";
import { VerificationPanel } from "./VerificationPanel";
import { DependencyGraph, RobotModel } from "./visualization";

// The shared ProjectState contract has no project name yet.
const ROBOT_NAME = process.env.NEXT_PUBLIC_PHYLO_ROBOT_NAME ?? "Competition Robot";

const SECTION_ANCHOR: Partial<Record<Section, string>> = {
  graph: "section-graph",
  schematic: "section-graph",
  commits: "section-commits",
  tests: "section-tests",
  simulate: "section-simulate",
  activity: "section-activity",
};

export function Dashboard() {
  const data = useDashboardState();
  const { state, loading, error } = data;
  const now = useNow();
  const { newCommitIds, propagation } = useArrivals(state);

  const [section, setSection] = useState<Section>("overview");
  const [flashed, setFlashed] = useState<Section | null>(null);
  const [view, setView] = useStoredState<"graph" | "robot">("phylo.view", "graph");
  const [actingId, setActingId] = useStoredState<string>("phylo.engineer", "");
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>();
  const [category, setCategory] = useState<string | null>(null);
  const [simSelection, setSimSelection] = useState<SimulationSelection>({ componentIds: [], action: "replaced" });
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reportedResults] = useState(() => new Map<string, TestResult>());

  useEffect(() => {
    if (state || loading) return;
    data.refresh().catch((e: unknown) => setLoadError(describe(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state) setLoadError(null);
  }, [state]);

  useEffect(() => {
    if (state && state.engineers.length && !state.engineers.some((e) => e.id === actingId)) setActingId(state.engineers[0].id);
  }, [state, actingId, setActingId]);

  const index = useMemo(() => (state ? indexState(state) : null), [state]);
  const metrics = useMemo(() => (state ? computeMetrics(state) : null), [state]);
  const conflicts = useMemo(
    () => (state && index ? state.testRuns.filter((r) => r.status === "running" && versionDrift(r.componentVersions, index).length > 0).length : 0),
    [state, index],
  );
  const explicitCommit = selectedCommitId && selectedCommitId !== "__none__" ? state?.commits.find((c) => c.id === selectedCommitId) : undefined;

  // Graph highlight priority: hypothetical preview, then a chosen commit, then live propagation, then a system filter.
  const highlight = useMemo((): { ids: string[]; label: string } => {
    if (simSelection.componentIds.length)
      return {
        ids: [...new Set([...simSelection.componentIds, ...(simResult?.affectedComponentIds ?? []), ...(simResult?.affectedTestIds ?? [])])],
        label: "Hypothetical impact",
      };
    if (explicitCommit) return { ids: [...explicitCommit.affectedComponentIds, ...explicitCommit.affectedTestIds], label: `Impact of r${explicitCommit.revision}` };
    if (propagation) return { ids: [...propagation.affectedComponentIds, ...propagation.affectedTestIds], label: "Change propagating" };
    if (category && state) return { ids: state.components.filter((c) => c.category === category).map((c) => c.id), label: category };
    return { ids: [], label: "" };
  }, [simSelection, simResult, explicitCommit, propagation, category, state]);

  const goTo = useCallback(
    (s: Section) => {
      setSection(s);
      if (s === "graph") setView("graph");
      if (s === "schematic") setView("robot");
      const anchor = SECTION_ANCHOR[s];
      if (anchor) {
        document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        setFlashed(s);
        setTimeout(() => setFlashed((f) => (f === s ? null : f)), 1200);
      }
    },
    [setView],
  );

  const act = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      setActionError(null);
      try {
        return await fn();
      } catch (e) {
        setActionError(describe(e));
        if ((e as Partial<ApiError>)?.code === "STATE_VERSION_CONFLICT") void data.refresh().catch(() => undefined);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [data],
  );

  // Only connection-level failures mark the engine unreachable; a rejected action is shown in its own banner.
  const CONNECTION_CODES = ["NETWORK_ERROR", "STORE_NOT_CONFIGURED", "PROJECT_NOT_SEEDED"];
  const connectionLost = !!error && (CONNECTION_CODES.includes(error.code) || /^HTTP_5/.test(error.code));
  const connection: Connection = loadError || (connectionLost && !busy) ? "error" : state ? "synced" : "connecting";
  const liveVoice = !!propagation && commitSource(propagation) === "voice";
  const isFlash = (s: Section) => flashed === s || (flashed === "schematic" && s === "graph");

  return (
    <div className="flex min-h-dvh xl:h-dvh xl:overflow-hidden">
      <Sidebar
        section={section}
        onSection={goTo}
        robotName={ROBOT_NAME}
        state={state}
        liveVoice={liveVoice}
        activeCategory={category}
        onCategory={setCategory}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <ProjectHeader
          state={state}
          connection={connection}
          robotName={ROBOT_NAME}
          engineers={state?.engineers ?? []}
          actingEngineerId={actingId}
          onActingEngineer={setActingId}
          section={section}
          onSection={goTo}
        />

        {!state || !index || !metrics ? (
          <LoadingOrError
            loading={loading || (!error && !loadError)}
            error={error?.error ?? loadError}
            onRetry={() => data.refresh().catch((e: unknown) => setLoadError(describe(e)))}
          />
        ) : (
          <>
            <MetricsStrip state={state} index={index} metrics={metrics} conflicts={conflicts} now={now} onOpen={goTo} />

            {actionError && (
              <div className="flex items-center gap-2 border-b border-bad/30 bg-bad/[0.07] px-5 py-2 text-[12.5px]">
                <AlertTriangle size={13} className="shrink-0 text-bad" />
                <p className="flex-1 text-muted">{actionError}</p>
                <button onClick={() => setActionError(null)} className="text-faint hover:text-fg" title="Dismiss">
                  <X size={13} />
                </button>
              </div>
            )}

            <div className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-px bg-line xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_460px]">
              {/* Left: graph over verification + simulation */}
              <div className="grid min-w-0 gap-px bg-line xl:min-h-0 xl:grid-rows-[minmax(0,1fr)_minmax(0,330px)]">
                <section
                  id="section-graph"
                  className={`relative flex h-[520px] min-w-0 flex-col bg-panel transition-shadow duration-700 xl:h-auto xl:min-h-0 ${
                    isFlash("graph") ? "shadow-[inset_0_0_0_1px_var(--color-run)]" : ""
                  }`}
                >
                  <div className="flex h-11 shrink-0 items-center gap-3 overflow-hidden border-b border-line px-4">
                    <h2 className="truncate text-[13.5px] font-medium whitespace-nowrap">{view === "graph" ? "Dependency graph" : "Robot schematic"}</h2>
                    <Segmented
                      value={view}
                      onChange={(v) => setView(v)}
                      options={[
                        { id: "graph", label: "Graph" },
                        { id: "robot", label: "Schematic" },
                      ]}
                    />
                    <Legend />
                    {busy && <RefreshCw size={12} className="animate-spin text-faint" />}
                  </div>
                  <div
                    className={`relative min-h-0 flex-1 bg-[radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:22px_22px] ${
                      // The graph shrinks to fit; the robot view keeps its natural height and scrolls inside the panel.
                      view === "graph" ? "overflow-hidden [&>*]:!min-h-0" : "overflow-y-auto"
                    }`}
                  >
                    {view === "graph" ? (
                      <DependencyGraph state={state} highlightedNodeIds={highlight.ids} selectedNodeId={selectedNodeId} onNodeSelect={(id) => setSelectedNodeId((c) => (c === id ? undefined : id))} />
                    ) : (
                      <RobotModel state={state} highlightedNodeIds={highlight.ids} selectedNodeId={selectedNodeId} onNodeSelect={(id) => setSelectedNodeId((c) => (c === id ? undefined : id))} />
                    )}

                    {highlight.label && (
                      <div className="pointer-events-none absolute top-3 left-4 flex items-center gap-1.5 rounded-[6px] border border-line bg-panel/90 px-2 py-1 text-[11.5px] text-muted backdrop-blur">
                        <span className="h-px w-3 border-t border-dashed border-warn" />
                        {highlight.label}
                        <Mono className="text-faint">· {highlight.ids.length} nodes</Mono>
                      </div>
                    )}

                    {selectedNodeId && (
                      <NodeInspector
                        id={selectedNodeId}
                        state={state}
                        index={index}
                        now={now}
                        onClose={() => setSelectedNodeId(undefined)}
                        onSimulate={(id) => {
                          setSimSelection((s) => ({ ...s, componentIds: [...new Set([...s.componentIds, id])] }));
                          setSelectedNodeId(undefined);
                          goTo("simulate");
                        }}
                        onOpenTests={() => goTo("tests")}
                      />
                    )}

                    {propagation && (
                      <div className="pointer-events-none absolute top-3 right-4 z-20 w-full max-w-[420px]">
                        <div className="pointer-events-auto">
                          <PropagationBanner commit={propagation} index={index} />
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <div className="grid grid-cols-[minmax(0,1fr)] gap-px bg-line md:grid-cols-2 xl:min-h-0">
                  <div className="h-[420px] xl:h-auto xl:min-h-0">
                    <VerificationPanel
                      state={state}
                      index={index}
                      now={now}
                      actingEngineerId={actingId}
                      busy={busy}
                      reportedResults={reportedResults}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={setSelectedNodeId}
                      flash={isFlash("tests")}
                      onStart={(testId) => void act(() => data.startTest({ testId, engineerId: actingId }))}
                      onComplete={(runId, result) =>
                        void act(async () => {
                          reportedResults.set(runId, result);
                          return data.completeTest({ runId, engineerId: actingId, result });
                        })
                      }
                    />
                  </div>
                  <div className="h-[420px] xl:h-auto xl:min-h-0">
                    <SimulationPanel
                      state={state}
                      index={index}
                      selection={simSelection}
                      onSelection={setSimSelection}
                      simulate={data.simulateChanges}
                      onResult={setSimResult}
                      canCommit={!!actingId}
                      busy={busy}
                      flash={isFlash("simulate")}
                      onCommit={async (changes: ComponentChange[], message: string) => {
                        await act(() => data.commitChanges({ engineerId: actingId, message, changes, source: "dashboard" }));
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Right: voice activity over commit history */}
              <div className="grid gap-px bg-line xl:min-h-0 xl:grid-rows-[minmax(0,1fr)_minmax(0,1.15fr)]">
                <div className="h-[460px] xl:h-auto xl:min-h-0">
                  <PitRadio
                    state={state}
                    index={index}
                    now={now}
                    newCommitIds={newCommitIds}
                    live={connection === "synced"}
                    flash={isFlash("activity")}
                    onOpenCommit={(id) => {
                      setSelectedCommitId(id);
                      goTo("commits");
                    }}
                  />
                </div>
                <div className="h-[560px] xl:h-auto xl:min-h-0">
                  <CommitTimeline
                    state={state}
                    index={index}
                    now={now}
                    newCommitIds={newCommitIds}
                    selectedId={selectedCommitId}
                    onSelect={setSelectedCommitId}
                    flash={isFlash("commits")}
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Legend() {
  const item = (color: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
  return (
    <div className="ml-auto hidden items-center gap-3.5 text-[12px] text-muted 2xl:flex">
      {item("var(--color-ok)", "Verified")}
      {item("var(--color-warn)", "Stale")}
      {item("var(--color-bad)", "Failed")}
      {item("var(--color-run)", "Running")}
      <span className="flex items-center gap-1.5">
        <span className="w-3.5 border-t border-dashed border-warn" />
        Propagation
      </span>
    </div>
  );
}

function LoadingOrError({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (error) {
    return (
      <div className="grid flex-1 place-items-center p-6">
        <div className="max-w-sm text-center">
          <AlertTriangle size={22} className="mx-auto text-bad" />
          <p className="mt-2 text-[13px] font-medium">Can&apos;t load project state</p>
          <p className="mt-1 text-[12px] text-muted">{error}</p>
          <p className="mt-2 text-[11.5px] text-faint">
            Check that <Mono>.env.local</Mono> has the Supabase values and the server was restarted after adding it.
          </p>
          <div className="mt-3">
            <Button onClick={onRetry}>
              <RefreshCw size={11} /> Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col" aria-busy={loading}>
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-panel px-5 py-4">
            <div className="h-2.5 w-24 animate-pulse rounded bg-raised" />
            <div className="mt-3 h-6 w-14 animate-pulse rounded bg-raised" />
          </div>
        ))}
      </div>
      <div className="grid flex-1 place-items-center">
        <div className="flex items-center gap-2 text-[12px] text-muted">
          <PhyloMark size={16} />
          Loading engineering state…
        </div>
      </div>
    </div>
  );
}

function describe(e: unknown): string {
  const err = e as Partial<ApiError> & { message?: string };
  if (err?.code === "STATE_VERSION_CONFLICT") return "Someone else changed the project at the same moment. The latest state is loading, so try again.";
  return err?.error ?? err?.message ?? "Something went wrong";
}
