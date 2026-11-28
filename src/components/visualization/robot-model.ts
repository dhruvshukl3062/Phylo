import type { Component } from "../../types";

export const ROBOT_REGION_IDS = [
  "front-left-motor", "front-right-motor", "motor-controller", "drivetrain",
  "wheel-encoder", "battery", "power-distribution", "imu", "lidar", "camera",
  "navigation", "robotic-arm", "arm-controller", "gripper", "chassis", "safety-controller",
] as const;

export type RobotRegionId = typeof ROBOT_REGION_IDS[number];

export const NAVIGATION_HARDWARE: readonly RobotRegionId[] = ["imu", "lidar", "camera"];

export function matchRobotRegions(components: Component[]): Map<RobotRegionId, Component> {
  const byId = new Map(components.map((part) => [part.id, part]));
  const matches = new Map<RobotRegionId, Component>();
  for (const id of ROBOT_REGION_IDS) {
    const part = byId.get(id);
    if (part) matches.set(id, part);
  }
  return matches;
}
