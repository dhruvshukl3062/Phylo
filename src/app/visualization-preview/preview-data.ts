import type { ComponentVersions, ProjectState, SimulationResult, TestResult, TestRun } from "../../types";
import type { PreviewEngine } from "./preview-engine";

// Temporary, preview-only snapshots. The handoff specifies the IDs, counts, and
// three outcomes. Edge wiring, initial versions, and per-test timings here are illustrative.
const components = [
  ["front-left-motor", "Front-left motor", "Actuation", 3, "Left drive motor mounted on the front axle."],
  ["front-right-motor", "Front-right motor", "Actuation", 2, "Right drive motor mounted on the front axle."],
  ["motor-controller", "Motor controller", "Electronics", 4, "Commands the two tracked drive motors."],
  ["drivetrain", "Drivetrain", "Subsystem", 6, "Transfers motor torque to the wheels."],
  ["wheel-encoder", "Wheel encoder", "Sensor", 2, "Measures wheel motion for odometry."],
  ["battery", "Battery", "Power", 2, "Supplies the robot's electrical system."],
  ["power-distribution", "Power distribution", "Power", 2, "Routes power to the robot's controllers."],
  ["imu", "IMU", "Sensor", 2, "Measures chassis acceleration and angular velocity."],
  ["lidar", "LiDAR", "Sensor", 1, "Measures range around the robot."],
  ["camera", "Camera", "Sensor", 1, "Provides front-facing visual input."],
  ["navigation", "Navigation", "Subsystem", 4, "Combines sensor and drivetrain inputs for localization."],
  ["robotic-arm", "Robotic arm", "Subsystem", 3, "Positions the gripper relative to the chassis."],
  ["arm-controller", "Arm controller", "Electronics", 2, "Commands the arm actuators."],
  ["gripper", "Gripper", "Actuation", 2, "Grasps and retains game pieces."],
  ["chassis", "Chassis", "Structure", 3, "Supports the drivetrain, sensor mounts, and arm."],
  ["safety-controller", "Safety controller", "Electronics", 2, "Coordinates the emergency stop."],
] as const;

const testDefinitions = [
  ["motor-controller-check", "Motor controller check", 6, "motor-controller"],
  ["drivetrain-calibration", "Drivetrain calibration", 10, "drivetrain"],
  ["power-integrity", "Power integrity", 7, "power-distribution"],
  ["imu-calibration", "IMU calibration", 4, "imu"],
  ["lidar-alignment", "LiDAR alignment", 5, "lidar"],
  ["camera-calibration", "Camera calibration", 5, "camera"],
  ["navigation-localization", "Navigation localization", 9, "navigation"],
  ["arm-repeatability", "Arm repeatability", 8, "robotic-arm"],
  ["gripper-retention", "Gripper retention", 5, "gripper"],
  ["emergency-stop-check", "Emergency stop check", 5, "safety-controller"],
] as const;

const componentConnections = [
  ["battery", "power-distribution"],
  ["power-distribution", "motor-controller"], ["power-distribution", "arm-controller"],
  ["power-distribution", "safety-controller"],
  ["motor-controller", "front-left-motor"], ["motor-controller", "front-right-motor"],
  ["front-left-motor", "drivetrain"], ["front-right-motor", "drivetrain"],
  ["wheel-encoder", "drivetrain"], ["wheel-encoder", "navigation"],
  ["chassis", "drivetrain"], ["chassis", "robotic-arm"],
  ["drivetrain", "navigation"], ["imu", "navigation"], ["lidar", "navigation"], ["camera", "navigation"],
  ["arm-controller", "robotic-arm"], ["safety-controller", "robotic-arm"],
  ["robotic-arm", "gripper"],
] as const;

const calibrationParts = ["drivetrain", "front-left-motor", "front-right-motor", "motor-controller", "wheel-encoder"];
const motorAffectedComponents = ["front-left-motor", "drivetrain", "navigation"];
const motorAffectedTests = ["drivetrain-calibration", "navigation-localization"];

