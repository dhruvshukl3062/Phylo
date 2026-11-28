// TEMPORARY development fixture. Developer 2 owns the shared seeded robot
// (src/data/robot.ts). Delete this file and switch the dashboard to the shared
// fixture/backend before final integration.
import type { Component, Dependency, Engineer, ProjectState, VerificationTest } from "../../../types";

const c = (id: string, name: string, category: string, description: string, version = 1): Component => ({
  id,
  name,
  category,
  version,
  description,
});

const components: Component[] = [
  c("battery", "Main battery", "Power", "12V 18Ah SLA battery"),
  c("main-breaker", "Main breaker", "Power", "120A main breaker"),
  c("pdh", "Power distribution hub", "Power", "Distributes power to all subsystems"),
  c("motor-fl", "Front-left drive motor", "Drivetrain", "Brushless drive motor"),
  c("motor-fr", "Front-right drive motor", "Drivetrain", "Brushless drive motor"),
  c("motor-bl", "Back-left drive motor", "Drivetrain", "Brushless drive motor"),
  c("motor-br", "Back-right drive motor", "Drivetrain", "Brushless drive motor"),
  c("gearbox-left", "Left gearbox", "Drivetrain", "8.45:1 two-stage gearbox"),
  c("gearbox-right", "Right gearbox", "Drivetrain", "8.45:1 two-stage gearbox"),
  c("wheels", "Drive wheels", "Drivetrain", "6in traction wheels"),
  c("encoder-fl", "Front-left encoder", "Sensors", "Shaft-mounted encoder on FL motor"),
  c("encoder-fr", "Front-right encoder", "Sensors", "Shaft-mounted encoder on FR motor"),
  c("gyro", "Gyroscope", "Sensors", "9-axis IMU"),
  c("camera", "Vision camera", "Sensors", "AprilTag camera"),
  c("roborio", "Robot controller", "Control", "Main controller"),
  c("can-bus", "CAN bus", "Control", "CAN wiring harness", 2),
  c("radio", "Robot radio", "Control", "Field network radio"),
  c("auto-routine", "Autonomous routine", "Software", "Path-following autonomous code"),
  c("intake-motor", "Intake motor", "Mechanisms", "Intake roller motor"),
  c("intake-roller", "Intake roller", "Mechanisms", "Compliant-wheel intake"),
  c("arm-motor", "Arm motor", "Mechanisms", "Arm pivot motor"),
  c("arm-pivot", "Arm pivot", "Mechanisms", "Arm pivot and hard stop", 2),
];

const t = (id: string, name: string, description: string, durationMinutes: number): VerificationTest => ({
  id,
  name,
  description,
  durationMinutes,
  status: "valid",
  verifiedVersions: {},
});

const tests: VerificationTest[] = [
  t("t-drivetrain", "Drivetrain performance", "Straight-line speed and turning under load", 20),
  t("t-encoder-cal", "Encoder calibration", "Distance-per-tick calibration on a measured run", 10),
  t("t-auto-nav", "Autonomous navigation", "Full autonomous path within tolerance", 25),
  t("t-brownout", "Brownout / current draw", "Peak current under full drive load", 15),
  t("t-battery", "Battery verification", "Resting voltage and internal resistance", 5),
  t("t-network", "Network connectivity", "Radio link and controller heartbeat", 5),
  t("t-can", "CAN health", "All devices enumerate with no bus errors", 5),
  t("t-vision", "Vision targeting", "Tag detection range and latency", 15),
  t("t-gyro-cal", "Gyro calibration", "Heading drift over 60 seconds", 5),
  t("t-intake", "Intake mechanism", "Game piece acquisition cycle", 10),
  t("t-arm", "Arm positioning", "Setpoint accuracy at all positions", 10),
];

const edges: [string, string][] = [
  ["battery", "pdh"],
  ["main-breaker", "pdh"],
  ["pdh", "motor-fl"],
  ["pdh", "motor-fr"],
  ["pdh", "motor-bl"],
  ["pdh", "motor-br"],
  ["pdh", "roborio"],
  ["pdh", "radio"],
  ["pdh", "intake-motor"],
  ["pdh", "arm-motor"],
  ["motor-fl", "gearbox-left"],
  ["motor-bl", "gearbox-left"],
  ["motor-fr", "gearbox-right"],
  ["motor-br", "gearbox-right"],
  ["motor-fl", "encoder-fl"],
  ["motor-fr", "encoder-fr"],
  ["gearbox-left", "t-drivetrain"],
  ["gearbox-right", "t-drivetrain"],
  ["wheels", "t-drivetrain"],
  ["encoder-fl", "t-encoder-cal"],
  ["encoder-fr", "t-encoder-cal"],
  ["encoder-fl", "auto-routine"],
  ["encoder-fr", "auto-routine"],
  ["gyro", "auto-routine"],
  ["camera", "auto-routine"],
  ["auto-routine", "t-auto-nav"],
  ["motor-fl", "t-brownout"],
  ["motor-fr", "t-brownout"],
  ["motor-bl", "t-brownout"],
  ["motor-br", "t-brownout"],
  ["battery", "t-battery"],
  ["main-breaker", "t-battery"],
  ["roborio", "can-bus"],
  ["can-bus", "t-can"],
  ["radio", "t-network"],
  ["roborio", "t-network"],
  ["camera", "t-vision"],
  ["gyro", "t-gyro-cal"],
  ["intake-motor", "intake-roller"],
  ["intake-roller", "t-intake"],
  ["arm-motor", "arm-pivot"],
  ["arm-pivot", "t-arm"],
];
const dependencies: Dependency[] = edges.map(([source, target]) => ({ source, target }));

