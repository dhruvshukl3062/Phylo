import type { applyCommit, completeTest, simulateCommit, startTest } from "../../engine";
import type { ProjectState, TestResult, TestRun } from "../../types";
import { fixtureEngine } from "./preview-data";

export interface PreviewEngine {
  createInitialProjectState(): ProjectState;
  applyCommit: typeof applyCommit;
  startTest: typeof startTest;
  completeTest: typeof completeTest;
  simulateCommit: typeof simulateCommit;
  getReportedTestResult(run: TestRun): TestResult | null | undefined;
}

// When src/data/robot.ts and the engine implementation land, import the factory
// and functions here, swap this provider, and remove the temporary fixtures.
export const previewEngine: PreviewEngine = fixtureEngine;
export const previewSourceLabel = "Temporary fixtures";

export const DEMO = {
  alex: "engineer-alex",
  priya: "engineer-priya",
  motor: "front-left-motor",
  battery: "battery",
  calibration: "drivetrain-calibration",
} as const;

export function replaceFrontLeftMotor(engine: PreviewEngine, state: ProjectState, timestamp: string) {
  return engine.applyCommit(state, {
    engineerId: DEMO.alex,
    expectedStateVersion: state.stateVersion,
    message: "Replace front-left motor",
    changes: [{ componentId: DEMO.motor, action: "replace" }],
  }, { id: `preview-commit-${state.revision + 1}`, timestamp });
}

export function simulateBatteryReplacement(engine: PreviewEngine, state: ProjectState) {
  return engine.simulateCommit(state, [{ componentId: DEMO.battery, action: "replace" }]);
}

export function playCalibrationConflict(engine: PreviewEngine, state: ProjectState, startTime: number) {
  const timestamp = (offset: number) => new Date(startTime + offset).toISOString();
  const started = engine.startTest(state, {
    action: "start", testId: DEMO.calibration, engineerId: DEMO.priya, expectedStateVersion: state.stateVersion,
  }, { id: `preview-run-${state.stateVersion + 1}`, timestamp: timestamp(0) });
  const changed = replaceFrontLeftMotor(engine, started.state, timestamp(650));
  const completed = engine.completeTest(changed.state, {
    action: "complete", runId: started.run.id, engineerId: DEMO.priya, result: "passed",
    expectedStateVersion: changed.state.stateVersion,
  }, { timestamp: timestamp(1850) });
  return { started, changed, completed };
}
