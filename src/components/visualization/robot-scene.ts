import type { RobotRegionId } from "./robot-model";

type Point3 = readonly [number, number, number];
type Mesh = {
  id: string;
  part?: RobotRegionId;
  center: Point3;
  size: Point3;
  color: string;
  shape?: "cylinder-x" | "cylinder-y";
};
export type Orbit = { yaw: number; pitch: number };
export const initialOrbit: Orbit = { yaw: -0.72, pitch: 0.85 };

const meshes: Mesh[] = [
  { id: "deck", part: "chassis", center: [0, 0.5, 0], size: [5, 0.4, 6.6], color: "#597593" },
  { id: "front-bumper", part: "chassis", center: [0, 0.61, 3.3], size: [5.35, 0.45, 0.46], color: "#587394" },
  { id: "rear-bumper", part: "chassis", center: [0, 0.61, -3.3], size: [5.35, 0.45, 0.46], color: "#587394" },
  { id: "left-rail", part: "drivetrain", center: [-2.17, 0.94, 0], size: [0.34, 0.33, 5.7], color: "#6a85a7" },
  { id: "right-rail", part: "drivetrain", center: [2.17, 0.94, 0], size: [0.34, 0.33, 5.7], color: "#6a85a7" },
  { id: "front-axle", part: "drivetrain", center: [0, 0.66, 2.24], size: [5.4, 0.19, 0.22], color: "#7590ad" },
  { id: "rear-axle", part: "drivetrain", center: [0, 0.66, -2.25], size: [5.4, 0.19, 0.22], color: "#7590ad" },
  { id: "left-motor", part: "front-left-motor", center: [-1.79, 1.08, 2.23], size: [1.06, 0.7, 0.7], shape: "cylinder-x", color: "#7394b6" },
  { id: "right-motor", part: "front-right-motor", center: [1.79, 1.08, 2.23], size: [1.06, 0.7, 0.7], shape: "cylinder-x", color: "#7394b6" },
  { id: "encoder", part: "wheel-encoder", center: [-2.25, 1.17, -2.28], size: [0.46, 0.53, 0.53], shape: "cylinder-x", color: "#739994" },
  { id: "battery", part: "battery", center: [0, 1.13, -0.63], size: [1.65, 0.84, 2.03], color: "#667f9e" },
  { id: "strap-front", part: "battery", center: [0, 1.57, -0.02], size: [1.7, 0.11, 0.2], color: "#93a4ba" },
  { id: "strap-rear", part: "battery", center: [0, 1.57, -1.21], size: [1.7, 0.11, 0.2], color: "#93a4ba" },
  { id: "motor-controller", part: "motor-controller", center: [-0.2, 0.96, -2.38], size: [1.65, 0.48, 0.8], color: "#586f96" },
  { id: "power-bus", part: "power-distribution", center: [1.17, 0.96, -0.68], size: [0.56, 0.5, 1.67], color: "#7a7c9f" },
  { id: "imu", part: "imu", center: [1.09, 0.95, 1.07], size: [0.55, 0.47, 0.62], color: "#749a9e" },
  { id: "lidar", part: "lidar", center: [0.95, 1.23, 2.94], size: [0.84, 0.88, 0.84], shape: "cylinder-y", color: "#92aebc" },
  { id: "camera", part: "camera", center: [1.69, 1.17, 1.31], size: [0.62, 0.6, 0.46], color: "#819cac" },
  { id: "arm-base", part: "robotic-arm", center: [-0.27, 1.01, 0.99], size: [0.97, 0.59, 0.97], shape: "cylinder-y", color: "#7e93b0" },
  { id: "arm-pivot", part: "robotic-arm", center: [-0.27, 1.74, 0.99], size: [0.43, 1.22, 0.46], color: "#7e93b0" },
  { id: "arm-reach", part: "robotic-arm", center: [-0.27, 2.25, 1.94], size: [0.42, 0.37, 2.25], color: "#91a8c7" },
  { id: "jaw-left", part: "gripper", center: [-0.62, 2.19, 3.24], size: [0.17, 0.25, 0.77], color: "#a0aabe" },
  { id: "jaw-right", part: "gripper", center: [0.08, 2.19, 3.24], size: [0.17, 0.25, 0.77], color: "#a0aabe" },
  { id: "jaw-pivot", part: "gripper", center: [-0.27, 2.2, 2.86], size: [0.83, 0.28, 0.35], color: "#a0aabe" },
  { id: "arm-controller", part: "arm-controller", center: [-1.43, 0.95, 0.24], size: [0.72, 0.48, 0.96], color: "#777eaa" },
  { id: "safety-controller", part: "safety-controller", center: [1.42, 1.11, -2.19], size: [0.88, 0.79, 0.7], color: "#987d92" },
];

