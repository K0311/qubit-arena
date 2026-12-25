import {
  boardPoint,
  END_ZONE,
  mulberry32,
  POSITIONS,
  type BallPosition,
  type Position,
  type Side,
} from '@qa/engine';
import { stateColors } from '../../theme/state-colors';

/** Blender prototype sizes (visual-design §2): path radius 4.6, dome radius 0.72. */
export const BOARD_RADIUS = 4.6;
export const DOME_RADIUS = 0.72;

export type Vec3 = [number, number, number];

/**
 * Board position in three.js space (y up). boardPoint() has |+⟩ at +y; on the table that is
 * the far side (−z), so the default camera at +z sees |+⟩ at the top, as in the 2D board.
 */
export function point3(p: Position): Vec3 {
  const b = boardPoint(p);
  return [b.x * BOARD_RADIUS, 0, -b.y * BOARD_RADIUS];
}

/** An edge from rim to rim, so lines and arrowheads do not run into the domes. */
export function edgeSegment(a: Position, b: Position): { from: Vec3; to: Vec3 } {
  const pa = point3(a);
  const pb = point3(b);
  const d = pb.map((v, i) => v - pa[i]!) as Vec3;
  const len = Math.hypot(...d);
  const gap = DOME_RADIUS + 0.22;
  const u = d.map((v) => v / len) as Vec3;
  return {
    from: pa.map((v, i) => v + u[i]! * gap) as Vec3,
    to: pb.map((v, i) => v - u[i]! * gap) as Vec3,
  };
}

export type SwirlLayer = { positions: Float32Array; colors: Float32Array; loops: number };

const SWIRL_PALETTE = [
  ...POSITIONS.map((p) => stateColors[p]),
  '#FFFFFF',
  '#FFD166', // gold
  '#598CFF', // rim blue
];

const hexToRgb = (hex: string): Vec3 => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * The orbit swirl from the Blender prototype (create_board_orbit): closed loops around the
 * ring radius that wobble in and out and up and down, spread over 3 layers that rotate at
 * different speeds. Seeded, so the board looks the same for everyone. Each layer is one
 * line-segment buffer, so the whole swirl is 3 draw calls however many loops it has.
 */
