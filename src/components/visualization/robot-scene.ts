import {
  Box3, BoxGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry,
  Path, Quaternion, Shape, TorusGeometry, TubeGeometry, Vector2, Vector3,
  type BufferGeometry, type MeshStandardMaterialParameters,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { RobotRegionId } from "./robot-model";

export type Vec3 = [number, number, number];
type Axis = "x" | "y" | "z";

export const finishes = {
  aluminum: { color: "#a6b8c6", metalness: .83, roughness: .28 },
  machined: { color: "#d7e1e7", metalness: .76, roughness: .21 },
  steel: { color: "#567080", metalness: .77, roughness: .32 },
  charcoal: { color: "#243541", metalness: .34, roughness: .38 },
  carbon: { color: "#192329", metalness: .12, roughness: .64 },
  rubber: { color: "#191d22", metalness: 0, roughness: .88 },
  tread: { color: "#262b30", metalness: 0, roughness: .79 },
  anodized: { color: "#31648d", metalness: .76, roughness: .26 },
  label: { color: "#e0e4dc", metalness: .14, roughness: .53 },
  pcb: { color: "#21605a", metalness: .12, roughness: .49 },
  trace: { color: "#4da38f", metalness: .37, roughness: .48 },
  gold: { color: "#c7a057", metalness: .78, roughness: .28 },
  plastic: { color: "#263443", metalness: .05, roughness: .55 },
  cream: { color: "#d6d6be", metalness: .06, roughness: .49 },
  battery: { color: "#334256", metalness: .08, roughness: .45 },
  red: { color: "#cb3f42", metalness: .09, roughness: .34 },
  amber: { color: "#d19a45", metalness: .24, roughness: .42 },
  glass: { color: "#143147", metalness: .33, roughness: .11 },
  lens: { color: "#3f86a0", metalness: .44, roughness: .13 },
} satisfies Record<string, MeshStandardMaterialParameters>;
type Finish = keyof typeof finishes;

interface Batch {
  finish: Finish;
  geometry: BufferGeometry;
}

export interface AssemblyPart {
  key: string;
  id?: RobotRegionId;
  origin: Vec3;
  offset: Vec3;
  batches: Batch[];
  box: Box3;
  outline: Finish;
}

class GeometryBuilder {
  private surfaces = new Map<Finish, BufferGeometry[]>();

  add(finish: Finish, geometry: BufferGeometry, [x, y, z]: Vec3, rotation?: Vec3) {
    // Use a single vertex format for both primitive and extruded geometry.
    const surface = geometry.index ? geometry.toNonIndexed() : geometry;
    if (surface !== geometry) geometry.dispose();
    if (rotation) surface.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]);
    surface.translate(x, y, z);
    surface.deleteAttribute("uv");
    const pieces = this.surfaces.get(finish) ?? [];
    pieces.push(surface);
    this.surfaces.set(finish, pieces);
  }

  box(finish: Finish, at: Vec3, size: Vec3, radius = 0, rotation?: Vec3) {
    const geometry = radius ? new RoundedBoxGeometry(...size, radius < .028 ? 1 : 2, radius) : new BoxGeometry(...size);
    this.add(finish, geometry, at, rotation);
  }

  cylinder(finish: Finish, at: Vec3, radius: number, length: number, axis: Axis = "y", segments = 32, taper = radius) {
    const rotation: Vec3 = axis === "x" ? [0, 0, Math.PI / 2] : axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    this.add(finish, new CylinderGeometry(radius, taper, length, segments), at, rotation);
  }

  ring(finish: Finish, at: Vec3, radius: number, tube: number, axis: Axis = "y") {
    const rotation: Vec3 = axis === "x" ? [0, Math.PI / 2, 0] : axis === "y" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    this.add(finish, new TorusGeometry(radius, tube, 8, 40), at, rotation);
  }

  cable(finish: Finish, route: Vec3[], radius = .026) {
    const curve = new CatmullRomCurve3(route.map((point) => new Vector3(...point)));
    this.add(finish, new TubeGeometry(curve, 22, radius, 7, false), [0, 0, 0]);
  }

  rod(finish: Finish, from: Vec3, to: Vec3, radius: number, segments = 22) {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const direction = b.clone().sub(a);
    const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
    const geometry = new CylinderGeometry(radius, radius, direction.length(), segments).applyQuaternion(rotation);
    this.add(finish, geometry, a.lerp(b, .5).toArray());
  }

  bolt([x, y, z]: Vec3, axis: Axis = "y", radius = .042) {
    this.cylinder("steel", [x, y, z], radius * 1.15, .025, axis, 12);
    const lift: Vec3 = axis === "x" ? [.018, 0, 0] : axis === "z" ? [0, 0, .018] : [0, .018, 0];
    this.cylinder("machined", [x + lift[0], y + lift[1], z + lift[2]], radius * .83, .026, axis, 6);
  }

  plate(finish: Finish, at: Vec3, contour: [number, number][], holes: [number, number][], depth: number, holeRadius = .048) {
    const shape = new Shape(contour.map(([x, z]) => new Vector2(x, -z)));
    shape.closePath();
    for (const [x, z] of holes) {
      const hole = new Path();
      hole.absarc(x, -z, holeRadius, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    this.add(finish, new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }), at, [-Math.PI / 2, 0, 0]);
  }

  finish(): Batch[] {
    return Array.from(this.surfaces, ([finish, pieces]) => {
      const geometry = mergeGeometries(pieces);
      pieces.forEach((piece) => piece.dispose());
      if (!geometry) throw new Error("Could not combine robot geometry");
      geometry.computeBoundingBox();
      return { finish, geometry };
    });
  }
}