for (const x of [-2.92, 2.92]) {
  for (const z of [-2.25, 2.24]) {
    meshes.push(
      { id: `tire:${x}:${z}`, center: [x, 0.62, z], size: [0.61, 1.35, 1.35], shape: "cylinder-x", color: "#3c4b60" },
      { id: `hub:${x}:${z}`, center: [x * 1.11, 0.62, z], size: [0.17, 0.75, 0.75], shape: "cylinder-x", color: "#677f9b" },
    );
  }
}

export const MESH_COMPONENT_IDS = new Set(meshes.flatMap(({ part }) => part ? [part] : []));

function box(size: Point3) {
  const [x, y, z] = size.map((dimension) => dimension / 2);
  const vertices: Point3[] = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]];
  return { vertices, faces };
}

function cylinder(size: Point3, axis: "x" | "y") {
  const steps = 12;
  const ring = Array.from({ length: steps }, (_, i) => i);
  const [a, b, c] = axis === "x" ? size : [size[1], size[2], size[0]];
  const vertices: Point3[] = [-0.5, 0.5].flatMap((sign) => ring.map((i) => {
    const angle = 2 * Math.PI * i / steps;
    const u = a * sign;
    const v = b * Math.cos(angle) / 2;
    const w = c * Math.sin(angle) / 2;
    return axis === "x" ? [u, v, w] as const : [w, u, v] as const;
  }));
  const sides = ring.map((i) => {
    const next = (i + 1) % steps;
    return [i, next, next + steps, i + steps];
  });
  return { vertices, faces: [...sides, [...ring].reverse(), ring.map((i) => i + steps)] };
}

const scene = meshes.map((mesh) => {
  const { faces, vertices } = mesh.shape ? cylinder(mesh.size, mesh.shape === "cylinder-x" ? "x" : "y") : box(mesh.size);
  return {
    ...mesh, faces, vertices: vertices.map(([x, y, z]) => (
      [x + mesh.center[0], y + mesh.center[1], z + mesh.center[2]] as const
    )),
  };
});

export function projection(orbit: Orbit, scale = 1) {
  const cy = Math.cos(orbit.yaw);
  const sy = Math.sin(orbit.yaw);
  const cp = Math.cos(orbit.pitch);
  const sp = Math.sin(orbit.pitch);
  return ([x, y, z]: Point3) => {
    const side = cy * x - sy * z;
    const horizontalDepth = sy * x + cy * z;
    const viewY = cp * y - sp * horizontalDepth;
    const depth = sp * y + cp * horizontalDepth;
    const unit = 33 * scale * 18 / (18 - depth);
    return { x: 210 + side * unit, y: 176 - viewY * unit, depth };
  };
}

export function projectRobot(orbit: Orbit, scale = 1) {
  const project = projection(orbit, scale);
  return scene.flatMap(({ id, part, color, faces, vertices }) => {
    const points = vertices.map(project);
    return faces.flatMap((face, index) => {
      const polygon = face.map((i) => points[i]);
      const signedArea = polygon.reduce((area, point, i) => {
        const next = polygon[(i + 1) % polygon.length];
        return area + point.x * next.y - point.y * next.x;
      }, 0);
      if (signedArea >= 0) return [];
      const [a, b, c] = face.map((i) => vertices[i]);
      const u = b.map((value, i) => value - a[i]);
      const v = c.map((value, i) => value - a[i]);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const brightness = (normal[0] * -.35 + normal[1] * .82 + normal[2] * .45) / Math.hypot(...normal);
      return [{
        id: `${id}:${index}`, part, color,
        // Paint the broad mounting surface below the equipment attached to it.
        layer: id === "deck" ? 0 : 1,
        shade: Math.round(24 - brightness * 20),
        depth: polygon.reduce((sum, point) => sum + point.depth, 0) / polygon.length,
        points: polygon.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
      }];
    });
  }).sort((a, b) => a.layer - b.layer || a.depth - b.depth);
}

export const NAVIGATION_ANCHORS: Point3[] = [[1.09, 1.22, 1.07], [0.95, 1.7, 2.94], [1.69, 1.46, 1.31]];