export function swirlLayers(loops = 57, points = 160, seed = 11): SwirlLayer[] {
  const rng = mulberry32(seed);
  const uni = (a: number, b: number) => a + (b - a) * rng.next();
  const gauss = () => {
    const u = Math.max(rng.next(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
  };
  const buffers: { pos: number[]; col: number[]; loops: number }[] = [0, 1, 2].map(() => ({
    pos: [],
    col: [],
    loops: 0,
  }));
  for (let k = 0; k < loops; k++) {
    const layer = buffers[k % 3]!;
    layer.loops++;
    const r0 = BOARD_RADIUS + gauss() * 0.5;
    const [a1, a2, a3] = [uni(0.1, 0.5), uni(0.05, 0.25), uni(0, 0.15)];
    const [p1, p2, p3, p4] = [0, 0, 0, 0].map(() => uni(0, 2 * Math.PI)) as Vec3 & number[];
    const zamp = uni(0.1, 0.7);
    const zf = 1 + Math.floor(rng.next() * 3);
    // The hex numbers are amounts of light, as for the domes (light.ts).
    const color = hexToRgb(SWIRL_PALETTE[Math.floor(rng.next() * SWIRL_PALETTE.length)]!).map(
      (c) => c * 1.1,
    );
    const at = (i: number): Vec3 => {
      const t = (2 * Math.PI * i) / points;
      const r =
        r0 + a1 * Math.sin(2 * t + p1) + a2 * Math.sin(5 * t + p2) + a3 * Math.sin(9 * t + p3!);
      return [r * Math.cos(t), zamp * Math.sin(zf * t + p4!), r * Math.sin(t)];
    };
    for (let i = 0; i < points; i++) {
      layer.pos.push(...at(i), ...at(i + 1));
      layer.col.push(...color, ...color);
    }
  }
  return buffers.map((b) => ({
    positions: new Float32Array(b.pos),
    colors: new Float32Array(b.col),
    loops: b.loops,
  }));
}

export const CAMERA_VIEWS = ['GOAL', 'OVERVIEW', 'TOP', 'BALL', 'LOW'] as const;
export type CameraView = (typeof CAMERA_VIEWS)[number];

/** The pad under the ball's sphere: the domes float this far above it. */
export const FLOOR_Y = -0.95;

/** The ball's Bloch sphere: glass, and high enough that the far end zone keeps its face clear. */
export const MAIN_SPHERE = { position: [0, 3.3, 0] as Vec3, radius: 1.3 };

/**
 * Solo: the partner's sphere while it is linked with the ball, above the ring so it hides no dome.
 * This is Blue's view; Red's is turned 180°.
 */
export const PARTNER_SPHERE: Vec3 = [3.6, 4.7, 0];

/**
 * Team: each partner floats beside its own side's end zone (rules.md §4.2), across from the end
 * zone's label and outside the ring, so it covers neither a dome nor a line.
 */
export function teamPartnerSpot(side: Side, viewer: Side): Vec3 {
  const [, , z] = point3(END_ZONE[side]);
  // The near one looks bigger, so it needs more room below the domes; the far one goes above them.
  return side === viewer ? [-3.3, 0.95, z * 1.2] : [-3.2, 0.3, z * 1.25];
}

export const PARTNER_RADIUS = 0.5;

/** Vertical field of view of the board camera, in degrees. */
export const CAMERA_FOV = 36;

/** Blender (x, y, z) with z up → three.js (x, y, z) with y up. */
const fromBlender = (x: number, y: number, z: number): Vec3 => [x, z, -y];

/** Everything the camera must keep in view: the domes with room for a ball, and the sphere. */
const FIT_POINTS: readonly Vec3[] = [
  ...POSITIONS.flatMap((p) => {
    const [x, , z] = point3(p);
    return [-1.2, 1.2].flatMap((d): Vec3[] => [
      [x + d, 0, z],
      [x + d, 1.8, z],
      [x, 0, z + d],
    ]);
  }),
  [0, MAIN_SPHERE.position[1] + MAIN_SPHERE.radius + 0.3, 0],
];
/** Empty margin at the sides and at the top and bottom, as a share of the canvas. */
const MARGIN = { x: 0.09, y: 0.07 };

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};

/**
 * The closest a camera looking at `target` from direction `dir` can stand with the whole board
 * in the frame. For each point that is where it touches the margin, so no search is needed.
 */
function fitDistance(dir: Vec3, target: Vec3, aspect: number): number {
  const tanY = Math.tan((CAMERA_FOV * Math.PI) / 360) * (1 - 2 * MARGIN.y);
  const tanX = Math.tan((CAMERA_FOV * Math.PI) / 360) * aspect * (1 - 2 * MARGIN.x);
  const right = unit(cross([0, 1, 0], dir));
  const up = cross(dir, right);
  return Math.max(
    ...FIT_POINTS.map((p) => {
      const r = minus(p, target);
      return dot(r, dir) + Math.max(Math.abs(dot(r, right)) / tanX, Math.abs(dot(r, up)) / tanY);
    }),
  );
}

/** Where each fixed view stands for Blue (design handoff §7); Red's is turned 180°. */
const VIEW_FROM: Record<Exclude<CameraView, 'BALL'>, Vec3> = {
  GOAL: [0, -17.2, 8.4],
  OVERVIEW: [0, -12, 13],
  TOP: [0, -0.6, 19],
  LOW: [0, -18, 3.2],
};

/**
 * Camera poses (visual-design §5). Every fixed view looks toward the viewer's own end zone, from
 * behind the opponent's, at the distance that fits the board into a canvas of this aspect.
 */
export function cameraPose(
  view: CameraView,
  side: Side,
  ctx: { ball?: BallPosition; active?: Side; aspect?: number } = {},
): { position: Vec3; target: Vec3 } {
  if (view === 'BALL') {
    const goal = point3(END_ZONE[ctx.active ?? side]);
    const ball = ctx.ball && ctx.ball !== 'FOG' ? point3(ctx.ball) : ([0, 0, 0] as Vec3);
    let dx = goal[0] - ball[0];
    let dz = goal[2] - ball[2];
    let len = Math.hypot(dx, dz);
    if (len < 0.5) {
      // Ball already on the goal: look across the board toward it.
      dx = goal[0];
      dz = goal[2];
      len = Math.hypot(dx, dz);
    }
    dx /= len;
    dz /= len;
    return {
      position: [ball[0] - dx * 11, 13, ball[2] - dz * 11],
      target: [ball[0] + dx * 2.5, 0.8, ball[2] + dz * 2.5],
    };
  }
  const s = side === 'BLUE' ? 1 : -1;
  const [x, y, z] = VIEW_FROM[view];
  const dir = unit(minus(fromBlender(x * s, y * s, z), fromBlender(0, 0, 1.25)));
  // Aim at the height that lets the camera come closest: the board then sits in the middle.
  let d = Infinity;
  let target: Vec3 = [0, 0, 0];
  for (let h = -1; h <= 2; h += 0.1) {
    const near = fitDistance(dir, [0, h, 0], ctx.aspect ?? 16 / 9);
    if (near < d) {
      d = near;
      target = [0, h, 0];
    }
  }
  return {
    position: [target[0] + dir[0] * d, target[1] + dir[1] * d, target[2] + dir[2] * d],
    target,
  };
}

/** True when the browser can draw the 3D board; otherwise the 2D board is used (ui-spec §12). */
export function hasWebGL(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