type Build = (builder: GeometryBuilder) => void;

function part(key: string, id: RobotRegionId | undefined, origin: Vec3, offset: Vec3, outline: Finish, build: Build): AssemblyPart {
  const builder = new GeometryBuilder();
  build(builder);
  const batches = builder.finish();
  const box = new Box3();
  for (const { geometry } of batches) if (geometry.boundingBox) box.union(geometry.boundingBox);
  return { key, id, origin, offset, outline, batches, box };
}

const outline: [number, number][] = [[-1.6,-2.48],[1.6,-2.48],[1.91,-2.17],[1.91,2.17],[1.6,2.48],[-1.6,2.48],[-1.91,2.17],[-1.91,-2.17]];

function chassis(b: GeometryBuilder) {
  const holes: [number, number][] = [];
  for (const x of [-1.65, 1.65]) for (const z of [-1.93,-1.55,-1.17,-.79,-.41,.41,.79,1.17,1.55,1.93]) holes.push([x,z]);
  for (const z of [-2.24,2.24]) for (const x of [-1.32,-.88,-.44,0,.44,.88,1.32]) holes.push([x,z]);
  b.plate("aluminum", [0,.01,0], outline, holes, .105, .065);
  b.plate("carbon", [0,-.105,0], outline.map(([x,z]) => [x*.98,z*.98]), holes, .064, .074);
  for (const side of [-1, 1]) {
    b.box("aluminum", [side*1.91,.06,0], [.22,.22,4.18], .035);
    b.box("steel", [side*1.91,.177,0], [.073,.015,3.91], .006);
    b.box("aluminum", [0,.045,side*2.52], [3.47,.24,.22], .045);
    b.box("charcoal", [0,.057,side*2.65], [3.16,.14,.065], .018);
    for (const x of [-1, 1]) {
      b.plate("machined", [x*1.55,.127,side*2.05],
        [[-.22,-.21],[.22,-.21],[.22,.21],[-.22,.21]], [[-.13,.12],[.13,-.12]], .034, .039);
      b.bolt([x*1.65,.16,side*2.18]);
      b.bolt([x*1.44,.16,side*1.92]);
    }
  }
}

function drivetrain(b: GeometryBuilder) {
  for (const z of [-1.88,1.88]) {
    b.cylinder("steel", [0,-.07,z], .074, 4.55, "x");
    for (const s of [-1,1]) {
      b.box("steel", [s*1.9,-.04,z], [.21,.32,.48], .038);
      b.cylinder("machined", [s*2.025,-.07,z], .158, .08, "x");
      b.ring("charcoal", [s*2.078,-.07,z], .113, .017, "x");
    }
  }
  for (const s of [-1,1]) {
    b.box("aluminum", [s*1.78,.205,0], [.16,.18,3.17], .022);
    b.box("charcoal", [s*1.78,.3,0], [.057,.013,3.0]);
    for (const z of [-1.4,-.73,0,.73,1.4]) b.bolt([s*1.78,.313,z],"y",.029);
  }
}

