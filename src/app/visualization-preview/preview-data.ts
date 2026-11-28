import type { ComponentChange, Engineer, EngineeringCommit, ProjectState, SimulationResult, TestRun } from "../../types";

const engineers: Engineer[] = [
  { id: "preview-maya", name: "Maya Chen", role: "Mechanical engineer" },
  { id: "preview-noah", name: "Noah Patel", role: "Verification engineer" },
];

export const initialState: ProjectState = {
  revision: 0,
  stateVersion: 0,
  engineers,
  components: [
    { id: "motor-fl", name: "Front-left motor", category: "Drive motor", version: 3, description: "Drives the front-left wheel through the reduction stage." },
    { id: "motor-fr", name: "Front-right motor", category: "Drive motor", version: 2, description: "Drives the front-right wheel through the reduction stage." },
    { id: "motor-rl", name: "Rear-left motor", category: "Drive motor", version: 2, description: "Rear-left drive module and wheel encoder assembly." },
    { id: "motor-rr", name: "Rear-right motor", category: "Drive motor", version: 2, description: "Rear-right drive module and wheel encoder assembly." },
    { id: "drive-controller", name: "Motor controller", category: "Electronics", version: 4, description: "Motor command and encoder feedback interface." },
    { id: "battery", name: "Battery pack", category: "Power", version: 1, description: "Removable central power pack retained by two cross-straps." },
    { id: "imu", name: "IMU sensor", category: "Sensor", version: 2, description: "Chassis-mounted inertial sensor used during drive calibration." },
    { id: "arm", name: "Robotic arm", category: "Mechanism", version: 2, description: "Pivoting manipulator with a front-mounted gripper." },
    { id: "power-distribution", name: "Power distribution", category: "Subsystem", version: 3, description: "Power bus and distribution electronics." },
    { id: "drivetrain", name: "Drivetrain", category: "Subsystem", version: 6, description: "Four-wheel motion assembly and its control inputs." },
  ],
  dependencies: [
    { source: "motor-fl", target: "drivetrain" },
    { source: "motor-fr", target: "drivetrain" },
    { source: "motor-rl", target: "drivetrain" },
    { source: "motor-rr", target: "drivetrain" },
    { source: "imu", target: "drivetrain" },
    { source: "battery", target: "power-distribution" },
    { source: "drive-controller", target: "power-distribution" },
    { source: "power-distribution", target: "drivetrain" },
    { source: "drivetrain", target: "drive-calibration" },
    { source: "drivetrain", target: "traction-test" },
    { source: "power-distribution", target: "load-test" },
    { source: "arm", target: "grip-test" },
  ],
  tests: [
    { id: "drive-calibration", name: "Drive calibration", description: "Checks straight-line drive and heading calibration.", status: "valid", durationMinutes: 8, verifiedVersions: { "motor-fl": 3, "motor-fr": 2, "motor-rl": 2, "motor-rr": 2, "drive-controller": 4, battery: 1, imu: 2, "power-distribution": 3, drivetrain: 6 } },
    { id: "traction-test", name: "Traction check", description: "Checks wheel response under load.", status: "valid", durationMinutes: 5, verifiedVersions: { "motor-fl": 3, "motor-fr": 2, "motor-rl": 2, "motor-rr": 2, "drive-controller": 4, battery: 1, imu: 2, "power-distribution": 3, drivetrain: 6 } },
    { id: "load-test", name: "Power load check", description: "Checks the power path under representative load.", status: "valid", durationMinutes: 6, verifiedVersions: { battery: 1, "drive-controller": 4, "power-distribution": 3 } },
    { id: "grip-test", name: "Grip retention", description: "Checks whether the manipulator retains a game piece.", status: "valid", durationMinutes: 4, verifiedVersions: { arm: 2 } },
  ],
  testRuns: [],
  commits: [],
};

const driveTests = ["drive-calibration", "traction-test"];

const scenarios = {
  motor: {
    message: "Replace the front-left motor",
    changes: [{ componentId: "motor-fl", action: "replace" }],
    affectedComponentIds: ["motor-fl", "drivetrain"],
    affectedTestIds: driveTests,
  },
  multiple: {
    message: "Replace battery pack and recalibrate IMU",
    changes: [{ componentId: "battery", action: "replace" }, { componentId: "imu", action: "recalibrate" }],
    affectedComponentIds: ["battery", "imu", "power-distribution", "drivetrain"],
    affectedTestIds: ["load-test", ...driveTests],
  },
  propagation: {
    message: "Update the drive motor controller",
    changes: [{ componentId: "drive-controller", action: "update" }],
    affectedComponentIds: ["drive-controller", "power-distribution", "drivetrain"],
    affectedTestIds: ["load-test", ...driveTests],
  },
} satisfies Record<string, { message: string; changes: ComponentChange[]; affectedComponentIds: string[]; affectedTestIds: string[] }>;

export const armSimulation: SimulationResult = {
  affectedComponentIds: ["arm"],
  affectedTestIds: ["grip-test"],
  estimatedRetestMinutes: 4,
  dependencyPaths: [["arm", "grip-test"]],
};

// Local fixture assembly only. Each scenario supplies its impact and expected statuses explicitly.
export function fixtureCommit(state: ProjectState, scenario: keyof typeof scenarios, timestamp: string): ProjectState {
  const { changes, affectedTestIds, affectedComponentIds, message } = scenarios[scenario];
  const changed = new Set(changes.map(({ componentId }) => componentId));
  const revision = state.revision + 1;
  const components = state.components.map((part) => changed.has(part.id) ? { ...part, version: part.version + 1 } : part);
  const commit: EngineeringCommit = {
    id: `preview-commit-${revision}`, revision, author: engineers[0], message, timestamp,
    changes, affectedComponentIds, affectedTestIds,
    beforeVersions: Object.fromEntries(state.components.filter(({ id }) => changed.has(id)).map(({ id, version }) => [id, version])),
    afterVersions: Object.fromEntries(components.filter(({ id }) => changed.has(id)).map(({ id, version }) => [id, version])),
  };

  return {
    ...state, revision, stateVersion: state.stateVersion + 1, components,
    tests: state.tests.map((test) => affectedTestIds.includes(test.id) ? { ...test, status: "stale" } : test),
    commits: [...state.commits, commit],
  };
}

export function fixtureConflict(state: ProjectState, startedAt: number) {
  const [started, committed, completed] = [0, 650, 1850].map((offset) => new Date(startedAt + offset).toISOString());
  const relevant = new Set(Object.keys(initialState.tests[0].verifiedVersions));
  const run: TestRun = {
    id: `preview-run-${state.stateVersion + 1}`, testId: "drive-calibration", engineerId: engineers[1].id,
    startedAt: started, status: "running",
    componentVersions: Object.fromEntries(state.components.filter(({ id }) => relevant.has(id)).map(({ id, version }) => [id, version])),
  };
  const running: ProjectState = { ...state, stateVersion: state.stateVersion + 1, testRuns: [...state.testRuns, run] };
  const motorChanged = fixtureCommit(running, "motor", committed);
  const conflict: ProjectState = {
    ...motorChanged, stateVersion: motorChanged.stateVersion + 1,
    testRuns: [...state.testRuns, { ...run, completedAt: completed, status: "conflict", conflictingComponentIds: ["motor-fl"] }],
  };

  return { running, motorChanged, conflict };
}
