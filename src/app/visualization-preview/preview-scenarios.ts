import { applyCommit, completeTest, simulateCommit, startTest } from "../../engine";
import type { CommitRequest, ProjectState } from "../../types";

export const DEMO_MOTOR_ID = "front-left-motor";
export const DEMO_BATTERY_ID = "battery";
export const DEMO_CALIBRATION_ID = "drivetrain-calibration";

const calibrationEngineerId = "engineer-priya";
const demoCommits = {
  motor: {
    engineerId: "engineer-alex",
    message: "Replace front-left motor",
    changes: [{ componentId: DEMO_MOTOR_ID, action: "replace" }],
  },
  sensors: {
    engineerId: "engineer-jordan",
    message: "Replace camera and LiDAR",
    changes: [{ componentId: "camera", action: "replace" }, { componentId: "lidar", action: "replace" }],
  },
} satisfies Record<string, Omit<CommitRequest, "expectedStateVersion">>;

export type DemoCommit = keyof typeof demoCommits;

export function applyDemoCommit(state: ProjectState, scenario: DemoCommit, timestamp: string) {
  return applyCommit(state, { ...demoCommits[scenario], expectedStateVersion: state.stateVersion }, {
    id: `preview-commit-${state.revision + 1}`, timestamp,
  });
}

export function simulateBatteryReplacement(state: ProjectState) {
  return simulateCommit(state, [{ componentId: DEMO_BATTERY_ID, action: "replace" }]);
}

export const calibrationTiming = { changeAt: 650, completeAt: 1850 } as const;

export function playCalibrationConflict(state: ProjectState, startTime: number) {
  const timestamp = (offset: number) => new Date(startTime + offset).toISOString();
  const started = startTest(state, {
    action: "start", testId: DEMO_CALIBRATION_ID, engineerId: calibrationEngineerId,
    expectedStateVersion: state.stateVersion,
  }, { id: `preview-run-${state.stateVersion + 1}`, timestamp: timestamp(0) });
  const changed = applyDemoCommit(started.state, "motor", timestamp(calibrationTiming.changeAt));
  const completed = completeTest(changed.state, {
    action: "complete", runId: started.run.id, engineerId: started.run.engineerId, result: "passed",
    expectedStateVersion: changed.state.stateVersion,
  }, { timestamp: timestamp(calibrationTiming.completeAt) });
  return { started, changed, completed };
}