function tire(b: GeometryBuilder, side: number) {
  const profile = [[.24,-.245],[.42,-.245],[.49,-.22],[.527,-.154],[.545,-.09],[.548,.09],[.537,.154],[.5,.216],[.44,.245],[.24,.245],[.24,-.245]];
  b.add("rubber", new LatheGeometry(profile.map(([r,y]) => new Vector2(r,y)), 56), [0,0,0], [0,0,Math.PI/2]);
  for (let i = 0; i < 28; i++) {
    const theta = i * 2 * Math.PI / 28;
    for (const lane of [-1,1]) {
      const a = theta + lane*.053;
      b.box("tread", [lane*.12, .543*Math.cos(a), .543*Math.sin(a)], [.222,.035,.077], .015, [a,0,lane*.23]);
    }
  }
  b.ring("tread", [side*.224,0,0], .414, .015, "x");
  b.cylinder("charcoal", [side*.222,0,0], .287, .108, "x");
  b.ring("machined", [side*.294,0,0], .261, .033, "x");
  b.cylinder("steel", [side*.284,0,0], .235, .06, "x");
  for (let i=0;i<6;i++) {
    const a = i * Math.PI / 3;
    b.rod("aluminum", [side*.328, .08*Math.cos(a), .08*Math.sin(a)], [side*.321,.237*Math.cos(a),.237*Math.sin(a)], .029, 12);
    b.cylinder("machined", [side*.334,.133*Math.cos(a),.133*Math.sin(a)], .025, .026, "x", 6);
  }
  b.cylinder("machined", [side*.348,0,0], .093, .063, "x");
}

function motor(b: GeometryBuilder, side: number) {
  b.cylinder("anodized", [0,0,0], .246, .71, "x", 48);
  for (let i=0;i<10;i++) b.cylinder("aluminum", [-.27+i*.058,0,0], .268,.018,"x",40);
  b.cylinder("charcoal", [-side*.375,0,0], .234,.109,"x");
  b.ring("machined", [-side*.425,0,0], .195,.016,"x");
  b.box("steel", [side*.444,0,0], [.245,.475,.482], .053);
  b.cylinder("machined", [side*.58,0,0], .17,.078,"x");
  b.cylinder("steel", [side*.67,0,0], .072,.22,"x");
  for (const y of [-.153,.153]) for (const z of [-.153,.153])
    b.cylinder("machined", [side*.579,y,z], .033,.026,"x",6);
  b.box("plastic", [-side*.31,.225,-.061], [.16,.09,.22], .021);
  b.cable("red", [[-side*.33,.275,-.02],[-side*.44,.32,-.19],[-side*.49,.16,-.36]], .022);
  b.cable("charcoal", [[-side*.32,.275,-.105],[-side*.42,.26,-.235],[-side*.46,.09,-.39]], .022);
}

function battery(b: GeometryBuilder) {
  b.box("battery", [0,0,0], [1.4,.62,1.51],.11);
  b.box("charcoal", [0,.299,0], [1.37,.073,1.47],.037);
  for (const z of [-.47,.47]) {
    b.box("aluminum", [0,.345,z], [1.45,.052,.13],.016);
    for (const x of [-.69,.69]) b.box("steel", [x,.01,z], [.039,.66,.13],.018);
  }
  b.box("anodized", [0,.34,-.107], [.83,.018,.36],.023);
  for (let i=0;i<4;i++) b.box(i===3?"amber":"label",[-.28+i*.125,.353,-.106],[.087,.012,.105], .009);
  for (const x of [-.43,.43]) {
    const positive = x > 0;
    b.cylinder(positive?"red":"steel", [x,.36,.63], .115,.095);
    b.cylinder("gold", [x,.43,.63], .064,.058,"y",12);
    b.bolt([x,.455,.63]);
    b.cable(positive?"red":"charcoal", [[x,.43,.671],[x+.13,.5,.85],[x+.295,.29,1.0],[x+.31,.018,1.02]],.043);
  }
}

type BoardSize = [width: number, length: number];

function board(b: GeometryBuilder, [width, length]: BoardSize, finish: Finish = "pcb") {
  b.plate(finish, [0,0,0], [
    [-width/2,-length/2],[width/2,-length/2],[width/2,length/2],[-width/2,length/2],
  ], [-1,1].flatMap((x) => [-1,1].map((z): [number,number] => [x*(width/2-.08),z*(length/2-.08)])), .052, .029);
  for (const s of [-1,1]) {
    for (const t of [-1,1]) {
      const x = s*(width/2-.08);
      const z = t*(length/2-.08);
      b.ring("gold", [x,.055,z], .038,.009);
      b.cylinder("steel", [x,-.016,z],.041,.04,"y",12);
    }
  }
}

