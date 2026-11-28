"use client";

import { Box, Check, CircleDashed, CircuitBoard, FlaskConical, GitCommitHorizontal, GitFork, Layers3, RotateCcw, ShieldAlert, TriangleAlert, Workflow, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DependencyGraph, RobotModel } from "../../components/visualization";
import { armSimulation, fixtureCommit, fixtureConflict, initialState } from "./preview-data";
import styles from "./preview.module.css";

const simulationIds = [...armSimulation.affectedComponentIds, ...armSimulation.affectedTestIds];

const legend = [
  { label: "Valid", icon: Check, tone: "valid" },
  { label: "Stale", icon: TriangleAlert, tone: "stale" },
  { label: "Failed / conflict", icon: ShieldAlert, tone: "failed" },
  { label: "Pending / neutral", icon: CircleDashed, tone: "pending" },
  { label: "Modified / selected", icon: Box, tone: "modified" },
  { label: "What-if impact", icon: FlaskConical, tone: "simulation" },
];

export default function VisualizationPreview() {
  const [state, setState] = useState(initialState);
  const [selectedId, setSelectedId] = useState<string>();
  const [simulation, setSimulation] = useState(false);
  const [conflictRunning, setConflictRunning] = useState(false);
  const [notice, setNotice] = useState("Baseline loaded. All verification tests are valid.");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  function playCommit(scenario: Parameters<typeof fixtureCommit>[1], selection: string) {
    const next = fixtureCommit(state, scenario, new Date().toISOString());
    setSimulation(false);
    setSelectedId(selection);
    setState(next);
    const commit = next.commits[next.commits.length - 1];
    setNotice(`${commit.message}. ${commit.affectedTestIds.length} verification tests in the impact set.`);
  }

  function showSimulation() {
    setSimulation(!simulation);
    if (!simulation) setSelectedId("arm");
  }

  function playConflict() {
    const sequence = fixtureConflict(state, Date.now());
    setSimulation(false);
    setConflictRunning(true);
    setSelectedId("drive-calibration");
    setState(sequence.running);
    setNotice("Noah starts drive calibration and snapshots the component versions.");
    timers.current.push(setTimeout(() => {
      setState(sequence.motorChanged);
      setNotice("Maya replaces the front-left motor while calibration is running.");
    }, 650));
    timers.current.push(setTimeout(() => {
      setState(sequence.conflict);
      setConflictRunning(false);
      setNotice("Calibration completed with a conflict. The motor version changed during the run.");
      timers.current.length = 0;
    }, 1850));
  }

  function reset() {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    setConflictRunning(false);
    setSimulation(false);
    setSelectedId(undefined);
    setState(initialState);
    setNotice("Baseline loaded. All verification tests are valid.");
  }

  const sharedProps = {
    state,
    selectedNodeId: selectedId,
    onNodeSelect: setSelectedId,
    highlightedNodeIds: simulation ? simulationIds : undefined,
  };
  const selected = state.components.find(({ id }) => id === selectedId) ?? state.tests.find(({ id }) => id === selectedId);

  return (
    <main className={styles.preview}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <div className={styles.brand}><span className={styles.brandIcon}><GitFork size={19} aria-hidden="true" /></span><strong>Phylo</strong><span className={styles.separator} /><span>Visualization preview</span></div>
          <span className={styles.local}><span aria-hidden="true" /> Local fixtures</span>
        </div>
      </header>

      <div className={styles.workspace}>
        <div className={styles.intro}>
          <div>
            <h1>Change impact</h1>
            <p>Trace physical changes from the robot to the verification tests they affect.</p>
          </div>
          <dl className={styles.metrics}>
            <div><dt>Revision</dt><dd>{String(state.revision).padStart(2, "0")}</dd></div>
            <div><dt>State version</dt><dd>{String(state.stateVersion).padStart(2, "0")}</dd></div>
          </dl>
        </div>

        <section className={styles.demo} aria-labelledby="demo-heading">
          <div className={styles.demoHeader}><h2 id="demo-heading">Demo controls</h2><button type="button" className={styles.reset} onClick={reset}><RotateCcw size={14} aria-hidden="true" />Reset preview</button></div>
          <div className={styles.actions}>
            <button type="button" onClick={() => playCommit("motor", "motor-fl")} disabled={conflictRunning}><Wrench size={16} aria-hidden="true" />Replace front-left motor</button>
            <button type="button" onClick={() => playCommit("multiple", "battery")} disabled={conflictRunning}><Layers3 size={16} aria-hidden="true" />Multi-component commit</button>
            <button type="button" onClick={() => playCommit("propagation", "drive-controller")} disabled={conflictRunning}><Workflow size={16} aria-hidden="true" />Show propagation</button>
            <button type="button" onClick={showSimulation} aria-pressed={simulation} disabled={conflictRunning}><FlaskConical size={16} aria-hidden="true" />What-if preview</button>
            <button type="button" onClick={playConflict} disabled={conflictRunning}><ShieldAlert size={16} aria-hidden="true" />Verification conflict</button>
          </div>
          <div className={styles.notice} data-simulation={simulation} role="status">
            {simulation ? <FlaskConical size={15} aria-hidden="true" /> : <GitCommitHorizontal size={15} aria-hidden="true" />}
            <span>{simulation ? `What if we replace the robotic arm? ${armSimulation.affectedTestIds.length} test would need retesting · ${armSimulation.estimatedRetestMinutes} min estimated.` : notice}</span>
          </div>
        </section>

        <div className={styles.panels}>
          <section className={styles.panel} aria-labelledby="graph-heading">
            <div className={styles.panelHeader}>
              <div><Workflow size={17} aria-hidden="true" /><h2 id="graph-heading">Dependency graph</h2></div>
              {selected ? <button className={styles.clear} type="button" onClick={() => setSelectedId(undefined)} title="Clear selection" aria-label="Clear selection"><span>{selected.name}</span><X size={14} aria-hidden="true" /></button> : <span className={styles.panelMeta}>{state.components.length + state.tests.length} nodes</span>}
            </div>
            <div className={styles.graphFrame}><DependencyGraph {...sharedProps} /></div>
            <ul className={styles.legend} aria-label="Graph status legend">
              {legend.map(({ label, icon: Icon, tone }) => <li data-tone={tone} key={tone}><Icon size={13} aria-hidden="true" />{label}</li>)}
            </ul>
          </section>

          <section className={styles.panel} aria-labelledby="robot-heading">
            <div className={styles.panelHeader}><div><CircuitBoard size={17} aria-hidden="true" /><h2 id="robot-heading">Robot schematic</h2></div><span className={styles.panelMeta}>Assembly</span></div>
            <div className={styles.robotFrame}><RobotModel {...sharedProps} /></div>
          </section>
        </div>
      </div>
    </main>
  );
}
