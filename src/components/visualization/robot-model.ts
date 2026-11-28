import type { Component } from "../../types";

export const ROBOT_REGION_IDS = [
  "front-left-motor", "front-right-motor", "motor-controller", "drivetrain",
  "wheel-encoder", "battery", "power-distribution", "imu", "lidar", "camera",
  "navigation", "robotic-arm", "arm-controller", "gripper", "chassis", "safety-controller",
] as const;

export type RobotRegionId = typeof ROBOT_REGION_IDS[number];

export type PartAppearance = {
  "data-modified": boolean;
  "data-affected": boolean;
  "data-hypothetical": boolean;
  "data-conflict": boolean;
  "data-related": boolean;
  "data-selected": boolean;
  "data-hovered": boolean;
};

export function partTone(part?: PartAppearance): string | undefined {
  if (part?.["data-conflict"]) return "#fb626e";
  if (part?.["data-hypothetical"]) return "#a688ff";
  if (part?.["data-modified"]) return "#4d9eff";
  if (part?.["data-affected"]) return "#f0ae53";
  if (part?.["data-related"]) return "#6dc5d7";
  return undefined;
}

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