function chip(b: GeometryBuilder, x: number, z: number, width: number, length: number) {
  b.box("charcoal", [x,.095,z], [width,.083,length],.013);
  b.box("steel", [x,.14,z], [width*.72,.01,length*.65],.006);
  for (const s of [-1,1]) {
    for (let i=0;i<8;i++) {
      const pin = (i/7-.5)*length*.84;
      b.box("gold", [x+s*width*.55,.062,z+pin], [.073,.024,.019]);
    }
  }
  b.cylinder("label", [x-width*.27,.148,z-length*.27],.016,.011);
}

function header(b: GeometryBuilder, x: number, z: number, width: number, pale = false) {
  b.box(pale?"cream":"plastic",[x,.112,z],[width,.122,.16],.022);
  for (let i=0;i<5;i++) {
    const pinX=x+(i/4-.5)*width*.74;
    b.box("gold",[pinX,.175,z+.008],[.024,.029,.067],.004);
  }
}

function controller(b: GeometryBuilder, size: BoardSize, type: "motor" | "arm" | "safety") {
  const [w,l] = size;
  board(b,size,type === "safety" ? "carbon" : "pcb");
  chip(b, -.12*w, -.11*l, .31*w, .27*l);
  header(b, 0, .34*l, .73*w, true);
  header(b, 0,-.38*l, .62*w);
  for (let i=0;i<5;i++) {
    const z = (.17-i*.066)*l;
    b.box("trace",[w*.14,.055,z],[w*.44,.008,.01],.002);
    b.box("gold",[w*.376,.063,z],[.043,.015,.024]);
  }
  for (const z of [-.18,.14]) {
    b.cylinder("charcoal", [w*.27,.131,z],.065,.158,"y",18);
    b.cylinder("aluminum", [w*.27,.215,z],.061,.017,"y",18);
  }
  if (type === "motor") {
    b.box("steel", [-w*.24,.161,l*.14], [w*.3,.15,l*.37],.017);
    for (let i=0;i<6;i++) b.box("aluminum", [(-.37+i*.052)*w,.255,l*.14],[.035,.071,l*.36],.009);
  } else if (type === "safety") {
    b.cylinder("amber",[0,.182,.014],.224,.092,"y",36);
    b.cylinder("steel",[0,.252,.014],.098,.17,"y",32);
    b.cylinder("red",[0,.355,.014],.162,.112,"y",40,.136);
    b.ring("red",[0,.401,.014],.134,.035);
  }
  b.cylinder("lens", [-.37*w,.111,-.17*l],.035,.064);
}

function powerBus(b: GeometryBuilder) {
  board(b,[.48,1.24]);
  b.box("plastic",[0,.12,0],[.42,.152,1.09],.041);
  for (const x of [-.12,.12]) {
    for (const z of [-.41,-.25,-.08,.08,.25,.41]) {
      b.cylinder("steel",[x,.209,z],.055,.037,"y",16);
      b.cylinder("gold",[x,.234,z],.031,.033,"y",6);
      b.box(x>0?"red":"label",[x,.202,z+.059],[.072,.019,.023],.004);
    }
  }
}

function encoder(b: GeometryBuilder) {
  b.box("steel",[0,-.075,0],[.46,.149,.46],.039);
  b.cylinder("charcoal",[0,.045,0],.205,.154,"y",40);
  b.cylinder("anodized",[0,.136,0],.183,.052,"y",40);
  b.ring("machined",[0,.168,0],.129,.019);
  b.cylinder("steel",[0,.166,0],.064,.039,"y",22);
  for (const x of [-.155,.155]) b.bolt([x,.025,.166],"y",.028);
}

function imu(b: GeometryBuilder) {
  board(b,[.48,.52]);
  chip(b,-.02,-.04,.236,.203);
  header(b,0,.175,.254,true);
  for (const x of [-.138,-.04,.058,.155]) b.box("gold",[x,.062,-.164],[.042,.019,.045]);
}

