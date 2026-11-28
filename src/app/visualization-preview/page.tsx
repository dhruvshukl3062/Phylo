"use client";

import { Box, Check, CircleDashed, CircuitBoard, FlaskConical, GitCommitHorizontal, GitFork, Layers3, RotateCcw, ShieldAlert, TriangleAlert, Workflow, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DependencyGraph, RobotModel } from "../../components/visualization";
import { createInitialProjectState } from "../../data/robot";
import { getReportedTestResult } from "../../engine";
import type { SimulationResult, TestResponse } from "../../types";
import {
  applyDemoCommit, calibrationTiming, DEMO_BATTERY_ID, playCalibrationConflict, simulateBatteryReplacement, type DemoCommit,
} from "./preview-scenarios";
import styles from "./preview.module.css";

const baselineNotice = "Independent project snapshot loaded.";

const legend = [
  { label: "Valid", icon: Check, tone: "valid" },
  { label: "Stale", icon: TriangleAlert, tone: "stale" },
  { label: "Failed / conflict", icon: ShieldAlert, tone: "failed" },
  { label: "Pending / neutral", icon: CircleDashed, tone: "pending" },
  { label: "Modified / selected", icon: Box, tone: "modified" },
  { label: "What-if impact", icon: FlaskConical, tone: "simulation" },
];

