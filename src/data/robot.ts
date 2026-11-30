import type { Component, Dependency, Engineer, ProjectState, VerificationTest } from "../types";
import { getUpstreamComponentIds } from "../engine/graph";
import { captureComponentVersions } from "../engine/versioning";

export const demoEngineers: Engineer[] = [
  { id: "engineer-alex", name: "Alex Chen", role: "Mechanical engineer" },
  { id: "engineer-priya", name: "Priya Patel", role: "Controls engineer" },
  { id: "engineer-sam", name: "Sam Rivera", role: "Electrical engineer" },
  { id: "engineer-jordan", name: "Jordan Kim", role: "Autonomy engineer" },
];

const components: Component[] = [
  { id: "front-left-motor", name: "Front-left motor", category: "Actuation", version: 1,
    description: "24 V brushless drive motor with a 12:1 planetary gearbox.",
    aliases: ["FL motor", "left front motor", "left drive motor"] },
  { id: "front-right-motor", name: "Front-right motor", category: "Actuation", version: 1,
    description: "24 V brushless drive motor paired with the left drive assembly.",
    aliases: ["FR motor", "right front motor", "right drive motor"] },
  { id: "motor-controller", name: "Motor controller", category: "Electronics", version: 1, firmwareVersion: "1.2", serial: "MC-0417",
    description: "Dual-channel CAN drive controller with current limiting and velocity loops.",
    aliases: ["drive controller", "motor driver"] },
  { id: "drivetrain", name: "Drivetrain", category: "Subsystem", version: 1,
    description: "Differential drive assembly, gearing, traction wheels and odometry configuration." },
  { id: "wheel-encoder", name: "Wheel encoder", category: "Sensor", version: 1,
    description: "Quadrature wheel encoder used for velocity feedback and distance estimation.",
    aliases: ["encoder", "odometry encoder"] },
  { id: "battery", name: "Battery", category: "Power", version: 1,
    description: "24 V, 20 Ah competition battery pack with a main fuse.",
    aliases: ["battery pack"] },
  { id: "power-distribution", name: "Power distribution", category: "Power", version: 1,
    description: "Fused power board supplying drive, manipulator and emergency-stop circuits.",
    aliases: ["PDB", "power board", "power distribution board"] },
  { id: "imu", name: "IMU", category: "Sensor", version: 1,
    description: "Nine-axis inertial sensor providing yaw rate and chassis attitude.",
    aliases: ["gyro", "inertial sensor"] },
  { id: "lidar", name: "LiDAR", category: "Sensor", version: 1,
    description: "Planar laser scanner for obstacle detection and localization.",
    aliases: ["laser scanner"] },
  { id: "camera", name: "Camera", category: "Sensor", version: 1,
    description: "Global-shutter RGB camera for fiducial alignment and target detection." },
  { id: "navigation", name: "Navigation subsystem", category: "Subsystem", version: 1,
    description: "Fuses drivetrain odometry, IMU, LiDAR and camera measurements.",
    aliases: ["nav", "navigation"] },
  { id: "robotic-arm", name: "Robotic arm", category: "Subsystem", version: 1,
    description: "Three-axis manipulator for retrieving and placing competition game pieces.",
    aliases: ["arm", "manipulator"] },
  { id: "arm-controller", name: "Arm controller", category: "Electronics", version: 1,
    description: "Dedicated manipulator servo controller with joint homing and motion limits.",
    aliases: ["servo controller"] },
  { id: "gripper", name: "Gripper", category: "Actuation", version: 1,
    description: "Parallel-jaw end effector with compliant pads for game-piece retention.",
    aliases: ["end effector", "claw"] },
  { id: "chassis", name: "Chassis", category: "Structure", version: 1,
    description: "Aluminum competition frame locating the drive modules and sensor mounts.",
    aliases: ["frame"] },
  { id: "safety-controller", name: "Emergency-stop controller", category: "Electronics", version: 1,
    description: "Hardwired stop relay and enable circuit monitored during pit verification.",
    aliases: ["e-stop", "estop", "emergency stop", "stop relay"] },
];

