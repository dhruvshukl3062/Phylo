"use client";

import { AlertTriangle, ChevronDown, ChevronUp, Maximize2, Minimize2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { guestEngineer, guestId } from "../../engine";

import type { UseProjectStateResult } from "../../hooks/useProjectState";
import type { ApiError, CommitDraft, ComponentChange, EngineeringCommit, SimulationResult, TestResult } from "../../types";
import { ProjectMenu } from "../projects/ProjectMenu";
import { ActivityFeed, PropagationBanner, SourceBadge } from "./Activity";
import { requestDraft } from "./capture";
import { CaptureBar } from "./CaptureBar";
import { ConfirmCard, type ConfirmedDraft } from "./ConfirmCard";
import { useDashboardState } from "./dataSource";
import { useArrivals, useNow, useStoredState } from "./hooks";
import { computeMetrics, indexState, plural, sortCommitsDesc, timeAgo, verificationConflicts } from "./lib";
import { NodeInspector } from "./NodeInspector";
import type { Connection, Section, TestFilter } from "./Shell";
import { PhyloMark, Sidebar, StatusStrip, TopBar } from "./Shell";
import type { SimulationSelection } from "./SimulationPanel";
import { SimulationPanel } from "./SimulationPanel";
import { Avatar, Button, IconButton, Mono, PanelHeader } from "./ui";
import { VerificationPanel } from "./VerificationPanel";
import { DependencyGraph, RobotModel } from "./visualization";
import type { VisualizationProps } from "./visualization";

// The shared ProjectState contract has no project name yet.
const ROBOT_NAME = process.env.NEXT_PUBLIC_PHYLO_ROBOT_NAME ?? "Competition Robot";
const CONNECTION_CODES = ["NETWORK_ERROR", "STORE_NOT_CONFIGURED", "PROJECT_NOT_SEEDED"];

type Focus = "robot" | "graph" | null;

const GUESTS_KEY = "phylo.guests";

export function Dashboard() {
  const data = useDashboardState();
  return <DashboardWorkspace data={data} />;
}

export function DashboardWorkspace({
  data, projectName = ROBOT_NAME, localProjectId, projectTools, renderModel, requestedNodeId,
}: {
  data: UseProjectStateResult;
  projectName?: string;
  localProjectId?: string;
  projectTools?: ReactNode;
  requestedNodeId?: string;
  renderModel?: (props: VisualizationProps, displayCommit?: EngineeringCommit) => ReactNode;
}) {
  const { state, loading, error } = data;
  const now = useNow();
  const { newCommitIds, propagation } = useArrivals(state);

  const [section, setSection] = useState<Section>("workspace");
  const [nav, setNav] = useStoredState<"expanded" | "collapsed">("phylo.nav", "expanded");
  const [focus, setFocus] = useState<Focus>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [testFilter, setTestFilter] = useState<TestFilter>("all");
  const [actingId, setActingId] = useStoredState<string>(localProjectId ? `phylo.engineer.${localProjectId}` : "phylo.engineer", "");
  // Names people add for themselves live only in this browser tab's session, never in project state.
  const [guestIds, setGuestIds] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(GUESTS_KEY) ?? "[]");
      setGuestIds(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string" && !!guestEngineer(id)) : []);
    } catch {
      setGuestIds([]);
    }
  }, []);
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>();
  const [category, setCategory] = useState<string | null>(null);
  const [simSelection, setSimSelection] = useState<SimulationSelection>({ componentIds: [], action: "replaced" });
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reportedResults] = useState(() => new Map<string, TestResult>());
  const [draft, setDraft] = useState<CommitDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftPreview, setDraftPreview] = useState<string[] | null>(null);
  const [captureReset, setCaptureReset] = useState(0);
  const [laterDraftIds, setLaterDraftIds] = useState<string[]>([]);

  useEffect(() => {
    if (state || loading) return;
    data.refresh().catch((e: unknown) => setLoadError(describe(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state) setLoadError(null);
  }, [state]);

  useEffect(() => {
    if (requestedNodeId) setSelectedNodeId(requestedNodeId);
  }, [requestedNodeId]);

  // The shared project lists only names people add themselves. A browser-only project also lists the name its creator chose.
  const engineers = useMemo(
    () => [...(localProjectId ? (state?.engineers ?? []) : []), ...(guestIds ?? []).flatMap((id) => guestEngineer(id) ?? [])],
    [localProjectId, state, guestIds],
  );
  const acting = engineers.find((e) => e.id === actingId);
  const addGuest = async (name: string) => {
    const id = guestId(name);
    const next = guestIds?.includes(id) ? guestIds : [...(guestIds ?? []), id];
    try {
      sessionStorage.setItem(GUESTS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: the name lasts until reload */
    }
    setGuestIds(next);
    setActingId(id);
  };

  useEffect(() => {
    if (state && guestIds && !engineers.some((e) => e.id === actingId)) setActingId(engineers[0]?.id ?? "");
  }, [state, guestIds, engineers, actingId, setActingId]);

  // Short laptop/projector screens start with the dock collapsed so the robot and graph keep their height.
  useEffect(() => {
    if (window.matchMedia("(max-height: 800px)").matches) setDockOpen(false);
  }, []);

  // The simulation drawer takes horizontal space, so give the robot and graph the full height.
  useEffect(() => {
    if (section === "simulation") setDockOpen(false);
  }, [section]);

  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFocus(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focus]);

  const index = useMemo(() => (state ? indexState(state) : null), [state]);
  const metrics = useMemo(() => (state ? computeMetrics(state) : null), [state]);
  const conflictCount = useMemo(() => (state && index ? new Set(verificationConflicts(state, index).map((c) => c.run.testId)).size : 0), [state, index]);
  const explicitCommit = selectedCommitId ? state?.commits.find((c) => c.id === selectedCommitId) : undefined;
  const simActive = simSelection.componentIds.length > 0;

  // Telemetry drafts live in project state, so every engineer sees the same pending card.
  const pendingDrafts = state?.pendingDrafts ?? [];
  const reviewDraft = draft ?? pendingDrafts.find((d) => !laterDraftIds.includes(d.id ?? "")) ?? null;

  // Highlight priority: hypothetical preview, then a chosen commit, then live propagation, then a system filter.
  const highlight = useMemo((): { ids: string[]; label: string; tone: "sim" | "commit" | "live" | "system" | null } => {
    if (reviewDraft && draftPreview) return { ids: draftPreview, label: "Draft impact", tone: "sim" };
    if (simSelection.componentIds.length)
      return {
        ids: [...new Set([...simSelection.componentIds, ...(simResult?.affectedComponentIds ?? []), ...(simResult?.affectedTestIds ?? [])])],
        label: "Hypothetical impact",
        tone: "sim",
      };
    if (explicitCommit) return { ids: [...explicitCommit.affectedComponentIds, ...explicitCommit.affectedTestIds], label: `Impact of r${explicitCommit.revision}`, tone: "commit" };
    if (propagation) return { ids: [...propagation.affectedComponentIds, ...propagation.affectedTestIds], label: "Change propagating", tone: "live" };
    if (category && state) return { ids: state.components.filter((c) => c.category === category).map((c) => c.id), label: category, tone: "system" };
    return { ids: [], label: "", tone: null };
  }, [reviewDraft, draftPreview, simSelection, simResult, explicitCommit, propagation, category, state]);

  const act = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      if (!acting) {
        setActionError("Add your name in the top bar first.");
        return undefined;
      }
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
    [data, acting],
  );

  const exitSimulation = useCallback(() => {
    setSimSelection((s) => ({ ...s, componentIds: [] }));
    setSimResult(null);
    setSection((s) => (s === "simulation" ? "workspace" : s));
  }, []);

  const openTests = useCallback(
    (f: TestFilter) => {
      setTestFilter(f);
      if (section === "workspace" || section === "simulation") {
        setFocus(null);
        setDockOpen(true);
      } else setSection("verification");
    },
    [section],
  );

  // Capture only ever produces a draft. Nothing is written until the engineer confirms it.
  const draftChange = useCallback(
    async (text: string, source: "voice" | "typed") => {
      if (!state || !actingId) return;
      setDrafting(true);
      setActionError(null);
      try {
        const selectedComponentId = selectedNodeId && state.components.some((c) => c.id === selectedNodeId) ? selectedNodeId : undefined;
        setDraft(await requestDraft({ text, selectedComponentId, engineerId: actingId, source }, state.components, { local: !!localProjectId }));
      } finally {
        setDrafting(false);
      }
    },
    [state, actingId, selectedNodeId, localProjectId],
  );

  const cancelDraft = useCallback(() => {
    setDraft(null);
    setDraftPreview(null);
  }, []);

  const confirmDraft = useCallback(
    async (target: CommitDraft, confirmed: ConfirmedDraft) => {
      const committed = await act(() =>
        data.commitChanges({
          engineerId: actingId,
          message: confirmed.message,
          ...(confirmed.reason ? { reason: confirmed.reason } : {}),
          source: target.source,
          transcript: target.transcript,
          ...(target.id ? { draftId: target.id } : {}),
          changes: [{ componentId: confirmed.componentId, action: confirmed.changeType, ...(confirmed.reason ? { description: confirmed.reason } : {}) }],
        }),
      );
      // A rejected commit keeps the card open so nothing the engineer entered is lost.
      if (!committed) return;
      setDraftPreview(null);
      if (target.id) return; // a telemetry draft leaves with the new state
      setDraft(null);
      setCaptureReset((n) => n + 1);
    },
    [act, actingId, data],
  );

  const dismissPending = useCallback(
    (target: CommitDraft) => {
      const dismiss = data.dismissDraft;
      if (!target.id || !dismiss) return;
      void act(() => dismiss({ draftId: target.id!, engineerId: actingId })).then(() => setDraftPreview(null));
    },
    [act, actingId, data],
  );

  const selectNode = useCallback((id: string) => setSelectedNodeId((c) => (c === id ? undefined : id)), []);

  // Only connection-level failures mark the engine unreachable; a rejected action is shown in its own banner.
  const connectionLost = !!error && (CONNECTION_CODES.includes(error.code) || /^HTTP_5/.test(error.code));
  const connection: Connection = loadError || (connectionLost && !busy) ? "error" : state ? "synced" : "connecting";
  const showWorkspace = section === "workspace" || section === "simulation";
  const visualProps = state ? {
    state, selectedNodeId, onNodeSelect: selectNode,
    highlightedNodeIds: !localProjectId || highlight.tone === "sim" ? highlight.ids : undefined,
  } : undefined;

  const verification = state && index && (
    <VerificationPanel
      state={state}
      index={index}
      now={now}
      actingEngineerId={actingId}
      busy={busy}
      reportedResults={reportedResults}
      selectedNodeId={selectedNodeId}
      onSelectNode={setSelectedNodeId}
      filter={testFilter}
      onFilter={setTestFilter}
      onStart={(testId) => void act(() => data.startTest({ testId, engineerId: actingId }))}
      onComplete={(runId, result) =>
        void act(async () => {
          reportedResults.set(runId, result);
          return data.completeTest({ runId, engineerId: actingId, result });
        })
      }
      headerRight={
        showWorkspace ? (
          <span className="hidden lg:block">
            <IconButton label="Collapse activity and verification" onClick={() => setDockOpen(false)}>
              <ChevronDown size={14} />
            </IconButton>
          </span>
        ) : undefined
      }
    />
  );

  const activity = (variant: "dock" | "page") =>
    state &&
    index && (
      <ActivityFeed
        state={state}
        index={index}
        now={now}
        newCommitIds={newCommitIds}
        selectedCommitId={selectedCommitId}
        onSelectCommit={setSelectedCommitId}
        reportedResults={reportedResults}
        variant={variant}
      />
    );

  return (
    <div className="flex min-h-dvh lg:h-dvh lg:overflow-hidden">
      <Sidebar
        section={section}
        onSection={setSection}
        collapsed={nav === "collapsed"}
        robotName={projectName}
        state={state}
        liveCommit={!!propagation}
        simActive={simActive}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          state={state}
          connection={connection}
          robotName={projectName}
          section={section}
          onSection={setSection}
          navCollapsed={nav === "collapsed"}
          onToggleNav={() => setNav(nav === "collapsed" ? "expanded" : "collapsed")}
          engineers={engineers}
          onAddEngineer={addGuest}
          actingEngineerId={actingId}
          onActingEngineer={setActingId}
          simActive={simActive}
          onExitSimulation={exitSimulation}
          local={!!localProjectId}
          projectMenu={<ProjectMenu currentId={localProjectId} />}
        />
        {localProjectId && state && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-panel px-3 py-2 sm:hidden">
            <span className="truncate font-medium">{projectName}</span>
            <span className="shrink-0 text-[11px] text-muted">Saved in this browser</span>
          </div>
        )}

        {!state || !index || !metrics ? (
          <LoadingOrError
            loading={loading || (!error && !loadError)}
            error={error?.error ?? loadError}
            local={!!localProjectId}
            onRetry={() => data.refresh().catch((e: unknown) => setLoadError(describe(e)))}
          />
        ) : (
          <>
            <StatusStrip state={state} index={index} metrics={metrics} conflicts={conflictCount} now={now} onOpen={openTests} />

            {actionError && (
              <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-bad/30 bg-bad/[0.07] px-4 py-1.5 text-[12px]">
                <AlertTriangle size={13} className="shrink-0 text-bad" />
                <p className="flex-1 text-muted">{actionError}</p>
                <IconButton label="Dismiss error" onClick={() => setActionError(null)}>
                  <X size={13} />
                </IconButton>
              </div>
            )}

            <main className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
              {/* The workspace stays mounted so the 3D canvas and graph keep their state across views. */}
              <div className={showWorkspace ? "flex min-h-0 flex-1 flex-col gap-px bg-line lg:flex-row" : "hidden"}>
                <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-px">
                  <div className={`grid min-h-0 min-w-0 flex-1 gap-px ${focus ? "lg:grid-cols-1" : "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"}`}>
                    <section aria-label="Digital twin" className={`${focus === "graph" ? "hidden" : "flex"} ${localProjectId ? "h-auto" : "h-[600px]"} min-h-0 min-w-0 flex-col bg-panel lg:h-auto`}>
                      <PanelHeader
                        title="Digital twin"
                        meta={`${state.components.length} components`}
                        right={<>{projectTools}<FocusToggle panel="robot" focus={focus} onFocus={setFocus} label="digital twin" /></>}
                      />
                      <div className="relative min-h-0 flex-1">
                        <div className={localProjectId ? "overflow-y-auto lg:absolute lg:inset-0" : "absolute inset-0 overflow-y-auto [&_[data-mode='3d']]:!min-h-[220px]"}>
                          {renderModel ? renderModel({ state, selectedNodeId, onNodeSelect: selectNode, highlightedNodeIds: highlight.tone === "sim" ? highlight.ids : undefined }, explicitCommit) :
                            <RobotModel state={state} highlightedNodeIds={highlight.ids} selectedNodeId={selectedNodeId} onNodeSelect={selectNode} />}
                        </div>
                      </div>
                    </section>

                    <section aria-label="Dependency graph" className={`${focus === "robot" ? "hidden" : "flex"} h-[600px] min-h-0 min-w-0 flex-col bg-panel lg:h-auto`}>
                      <PanelHeader
                        title="Dependency graph"
                        right={
                          <>
                            {highlight.label && <HighlightChip label={highlight.label} count={highlight.ids.length} tone={highlight.tone} />}
                            {busy && <RefreshCw size={12} className="animate-spin text-faint" aria-label="Saving" />}
                            <select
                              aria-label="Highlight a system"
                              value={category ?? ""}
                              onChange={(e) => setCategory(e.target.value || null)}
                              className="h-6 max-w-[130px] rounded-[5px] border border-line bg-raised px-1 text-[11.5px] text-fg"
                            >
                              <option value="">All systems</option>
                              {[...new Set(state.components.map((c) => c.category))].map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat} ({state.components.filter((c) => c.category === cat).length})
                                </option>
                              ))}
                            </select>
                            <FocusToggle panel="graph" focus={focus} onFocus={setFocus} label="dependency graph" />
                          </>
                        }
                      />
                      <div className="relative min-h-0 flex-1 overflow-hidden">
                        <div className="absolute inset-0 [&>*]:!min-h-0">
                          {visualProps && <DependencyGraph {...visualProps} displayCommit={localProjectId ? explicitCommit : undefined}
                            systemNodeIds={localProjectId && highlight.tone === "system" ? highlight.ids : undefined} />}
                        </div>
                        {propagation && (
                          <div className="pointer-events-none absolute top-12 right-3 z-20 w-[min(400px,calc(100%-1.5rem))]">
                            <div className="pointer-events-auto">
                              <PropagationBanner commit={propagation} index={index} />
                            </div>
                          </div>
                        )}
                      </div>
                      {selectedNodeId && (index.components.has(selectedNodeId) || index.tests.has(selectedNodeId)) ? (
                        <NodeInspector
                          id={selectedNodeId}
                          state={state}
                          index={index}
                          now={now}
                          onClose={() => setSelectedNodeId(undefined)}
                          onSimulate={(id) => {
                            setSimSelection((s) => ({ ...s, componentIds: [...new Set([...s.componentIds, id])] }));
                            setSection("simulation");
                          }}
                          onOpenTests={() => openTests("all")}
                        />
                      ) : (
                        <Legend />
                      )}
                    </section>
                  </div>

                  <div className={focus ? "hidden" : "flex shrink-0 flex-col"}>
                    {dockOpen ? (
                      <div className="grid gap-px bg-line md:grid-cols-2 lg:h-[clamp(240px,34vh,320px)]">
                        <div className="h-[420px] min-h-0 lg:h-auto">{activity("dock")}</div>
                        <div className="h-[420px] min-h-0 lg:h-auto">{verification}</div>
                      </div>
                    ) : (
                      <DockBar state={state} now={now} newCommitIds={newCommitIds} onOpen={() => setDockOpen(true)} />
                    )}
                  </div>
                </div>

                {section === "simulation" && (
                  <aside className="h-[560px] min-h-0 shrink-0 lg:h-auto lg:w-[340px] xl:w-[360px]">
                    <SimulationPanel
                      state={state}
                      index={index}
                      selection={simSelection}
                      onSelection={setSimSelection}
                      simulate={data.simulateChanges}
                      onResult={setSimResult}
                      onClose={exitSimulation}
                      canCommit={!!actingId}
                      busy={busy}
                      onCommit={async (changes: ComponentChange[], message: string) => {
                        await act(() => data.commitChanges({ engineerId: actingId, message, changes, source: "manual" }));
                      }}
                    />
                  </aside>
                )}
              </div>

              {section === "commits" && <PageFrame>{activity("page")}</PageFrame>}
              {section === "verification" && <PageFrame wide>{verification}</PageFrame>}
            </main>

            <CaptureBar
              selected={selectedNodeId ? index.components.get(selectedNodeId) : undefined}
              acting={acting}
              drafting={drafting}
              disabled={!actingId}
              resetSignal={captureReset}
              onClearSelected={() => setSelectedNodeId(undefined)}
              onSubmit={(text, source) => void draftChange(text, source)}
            >
              {reviewDraft ? (
                <ConfirmCard
                  key={reviewDraft.id ?? `${reviewDraft.transcript}:${reviewDraft.componentId}:${reviewDraft.parser}`}
                  draft={reviewDraft}
                  state={state}
                  index={index}
                  actingName={acting?.name.split(" ")[0]}
                  busy={busy}
                  simulate={data.simulateChanges}
                  onPreview={setDraftPreview}
                  onConfirm={(confirmed) => void confirmDraft(reviewDraft, confirmed)}
                  onCancel={reviewDraft.id ? () => dismissPending(reviewDraft) : cancelDraft}
                  cancelLabel={reviewDraft.id ? "Dismiss" : "Cancel"}
                  onLater={reviewDraft.id ? () => setLaterDraftIds((ids) => [...ids, reviewDraft.id!]) : undefined}
                />
              ) : (
                pendingDrafts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLaterDraftIds([])}
                    className="flex h-7 items-center gap-1.5 rounded-[6px] border border-dashed border-sim/50 bg-raised px-2.5 text-[12px] text-sim shadow-[0_8px_24px_rgba(0,0,0,0.4)] hover:bg-hover"
                  >
                    {plural(pendingDrafts.length, "reported change")} waiting · Review
                  </button>
                )
              )}
            </CaptureBar>
          </>
        )}
      </div>
    </div>
  );
}

