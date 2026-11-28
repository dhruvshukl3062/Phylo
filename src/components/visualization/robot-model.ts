import type { Component } from "../../types";

// Match the demo IDs first, then common robot seed IDs and component names.
const regions = {
  "motor-fl": ["front-left-motor", "motor-front-left", "front-left-drive-motor", "fl-motor"],
  "motor-fr": ["front-right-motor", "motor-front-right", "front-right-drive-motor", "fr-motor"],
  "motor-rl": ["rear-left-motor", "back-left-motor", "motor-rear-left", "rear-left-drive-motor", "rl-motor"],
  "motor-rr": ["rear-right-motor", "back-right-motor", "motor-rear-right", "rear-right-drive-motor", "rr-motor"],
  drivetrain: ["drive-train", "drive-subsystem", "drivetrain-subsystem", "subsystem-drivetrain"],
  battery: ["main-battery", "battery-pack", "battery-main", "power-battery"],
  "drive-controller": ["motor-controller", "motor-controllers", "drive-motor-controller", "controller", "drive-esc"],
  imu: ["imu-sensor", "inertial-sensor", "gyro", "gyroscope", "navigation-sensor"],
  arm: ["robotic-arm", "manipulator", "arm-assembly", "arm-subsystem", "robot-arm"],
  "power-distribution": ["power-system", "power-subsystem", "electrical-subsystem", "electrical", "power-distribution-subsystem"],
} satisfies Record<string, string[]>;

export type RobotRegionId = keyof typeof regions;

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function matchRobotRegions(components: Component[]): Map<RobotRegionId, Component> {
  const slots = Object.keys(regions) as RobotRegionId[];
  const matches = new Map<RobotRegionId, Component>();
  const usedIds = new Set<string>();

  function match(slot: RobotRegionId, component?: Component) {
    if (component) {
      matches.set(slot, component);
      usedIds.add(component.id);
    }
  }

  for (const slot of slots) match(slot, components.find(({ id }) => id === slot));

  for (const field of ["id", "name"] as const) {
    for (const slot of slots) {
      if (matches.has(slot)) continue;
      const aliases = new Set([slot, ...regions[slot]].map(normalize));
      match(slot, components.find((part) => !usedIds.has(part.id) && aliases.has(normalize(part[field]))));
    }
  }

  return matches;
}