function lidar(b: GeometryBuilder) {
  b.box("steel",[0,-.078,0],[.69,.15,.64],.057);
  b.cylinder("charcoal",[0,.036,0],.295,.123,"y",48);
  b.cylinder("glass",[0,.161,0],.274,.151,"y",56);
  b.ring("lens",[0,.179,0],.269,.018);
  b.cylinder("anodized",[0,.259,0],.279,.083,"y",48,.292);
  b.cylinder("steel",[0,.31,0],.209,.034,"y",48);
  b.ring("machined",[0,.328,0],.168,.013);
  for (const x of [-.242,.242]) b.bolt([x,.023,-.22],"y",.035);
}

function camera(b: GeometryBuilder) {
  b.box("steel",[0,-.06,-.009],[.58,.12,.44],.041);
  b.box("charcoal",[0,.12,0],[.53,.32,.348],.07);
  b.cylinder("machined",[0,.124,.185],.139,.051,"z",40);
  b.cylinder("plastic",[0,.124,.237],.109,.108,"z",40);
  b.ring("anodized",[0,.124,.292],.098,.022,"z");
  b.cylinder("lens",[0,.124,.298],.076,.018,"z",48);
  b.cylinder("glass",[0,.124,.31],.047,.014,"z",48);
  b.cylinder("lens",[-.134,.197,.181],.024,.013,"z",22);
}

function hinge(b: GeometryBuilder, [x,y,z]: Vec3, radius: number, width: number) {
  b.cylinder("steel",[x,y,z],radius,width,"x",40);
  for (const side of [-1,1]) {
    b.cylinder("machined",[x+side*width*.54,y,z],radius*.86,.067,"x",36);
    b.ring("anodized",[x+side*width*.64,y,z],radius*.61,.023,"x");
    b.cylinder("steel",[x+side*width*.67,y,z],radius*.3,.033,"x",20);
  }
}

function arm(b: GeometryBuilder) {
  b.box("steel",[0,.018,0],[.94,.144,.9],.08);
  for (const x of [-.34,.34]) for (const z of [-.325,.325]) b.bolt([x,.113,z]);
  b.cylinder("charcoal",[0,.138,0],.409,.142,"y",48);
  b.cylinder("machined",[0,.236,0],.357,.095,"y",48);
  b.ring("anodized",[0,.268,0],.328,.028);
  b.box("anodized",[0,.454,.025],[.45,.43,.46],.078);
  const shoulder: Vec3=[0,.63,.035];
  const elbow: Vec3=[0,1.38,.69];
  const wrist: Vec3=[0,1.23,1.56];
  hinge(b,shoulder,.226,.565);
  hinge(b,elbow,.177,.49);
  for (const x of [-.19,.19]) {
    const inline: Vec3=[x,shoulder[1],shoulder[2]];
    const up: Vec3=[x,elbow[1],elbow[2]];
    b.rod("aluminum",inline,up,.097);
    b.rod("anodized",up,[x*.77,wrist[1],wrist[2]],.086);
    b.rod("steel",[x*.72,.413,.26],[x*.72,.86,.649],.072);
    b.rod("machined",[x*.72,.79,.59],[x*.72,1.14,.825],.042);
    b.bolt([x,1.316,1.16],"y",.032);
  }
  b.rod("red",[-.26,.4,.07],[-.29,.76,.33],.035);
  b.cable("charcoal", [[-.27,.47,.02],[-.29,.83,.3],[-.255,1.48,.67],[-.19,1.49,1.04],[-.13,1.25,1.5]],.027);
  hinge(b,wrist,.131,.342);
  b.box("steel",[0,1.225,1.62],[.38,.187,.29],.049);
}

function gripper(b: GeometryBuilder) {
  b.box("steel",[0,0,0],[.48,.21,.3],.04);
  b.cylinder("anodized",[0,.016,.115],.123,.208,"z",32);
  b.cylinder("machined",[0,.015,.224],.086,.034,"z",30);
  b.rod("machined",[-.248,.012,.244],[.248,.012,.244],.037);
  for (const x of [-.232,.232]) {
    b.box("aluminum",[x,-.015,.28],[.115,.16,.25],.028);
    b.box("machined",[x,-.071,.46],[.095,.148,.319],.023);
    b.box("carbon",[x*.75,-.081,.51],[.036,.116,.213],.012);
    for (const z of [.454,.495,.54]) b.box("rubber",[x*.67,-.081,z],[.033,.104,.019],.008);
    b.bolt([x,.069,.298],"y",.026);
  }
}