const dependencies: Dependency[] = [
  { source: "battery", target: "power-distribution" },
  { source: "power-distribution", target: "motor-controller" },
  { source: "motor-controller", target: "front-left-motor" },
  { source: "motor-controller", target: "front-right-motor" },
  { source: "front-left-motor", target: "drivetrain" },
  { source: "front-right-motor", target: "drivetrain" },
  { source: "wheel-encoder", target: "drivetrain" },
  { source: "chassis", target: "drivetrain" },
  { source: "drivetrain", target: "navigation" },
  { source: "imu", target: "navigation" },
  { source: "lidar", target: "navigation" },
  { source: "camera", target: "navigation" },
  { source: "power-distribution", target: "arm-controller" },
  { source: "arm-controller", target: "robotic-arm" },
  { source: "chassis", target: "robotic-arm" },
  { source: "robotic-arm", target: "gripper" },
  { source: "power-distribution", target: "safety-controller" },
  { source: "motor-controller", target: "motor-controller-check" },
  { source: "drivetrain", target: "drivetrain-calibration" },
  { source: "wheel-encoder", target: "drivetrain-calibration" },
  { source: "power-distribution", target: "power-integrity" },
  { source: "imu", target: "imu-calibration" },
  { source: "lidar", target: "lidar-alignment" },
  { source: "camera", target: "camera-calibration" },
  { source: "navigation", target: "navigation-localization" },
  { source: "robotic-arm", target: "arm-repeatability" },
  { source: "arm-controller", target: "arm-repeatability" },
  { source: "gripper", target: "gripper-retention" },
  { source: "safety-controller", target: "emergency-stop-check" },
];

const tests: VerificationTest[] = [
  { id: "motor-controller-check", name: "Motor controller check", durationMinutes: 3,
    description: "Check CAN communication, current limits and both drive outputs.", status: "valid", verifiedVersions: {} },
  { id: "drivetrain-calibration", name: "Drivetrain calibration", durationMinutes: 12,
    description: "Measure wheel travel, straight-line tracking and turn response over a marked course.", status: "valid", verifiedVersions: {} },
  { id: "power-integrity", name: "Power integrity", durationMinutes: 4,
    description: "Check distribution voltage drop and fuse continuity under a representative load.", status: "valid", verifiedVersions: {} },
  { id: "imu-calibration", name: "IMU calibration", durationMinutes: 6,
    description: "Check stationary bias and heading repeatability after warm-up.", status: "valid", verifiedVersions: {} },
  { id: "lidar-alignment", name: "LiDAR alignment", durationMinutes: 8,
    description: "Check scanner extrinsics against surveyed targets and the chassis reference.", status: "valid", verifiedVersions: {} },
  { id: "camera-calibration", name: "Camera calibration", durationMinutes: 10,
    description: "Validate lens intrinsics and fiducial detection at competition working distances.", status: "valid", verifiedVersions: {} },
  { id: "navigation-localization", name: "Navigation localization", durationMinutes: 15,
    description: "Run a closed-loop route and compare fused pose against field reference markers.", status: "valid", verifiedVersions: {} },
  { id: "arm-repeatability", name: "Arm repeatability", durationMinutes: 9,
    description: "Cycle the manipulator through scoring poses and measure placement deviation.", status: "valid", verifiedVersions: {} },
  { id: "gripper-retention", name: "Gripper retention", durationMinutes: 4,
    description: "Check game-piece grip and release across representative arm motions.", status: "valid", verifiedVersions: {} },
  { id: "emergency-stop-check", name: "Emergency-stop check", durationMinutes: 3,
    description: "Record an engineer-performed check of the stop relay and enable circuit.", status: "valid", verifiedVersions: {} },
];

/** Every call returns independent seed data, ready for persistence as revision zero. */
export function createInitialProjectState(): ProjectState {
  const state: ProjectState = {
    revision: 0,
    stateVersion: 0,
    components: components.map((component) => ({ ...component, ...(component.aliases ? { aliases: [...component.aliases] } : {}) })),
    dependencies: dependencies.map((dependency) => ({ ...dependency })),
    tests: tests.map((test) => ({ ...test, verifiedVersions: {} })),
    testRuns: [],
    commits: [],
    engineers: demoEngineers.map((engineer) => ({ ...engineer })),
  };
  for (const test of state.tests) {
    test.verifiedVersions = captureComponentVersions(state, getUpstreamComponentIds(state, test.id));
  }
  return state;
}

export const initialProjectState: ProjectState = createInitialProjectState();
