import type { ProjectState } from "../types";

// ponytail: backend-owned demo seed so the DB can be initialised before src/data/robot.ts exists.
// Swap the body for `return structuredClone(robotState)` once Developer 2 publishes it.
export function createSeedState(): ProjectState {
  return {
    revision: 0,
    stateVersion: 0,
    engineers: [
      { id: "eng-a", name: "Engineer A", role: "Controls" },
      { id: "eng-b", name: "Engineer B", role: "Mechanical" },
      { id: "eng-c", name: "Engineer C", role: "Electrical" },
    ],
    components: [
      { id: "battery", name: "Battery Pack", category: "power", version: 1, description: "24V LiFePO4 pack" },
      { id: "power-distribution", name: "Power Distribution Board", category: "power", version: 1, description: "Fused 24V/12V/5V rails" },
      { id: "motor-controller", name: "Motor Controller", category: "electronics", version: 1, description: "Quad-channel ESC" },
      { id: "motor-fl", name: "Front-Left Motor", category: "actuator", version: 1, description: "Brushless drive motor" },
      { id: "motor-fr", name: "Front-Right Motor", category: "actuator", version: 1, description: "Brushless drive motor" },
      { id: "motor-rl", name: "Rear-Left Motor", category: "actuator", version: 1, description: "Brushless drive motor" },
      { id: "motor-rr", name: "Rear-Right Motor", category: "actuator", version: 1, description: "Brushless drive motor" },
      { id: "drivetrain", name: "Drivetrain", category: "subsystem", version: 1, description: "Four-wheel skid-steer drivetrain" },
      { id: "imu", name: "IMU", category: "sensor", version: 1, description: "9-DoF inertial measurement unit" },
      { id: "lidar", name: "LiDAR", category: "sensor", version: 1, description: "2D scanning LiDAR" },
      { id: "navigation", name: "Navigation Stack", category: "software", version: 1, description: "Localisation and path planning" },
    ],
    dependencies: [
      { source: "battery", target: "power-distribution" },
      { source: "power-distribution", target: "motor-controller" },
      { source: "power-distribution", target: "lidar" },
      { source: "power-distribution", target: "imu" },
      { source: "motor-controller", target: "motor-fl" },
      { source: "motor-controller", target: "motor-fr" },
      { source: "motor-controller", target: "motor-rl" },
      { source: "motor-controller", target: "motor-rr" },
      { source: "motor-fl", target: "drivetrain" },
      { source: "motor-fr", target: "drivetrain" },
      { source: "motor-rl", target: "drivetrain" },
      { source: "motor-rr", target: "drivetrain" },
      { source: "drivetrain", target: "navigation" },
      { source: "imu", target: "navigation" },
      { source: "lidar", target: "navigation" },
      { source: "battery", target: "test-power-load" },
      { source: "power-distribution", target: "test-power-load" },
      { source: "motor-fl", target: "test-motor-torque" },
      { source: "motor-fr", target: "test-motor-torque" },
      { source: "motor-rl", target: "test-motor-torque" },
      { source: "motor-rr", target: "test-motor-torque" },
      { source: "drivetrain", target: "test-drivetrain-calibration" },
      { source: "imu", target: "test-imu-calibration" },
      { source: "navigation", target: "test-navigation" },
      { source: "lidar", target: "test-lidar-range" },
    ],
    tests: [
      test("test-power-load", "Power Load Test", "Full-load rail stability", 20, ["battery", "power-distribution"]),
      test("test-motor-torque", "Motor Torque Test", "Stall torque per motor", 30, ["battery", "power-distribution", "motor-controller", "motor-fl", "motor-fr", "motor-rl", "motor-rr"]),
      test("test-drivetrain-calibration", "Drivetrain Calibration", "Straight-line and turn calibration", 45, ["battery", "power-distribution", "motor-controller", "motor-fl", "motor-fr", "motor-rl", "motor-rr", "drivetrain"]),
      test("test-imu-calibration", "IMU Calibration", "Bias and alignment calibration", 15, ["battery", "power-distribution", "imu"]),
      test("test-lidar-range", "LiDAR Range Test", "Range accuracy at 1m/5m/10m", 15, ["battery", "power-distribution", "lidar"]),
      test("test-navigation", "Autonomous Navigation", "Waypoint course run", 60, ["battery", "power-distribution", "motor-controller", "motor-fl", "motor-fr", "motor-rl", "motor-rr", "drivetrain", "imu", "lidar", "navigation"]),
    ],
    testRuns: [],
    commits: [],
  };
}

function test(id: string, name: string, description: string, durationMinutes: number, upstream: string[]) {
  return {
    id,
    name,
    description,
    status: "valid" as const,
    durationMinutes,
    verifiedVersions: Object.fromEntries(upstream.map((c) => [c, 1])),
  };
}