function PageFrame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 justify-center p-0 lg:p-4">
      <div className={`h-[calc(100dvh-88px)] w-full overflow-hidden border-line lg:h-auto lg:rounded-[8px] lg:border ${wide ? "max-w-[1180px]" : "max-w-[920px]"}`}>{children}</div>
    </div>
  );
}

function FocusToggle({ panel, focus, onFocus, label }: { panel: Exclude<Focus, null>; focus: Focus; onFocus: (f: Focus) => void; label: string }) {
  const active = focus === panel;
  return (
    <span className="hidden lg:block">
      <IconButton label={active ? "Restore workspace layout" : `Expand ${label}`} pressed={active} onClick={() => onFocus(active ? null : panel)}>
        {active ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
      </IconButton>
    </span>
  );
}

function HighlightChip({ label, count, tone }: { label: string; count: number; tone: "sim" | "commit" | "live" | "system" | null }) {
  const color = tone === "sim" ? "var(--color-sim)" : tone === "live" ? "var(--color-warn)" : tone === "commit" ? "var(--color-accent)" : "var(--color-muted)";
  return (
    <span className="hidden max-w-[200px] min-w-0 items-center gap-1.5 rounded-[5px] border border-line bg-bg px-1.5 py-0.5 text-[11px] text-muted 2xl:flex">
      <span className={`h-px w-3 shrink-0 border-t ${tone === "sim" ? "border-dashed" : ""}`} style={{ borderColor: color }} aria-hidden />
      <span className="truncate">{label}</span>
      <Mono className="text-[10.5px] text-faint">{count}</Mono>
    </span>
  );
}

function Legend() {
  const item = (color: string, label: string) => (
    <span className="flex items-center gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
  return (
    <div className="flex h-11 shrink-0 items-center gap-4 overflow-hidden border-t border-line px-3 text-[11.5px] whitespace-nowrap text-faint">
      {item("var(--color-ok)", "Valid")}
      {item("var(--color-warn)", "Stale")}
      {item("var(--color-bad)", "Failed")}
      {item("var(--color-run)", "Running")}
      <span className="flex items-center gap-1.5">
        <span className="w-3.5 border-t border-accent" />
        Propagation
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-3.5 border-t border-dashed border-sim" />
        What-if
      </span>
      <span className="ml-auto hidden 2xl:inline">Select a node to inspect it</span>
    </div>
  );
}

function DockBar({
  state,
  now,
  newCommitIds,
  onOpen,
}: {
  state: NonNullable<ReturnType<typeof useDashboardState>["state"]>;
  now: number;
  newCommitIds: Set<string>;
  onOpen: () => void;
}) {
  const latest = sortCommitsDesc(state.commits)[0];
  return (
    <div className="flex h-10 items-center gap-3 bg-panel px-3 text-[12px]">
      <span className="shrink-0 text-faint">Latest</span>
      {latest ? (
        <span key={latest.id} className={`flex min-w-0 flex-1 items-center gap-2 rounded-[4px] px-1 ${newCommitIds.has(latest.id) ? "phylo-arrive" : ""}`}>
          <Avatar engineer={latest.author} size={18} />
          <span className="shrink-0 font-medium">{latest.author.name}</span>
          <span className="min-w-0 truncate text-muted">{latest.message}</span>
          <Mono className="shrink-0 text-faint">r{latest.revision}</Mono>
          <SourceBadge commit={latest} />
          <span className="shrink-0 font-mono text-[11px] text-faint">{timeAgo(latest.timestamp, now)}</span>
        </span>
      ) : (
        <span className="flex-1 text-muted">No engineering commits yet</span>
      )}
      <Button variant="ghost" onClick={onOpen}>
        <ChevronUp size={12} aria-hidden /> Activity &amp; verification
      </Button>
    </div>
  );
}

function LoadingOrError({ loading, error, local, onRetry }: { loading: boolean; error: string | null; local: boolean; onRetry: () => void }) {
  if (error) {
    return (
      <div className="grid flex-1 place-items-center p-6">
        <div className="max-w-sm text-center">
          <AlertTriangle size={22} className="mx-auto text-bad" />
          <p className="mt-2 text-[13px] font-medium">Can&apos;t load project state</p>
          <p className="mt-1 text-[12px] text-muted">{error}</p>
          {!local && <p className="mt-2 text-[11.5px] text-faint">
            Check that <Mono>.env.local</Mono> has the Supabase values and the server was restarted after adding it.
          </p>}
          <div className="mt-3 flex justify-center">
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
      <div className="flex h-10 items-center gap-6 border-b border-line bg-panel px-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-2.5 w-20 animate-pulse rounded bg-raised" />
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