const batteryImpact: SimulationResult = {
  affectedComponentIds: [
    "battery", "power-distribution", "motor-controller", "front-left-motor", "front-right-motor",
    "drivetrain", "navigation", "arm-controller", "robotic-arm", "gripper", "safety-controller",
  ],
  affectedTestIds: [
    "power-integrity", "motor-controller-check", "drivetrain-calibration", "navigation-localization",
    "arm-repeatability", "gripper-retention", "emergency-stop-check",
  ],
  estimatedRetestMinutes: 50,
  dependencyPaths: [
    ["battery", "power-distribution", "power-integrity"],
    ["battery", "power-distribution", "motor-controller", "motor-controller-check"],
    ["battery", "power-distribution", "motor-controller", "front-left-motor", "drivetrain", "drivetrain-calibration"],
    ["battery", "power-distribution", "motor-controller", "front-left-motor", "drivetrain", "navigation", "navigation-localization"],
    ["battery", "power-distribution", "arm-controller", "robotic-arm", "arm-repeatability"],
    ["battery", "power-distribution", "arm-controller", "robotic-arm", "gripper", "gripper-retention"],
    ["battery", "power-distribution", "safety-controller", "emergency-stop-check"],
  ],
};

function versions(state: Pick<ProjectState, "components">, ids: readonly string[]): ComponentVersions {
  return Object.fromEntries(state.components.filter(({ id }) => ids.includes(id)).map(({ id, version }) => [id, version]));
}

type FixtureCompletedRun = TestRun & { result: TestResult };

export const fixtureEngine: PreviewEngine = {
  createInitialProjectState() {
    const parts = components.map(([id, name, category, version, description]) => ({ id, name, category, version, description }));
    return {
      revision: 0, stateVersion: 0, components: parts,
      engineers: [
        { id: "engineer-alex", name: "Alex", role: "Mechanical engineer" },
        { id: "engineer-priya", name: "Priya", role: "Verification engineer" },
      ],
      dependencies: [
        ...componentConnections.map(([source, target]) => ({ source, target })),
        ...testDefinitions.map(([target, , , source]) => ({ source, target })),
      ],
      tests: testDefinitions.map(([id, name, durationMinutes, source]) => ({
        id, name, durationMinutes, description: name, status: "valid",
        verifiedVersions: versions({ components: parts }, id === "drivetrain-calibration" ? calibrationParts : [source]),
      })),
      commits: [], testRuns: [],
    };
  },
  applyCommit(state, request, context) {
    const author = state.engineers.find(({ id }) => id === request.engineerId);
    if (!author) throw new Error("Missing fixture engineer");
    const revision = state.revision + 1;
    const components = state.components.map((part) => (
      part.id === "front-left-motor" ? { ...part, version: part.version + 1 } : part
    ));
    const commit = {
      id: context.id, revision, author, message: request.message, timestamp: context.timestamp,
      changes: request.changes, affectedComponentIds: [...motorAffectedComponents], affectedTestIds: [...motorAffectedTests],
      beforeVersions: versions(state, ["front-left-motor"]),
      afterVersions: versions({ components }, ["front-left-motor"]),
    };
    return {
      commit,
      state: {
        ...state, revision, stateVersion: state.stateVersion + 1, components, commits: [...state.commits, commit],
        tests: state.tests.map((test) => motorAffectedTests.includes(test.id) ? { ...test, status: "stale" } : test),
      },
    };
  },
  simulateCommit() {
    return structuredClone(batteryImpact);
  },
  startTest(state, request, context) {
    const run: TestRun = {
      id: context.id, testId: request.testId, engineerId: request.engineerId,
      startedAt: context.timestamp, status: "running", componentVersions: versions(state, calibrationParts),
    };
    return { run, state: { ...state, stateVersion: state.stateVersion + 1, testRuns: [...state.testRuns, run] } };
  },
  completeTest(state, request, context) {
    const started = state.testRuns.find(({ id }) => id === request.runId);
    if (!started) throw new Error("Missing fixture test run");
    const run: FixtureCompletedRun = {
      ...started, completedAt: context.timestamp, status: "conflict",
      conflictingComponentIds: ["front-left-motor"], result: request.result,
    };
    return {
      run,
      state: { ...state, stateVersion: state.stateVersion + 1, testRuns: state.testRuns.map((item) => item.id === run.id ? run : item) },
    };
  },
  getReportedTestResult(run) {
    return "result" in run && (run.result === "passed" || run.result === "failed") ? run.result : undefined;
  },
};