const engineers: Engineer[] = [
  { id: "eng-priya", name: "Priya Shah", role: "Drivetrain lead" },
  { id: "eng-arjun", name: "Arjun Mehta", role: "Software" },
  { id: "eng-sam", name: "Sam Lee", role: "Electrical" },
];

function upstreamComponents(testId: string): string[] {
  const seen = new Set<string>();
  const stack = [testId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const d of dependencies) if (d.target === id && !seen.has(d.source)) {
      seen.add(d.source);
      stack.push(d.source);
    }
  }
  return [...seen];
}

function createRawFixture(): ProjectState {
  const versionOf = new Map(components.map((x) => [x.id, x.version]));
  const seededTests = tests.map((test) => ({
    ...test,
    verifiedVersions: Object.fromEntries(upstreamComponents(test.id).map((id) => [id, versionOf.get(id)])),
  }));
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  return {
    revision: 3,
    stateVersion: 7,
    components: components.map((x) => ({ ...x })),
    dependencies,
    tests: seededTests,
    engineers,
    commits: [
      {
        id: "cmt-0002",
        revision: 2,
        author: engineers[2],
        message: "Re-crimped CAN connectors at the controller",
        reason: "Intermittent bus-off errors in practice",
        timestamp: minutesAgo(140),
        changes: [{ componentId: "can-bus", action: "repaired", description: "Re-crimped connectors" }],
        affectedComponentIds: ["can-bus"],
        affectedTestIds: ["t-can"],
        beforeVersions: { "can-bus": 1 },
        afterVersions: { "can-bus": 2 },
      },
      {
        id: "cmt-0003",
        revision: 3,
        author: engineers[0],
        message: "Moved arm hard stop 3 mm forward",
        timestamp: minutesAgo(75),
        changes: [{ componentId: "arm-pivot", action: "adjusted", description: "Hard stop position" }],
        affectedComponentIds: ["arm-pivot"],
        affectedTestIds: ["t-arm"],
        beforeVersions: { "arm-pivot": 1 },
        afterVersions: { "arm-pivot": 2 },
      },
    ],
    testRuns: [
      {
        id: "run-0001",
        testId: "t-can",
        engineerId: "eng-sam",
        startedAt: minutesAgo(120),
        completedAt: minutesAgo(115),
        componentVersions: { "can-bus": 2, roborio: 1, pdh: 1, battery: 1, "main-breaker": 1 },
        status: "passed",
      },
      {
        id: "run-0002",
        testId: "t-arm",
        engineerId: "eng-priya",
        startedAt: minutesAgo(60),
        completedAt: minutesAgo(50),
        componentVersions: { "arm-pivot": 2, "arm-motor": 1, pdh: 1, battery: 1, "main-breaker": 1 },
        status: "passed",
      },
    ],
  };
}

// Engineering-style IDs (dotted component paths, T-numbers for tests) for a realistic demo.
const ID_MAP: Record<string, string> = {
  battery: "pwr.battery", "main-breaker": "pwr.breaker", pdh: "pwr.pdh",
  "motor-fl": "drive.motor_fl", "motor-fr": "drive.motor_fr", "motor-bl": "drive.motor_bl", "motor-br": "drive.motor_br",
  "gearbox-left": "drive.gearbox_l", "gearbox-right": "drive.gearbox_r", wheels: "drive.wheels",
  "encoder-fl": "sns.encoder_fl", "encoder-fr": "sns.encoder_fr", gyro: "sns.imu", camera: "sns.camera",
  roborio: "ctl.mcu", "can-bus": "ctl.can", radio: "ctl.radio", "auto-routine": "sw.auto",
  "intake-motor": "intake.motor", "intake-roller": "intake.roller", "arm-motor": "arm.motor", "arm-pivot": "arm.pivot",
  "t-drivetrain": "T-101", "t-encoder-cal": "T-102", "t-auto-nav": "T-103", "t-brownout": "T-104", "t-battery": "T-201",
  "t-network": "T-202", "t-can": "T-203", "t-vision": "T-301", "t-gyro-cal": "T-302", "t-intake": "T-401", "t-arm": "T-402",
};

/** Exposed for tests that reference the readable source IDs. */
export const devId = (raw: string) => ID_MAP[raw] ?? raw;

function remap(value: unknown): unknown {
  if (typeof value === "string") return ID_MAP[value] ?? value;
  if (Array.isArray(value)) return value.map(remap);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [ID_MAP[k] ?? k, k === "name" || k === "description" || k === "message" || k === "reason" ? v : remap(v)]));
  }
  return value;
}

export function createDevFixture(): ProjectState {
  return remap(createRawFixture()) as ProjectState;
}