export function buildRobotAssembly(): AssemblyPart[] {
  const hardware = [
    part("chassis","chassis",[0,.61,0],[0,0,0],"aluminum",chassis),
    part("drivetrain","drivetrain",[0,.62,0],[0,-.08,-.49],"aluminum",drivetrain),
    part("front-left-motor","front-left-motor",[-1.313,.986,1.83],[-.76,.58,.52],"aluminum",(b) => motor(b,-1)),
    part("front-right-motor","front-right-motor",[1.313,.986,1.83],[.76,.58,.52],"aluminum",(b) => motor(b,1)),
    part("wheel-encoder","wheel-encoder",[-1.57,.826,-1.89],[-.79,.46,-.55],"anodized",encoder),
    part("battery","battery",[0,1.015,-.609],[0,1.03,-.55],"battery",battery),
    part("motor-controller","motor-controller",[.047,.758,-1.84],[.06,.6,-1.16],"pcb",(b) => controller(b,[1.24,.65],"motor")),
    part("power-distribution","power-distribution",[1.113,.758,-.65],[.83,.53,-.24],"plastic",powerBus),
    part("imu","imu",[.689,.765,.459],[.19,.95,.09],"pcb",imu),
    part("lidar","lidar",[.692,.915,1.94],[.45,1.18,.72],"glass",lidar),
    part("camera","camera",[.933,.88,1.22],[1.04,1.01,.46],"charcoal",camera),
    part("robotic-arm","robotic-arm",[-.357,.821,.40],[-.38,1.02,.14],"aluminum",arm),
    part("gripper","gripper",[-.357,2.036,2.20],[-.29,1.02,.92],"machined",gripper),
    part("arm-controller","arm-controller",[-1.19,.756,.03],[-1.06,.72,-.13],"pcb",(b) => controller(b,[.69,.72],"arm")),
    part("safety-controller","safety-controller",[1.24,.754,-1.841],[.86,.65,-.72],"red",(b) => controller(b,[.63,.64],"safety")),
  ];
  for (const side of [-1,1]) {
    for (const z of [-1.88,1.88]) {
      hardware.push(part(`wheel-${side}-${z}`, undefined, [side*2.265,.556,z],
        [side*.84,0,Math.sign(z)*.34],"rubber",(b) => tire(b,side)));
    }
  }
  return hardware;
}

export function assemblyBounds(parts: AssemblyPart[], exploded: boolean): Box3 {
  const bounds = new Box3();
  for (const part of parts) {
    const origin = new Vector3(...part.origin);
    if (exploded) origin.add(new Vector3(...part.offset));
    bounds.union(part.box.clone().translate(origin));
  }
  return bounds;
}

// Fit every bound in perspective. Individual piece bounds leave less empty space
// than the corners of the assembly's overall bounding box.
export function frameAssembly(box: Box3, direction: Vector3, fov: number, aspect: number, fill = .83, pieces?: Box3[]) {
  const target = box.getCenter(new Vector3());
  const forward = direction.clone().normalize();
  const right = new Vector3(0,1,0).cross(forward).normalize();
  const up = forward.clone().cross(right);
  const slopeY = Math.tan(fov * Math.PI / 360) * fill;
  const slopeX = slopeY * aspect;
  const corners: Vector3[] = [];
  for (const bound of pieces ?? [box]) {
    for (const x of [bound.min.x,bound.max.x]) for (const y of [bound.min.y,bound.max.y]) for (const z of [bound.min.z,bound.max.z]) {
      corners.push(new Vector3(x,y,z));
    }
  }

  const relative = new Vector3();
  function distanceToFit() {
    let distance = 3.8;
    for (const corner of corners) {
      relative.copy(corner).sub(target);
      distance = Math.max(distance, relative.dot(forward) + Math.max(
        Math.abs(relative.dot(right))/slopeX, Math.abs(relative.dot(up))/slopeY,
      ));
    }
    return distance;
  }

  if (pieces) {
    // Center the projected silhouette as well as the world-space bounds.
    for (let pass=0;pass<2;pass++) {
      const distance = distanceToFit();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const corner of corners) {
        relative.copy(corner).sub(target);
        const depth = distance - relative.dot(forward);
        const x = relative.dot(right) / depth;
        const y = relative.dot(up) / depth;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      target.addScaledVector(right, (minX + maxX)*distance*.5).addScaledVector(up, (minY + maxY)*distance*.5);
    }
  }
  return { target, position: target.clone().addScaledVector(forward, distanceToFit()) };
}