export default function VisualizationPreview() {
  const [state, setState] = useState(createInitialProjectState);
  const [selectedId, setSelectedId] = useState<string>();
  const [simulation, setSimulation] = useState<SimulationResult>();
  const [conflict, setConflict] = useState<TestResponse>();
  const [conflictRunning, setConflictRunning] = useState(false);
  const [notice, setNotice] = useState(baselineNotice);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  function playCommit(scenario: DemoCommit) {
    const { state: next, commit } = applyDemoCommit(state, scenario, new Date().toISOString());
    setSimulation(undefined);
    setConflict(undefined);
    setSelectedId(commit.changes[0]?.componentId);
    setState(next);
    setNotice(`${commit.author.name} · ${commit.message} · ${commit.affectedComponentIds.length} affected components · ${commit.affectedTestIds.length} affected tests`);
  }

  function showSimulation() {
    if (simulation) {
      setSimulation(undefined);
    } else {
      setSimulation(simulateBatteryReplacement(state));
      setSelectedId(DEMO_BATTERY_ID);
    }
  }

  function playConflict() {
    const sequence = playCalibrationConflict(state, Date.now());
    const { engineerId, testId } = sequence.started.run;
    const engineerName = state.engineers.find(({ id }) => id === engineerId)?.name ?? engineerId;
    const testName = state.tests.find(({ id }) => id === testId)?.name ?? testId;
    setSimulation(undefined);
    setConflict(undefined);
    setConflictRunning(true);
    setSelectedId(testId);
    setState(sequence.started.state);
    setNotice(`${engineerName} starts ${testName.toLowerCase()} and records the component versions.`);
    timers.current.push(setTimeout(() => {
      setState(sequence.changed.state);
      setNotice(`${sequence.changed.commit.author.name} replaces the front-left motor while calibration is running.`);
    }, calibrationTiming.changeAt));
    timers.current.push(setTimeout(() => {
      setState(sequence.completed.state);
      setConflict(sequence.completed);
      setConflictRunning(false);
      setNotice(`${engineerName} reports calibration complete. The motor version changed during the run.`);
      timers.current.length = 0;
    }, calibrationTiming.completeAt));
  }

  function reset() {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    setConflictRunning(false);
    setSimulation(undefined);
    setConflict(undefined);
    setSelectedId(undefined);
    setState(createInitialProjectState());
    setNotice(baselineNotice);
  }

  const sharedProps = {
    state,
    selectedNodeId: selectedId,
    onNodeSelect: setSelectedId,
    highlightedNodeIds: simulation ? [...simulation.affectedComponentIds, ...simulation.affectedTestIds] : undefined,
  };
  const selected = state.components.find(({ id }) => id === selectedId) ?? state.tests.find(({ id }) => id === selectedId);
  const conflictTest = conflict?.state.tests.find(({ id }) => id === conflict.run.testId);
  const reportedResult = conflict && getReportedTestResult(conflict.run);

  return (
    <main className={styles.preview}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <div className={styles.brand}><span className={styles.brandIcon}><GitFork size={19} aria-hidden="true" /></span><strong>Phylo</strong><span className={styles.separator} /><span>Visualization preview</span></div>
          <span className={styles.local}><span aria-hidden="true" /> Local engine</span>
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
            <button type="button" onClick={() => playCommit("motor")} disabled={conflictRunning}><Wrench size={16} aria-hidden="true" />Replace front-left motor</button>
            <button type="button" onClick={() => playCommit("sensors")} disabled={conflictRunning}><Layers3 size={16} aria-hidden="true" />Replace camera and LiDAR</button>
            <button type="button" onClick={showSimulation} aria-pressed={!!simulation} disabled={conflictRunning}><FlaskConical size={16} aria-hidden="true" />Simulate battery replacement</button>
            <button type="button" onClick={playConflict} disabled={conflictRunning}><ShieldAlert size={16} aria-hidden="true" />Verification conflict</button>
          </div>
          <div className={styles.notice} data-simulation={!!simulation} role="status">
            {simulation ? <FlaskConical size={15} aria-hidden="true" /> : <GitCommitHorizontal size={15} aria-hidden="true" />}
            <span>{simulation ? `Battery replacement · ${simulation.affectedComponentIds.length} affected components · ${simulation.affectedTestIds.length} affected tests · ${simulation.estimatedRetestMinutes} min estimated serial retesting` : notice}</span>
          </div>
          {conflict && !simulation && (
            <div className={styles.conflictReport} aria-label="Calibration result" role="status">
              <div className={styles.conflictSummary}>
                <strong>{conflictTest?.name ?? "Calibration"}</strong>
                <span>Run <b data-result={conflict.run.status}>{conflict.run.status}</b></span>
                {reportedResult && <span>Reported result <b data-result={reportedResult}>{reportedResult}</b></span>}
                {conflictTest && <span>Verification <b data-result={conflictTest.status}>{conflictTest.status}</b> · {conflictTest.durationMinutes} min</span>}
              </div>
              {conflict.run.conflictingComponentIds?.map((id) => {
                const part = conflict.state.components.find((component) => component.id === id);
                const captured = conflict.run.componentVersions[id];
                return (
                  <div className={styles.versionDiff} key={id}>
                    <strong>{part?.name ?? id}</strong>
                    <span>{captured === undefined ? "Absent at test start" : `v${captured} at test start`}</span>
                    <span aria-hidden="true">→</span>
                    <span>{part ? `v${part.version} at completion` : "Absent at completion"}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className={styles.panels}>
          <section className={styles.panel} aria-labelledby="graph-heading">
            <div className={styles.panelHeader}>
              <div><Workflow size={17} aria-hidden="true" /><h2 id="graph-heading">Dependency graph</h2></div>
              {selected ? <button className={styles.clear} type="button" onClick={() => setSelectedId(undefined)} title="Clear selection" aria-label="Clear selection"><span>{selected.name}</span><X size={14} aria-hidden="true" /></button> : <span className={styles.panelMeta}>{state.components.length + state.tests.length} nodes · {state.dependencies.length} edges</span>}
            </div>
            <div className={styles.graphFrame}><DependencyGraph {...sharedProps} /></div>
            <ul className={styles.legend} aria-label="Graph status legend">
              {legend.map(({ label, icon: Icon, tone }) => <li data-tone={tone} key={tone}><Icon size={13} aria-hidden="true" />{label}</li>)}
            </ul>
          </section>

          <section className={styles.panel} aria-labelledby="robot-heading">
            <div className={styles.panelHeader}><div><CircuitBoard size={17} aria-hidden="true" /><h2 id="robot-heading">Robot assembly</h2></div><span className={styles.panelMeta}>{state.components.length} components</span></div>
            <div className={styles.robotFrame}><RobotModel {...sharedProps} /></div>
          </section>
        </div>
      </div>
    </main>
  );
}
