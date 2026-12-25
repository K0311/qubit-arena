import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  BLOCH_VECTORS,
  boardEdges,
  END_ZONE,
  POSITIONS,
  type BallPosition,
  type BlochVector,
  type FogOwner,
  type Position,
  type Side,
  type TwoQubitState,
} from '@qa/engine';
import { en } from '../../i18n/en';
import { CARD_LABEL, KET } from '../../lib/format';
import { fogCloudPalette, fogLook } from '../../lib/fog-owner';
import { edgeLabelAt } from '../../lib/edge-label';
import type { MovePreview } from '../../lib/preview';
import { stateColors } from '../../theme/state-colors';
import { colors } from '../../theme/tokens';
import type { EdgeRef } from '../board/board-2d';
import {
  BOARD_RADIUS,
  CAMERA_FOV,
  cameraPose,
  DOME_RADIUS,
  edgeSegment,
  MAIN_SPHERE,
  PARTNER_SPHERE,
  point3,
  swirlLayers,
  teamPartnerSpot,
  type CameraView,
  type Vec3,
} from './layout';
import type { AnimationPlayer } from '../../lib/anim/player';
import { restFrame } from '../../lib/anim/player';
import type { Frame, Spot } from '../../lib/anim/timeline';
import { Loader } from '../ui/loader';
import './board-3d.css';

export type Board3DProps = {
  ball: BallPosition;
  orientation: Side;
  playable?: readonly EdgeRef[];
  preview?: MovePreview | null;
  showLabels?: boolean;
  ballShape?: 'football' | 'heart' | 'star';
  swirl?: number;
  qubits?: TwoQubitState;
  /** Team: whose partners share the fog (rules.md §4.4). */
  fogOwner?: FogOwner | null;
  camera?: CameraView;
  /** Side whose turn it is, for the ball cam. */
  active?: Side;
  reduceMotion?: boolean;
  /** Animation queue (visual-design §4); without it the board shows the server state. */
  player?: AnimationPlayer;
  /** CSS scale of the stage around the board, so a scaled-up canvas stays sharp. */
  scale?: number;
  /** Clicking the ball's Bloch sphere (opens the Quantum state window). */
  onSphereClick?: () => void;
};

const EDGES = boardEdges();
const TOKEN_Y = DOME_RADIUS + 0.32;
const GOLD = colors.accentGold;
/** Keep board labels under the game's own overlays (Challenge, Result, hover cards). */
const LABEL_Z: [number, number] = [9, 0];

const matches = (a: Position, b: Position, directed: boolean, m: EdgeRef) =>
  (a === m.from && b === m.to) || (!directed && a === m.to && b === m.from);

const zoneOf = (p: Position): Side | null =>
  END_ZONE.BLUE === p ? 'BLUE' : END_ZONE.RED === p ? 'RED' : null;

// ---- camera ---------------------------------------------------------------------------------

function CameraRig({
  view,
  side,
  ball,
  active,
  instant,
}: {
  view: CameraView;
  side: Side;
  ball: BallPosition;
  active: Side;
  instant: boolean;
}) {
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3());
  const first = useRef(true);
  const pose = cameraPose(view, side, { ball, active, aspect: size.width / size.height });
  useFrame((_, dt) => {
    const want = new THREE.Vector3(...pose.position);
    const look = new THREE.Vector3(...pose.target);
    // Smooth camera moves between views; jump on the first frame.
    const k = first.current || instant ? 1 : 1 - Math.exp(-dt * 3.5);
    first.current = false;
    camera.position.lerp(want, k);
    target.current.lerp(look, k);
    camera.lookAt(target.current);
  });
  return null;
}

// ---- swirl (the sky is space-background.tsx) --------------------------------------------------------------------------

/**
 * Swirl opacity at 100 % brightness. At 0.55 the 57 loops drowned the gate lines in the middle of
 * the ring; at 0.26 they read as a backdrop and the gate paths stay clear. Settings still scales it.
 */
const SWIRL_OPACITY = 0.26;

export function Swirl({ brightness, motion }: { brightness: number; motion: boolean }) {
  // Measure the frame rate once; a slow machine gets fewer loops (P-5.1 plan).
  const [loops, setLoops] = useState(57);
  const sample = useRef({ t: 0, frames: 0, done: false });
  const layers = useMemo(() => swirlLayers(loops), [loops]);
  const groups = useRef<(THREE.Group | null)[]>([]);
  // Radians a second; the middle layer turns the other way.
  const speeds = [0.05, -0.075, 0.1];
  useFrame((state, dt) => {
    const s = sample.current;
    if (!s.done) {
      s.t += dt;
      s.frames++;
      if (s.t > 3) {
        s.done = true;
        if (s.frames / s.t < 45 && loops > 24) setLoops(24);
      }
    }
    if (!motion) return;
    groups.current.forEach((g, i) => {
      if (g) g.rotation.y += dt * speeds[i]!;
    });
    const pulse = 0.85 + 0.15 * Math.sin(state.clock.elapsedTime * 0.6);
    groups.current.forEach((g) => {
      const m = (g?.children[0] as THREE.LineSegments | undefined)?.material as
        THREE.LineBasicMaterial | undefined;
      if (m) m.opacity = SWIRL_OPACITY * (brightness / 100) * pulse;
    });
  });
  if (brightness <= 0) return null;
  return (
    <>
      {layers.map((l, i) => (
        <group key={`${loops}-${i}`} ref={(g) => (groups.current[i] = g)}>
          <lineSegments>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[l.positions, 3]} />
              <bufferAttribute attach="attributes-color" args={[l.colors, 3]} />
            </bufferGeometry>
            <lineBasicMaterial
              vertexColors
              transparent
              opacity={SWIRL_OPACITY * (brightness / 100)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </lineSegments>
        </group>
      ))}
    </>
  );
}

// ---- domes ----------------------------------------------------------------------------------

const DOME_GEO = new THREE.SphereGeometry(DOME_RADIUS, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
const EYE_GEO = new THREE.SphereGeometry(0.1, 16, 12);

export function Dome({
  p,
  index,
  here,
  target,
  confused,
  motion,
  frames,
  ballPos,
  labels = true,
  flip = 1,
}: {
  p: Position;
  index: number;
  here: boolean;
  target: boolean;
  confused: boolean;
  motion: boolean;
  frames: Frames;
  ballPos: React.MutableRefObject<THREE.Vector3>;
  labels?: boolean;
  /** -1 when the camera looks from Red's side, where the board's right is the screen's left. */
  flip?: number;
}) {
  const body = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const blinkAt = useRef(2 + index * 0.7);
  const [x, , z] = point3(p);
  const zone = zoneOf(p);
  const color = stateColors[p];
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const f = frames();
    const b = body.current;
    if (b) {
      b.position.y = motion ? 0.08 * Math.sin(t * 1.4 + index * 1.1) : 0;
      // Bouncy squash when the ball lands on this head (visual-design §3).
      const sq =
        f.landing === p && motion ? Math.sin(f.squash * Math.PI) * Math.exp(-f.squash * 2) : 0;
      b.scale.set(1 + 0.18 * sq, 1 - 0.28 * sq, 1 + 0.18 * sq);
    }
    const e = eyes.current;
    if (!e) return;
    // Everyone watches the ball while it flies; otherwise the eyes face the camera, and in the
    // fog they look around, confused.
    const flying = f.lift > 0.05 && f.visible;
    const look = flying ? ballPos.current : state.camera.position;
    e.lookAt(look.x, e.getWorldPosition(new THREE.Vector3()).y, look.z);
    if (confused && motion) e.rotation.y += Math.sin(t * 2.5 + index) * 0.5;
    let sy = 1;
    if (motion && t > blinkAt.current) {
      const k = t - blinkAt.current;
      sy = k < 0.12 ? 0.1 : 1;
      if (k > 0.12) blinkAt.current = t + 2 + ((index * 1.7 + t) % 3);
    }
    e.scale.y += (sy - e.scale.y) * Math.min(1, dt * 30);
  });
  const team = zone === 'BLUE' ? colors.teamBlueSoft : colors.teamRedSoft;
  // Labels sit beside the dome, on the outside of the ring; the wide end zone labels also step
  // back from the lines that meet there.
  return (
    <group position={[x, 0, z]}>
      <group ref={body}>
        <mesh geometry={DOME_GEO}>
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={here || target ? 0.95 : 0.55}
            roughness={0.35}
            metalness={0.1}
          />
        </mesh>
        <group ref={eyes} position={[0, DOME_RADIUS * 0.55, 0]}>
          {here ? (
            <>
              <mesh
                position={[-0.2, 0, DOME_RADIUS * 0.72]}
                rotation={[0, 0, 0.6]}
                scale={[1.6, 0.35, 0.4]}
                geometry={EYE_GEO}
              >
                <meshBasicMaterial color="#fff" />
              </mesh>
              <mesh
                position={[0.2, 0, DOME_RADIUS * 0.72]}
                rotation={[0, 0, -0.6]}
                scale={[1.6, 0.35, 0.4]}
                geometry={EYE_GEO}
              >
                <meshBasicMaterial color="#fff" />
              </mesh>
            </>
          ) : (
            <>
              <mesh
                position={[-0.2, 0, DOME_RADIUS * 0.72]}
                scale={[0.75, 1.15, 0.5]}
                geometry={EYE_GEO}
              >
                <meshBasicMaterial color="#fff" />
              </mesh>
              <mesh
                position={[0.2, 0, DOME_RADIUS * 0.72]}
                scale={[0.75, 1.15, 0.5]}
                geometry={EYE_GEO}
              >
                <meshBasicMaterial color="#fff" />
              </mesh>
            </>
          )}
        </group>
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[DOME_RADIUS + 0.12, DOME_RADIUS + 0.2, 64]} />
        <meshBasicMaterial color={here ? GOLD : color} transparent opacity={here ? 1 : 0.75} />
      </mesh>
      {zone && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
          <ringGeometry args={[DOME_RADIUS + 0.38, DOME_RADIUS + 0.48, 64]} />
          <meshBasicMaterial color={team} />
        </mesh>
      )}
      {target && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[DOME_RADIUS + 0.6, DOME_RADIUS + 0.7, 64]} />
          <meshBasicMaterial color={GOLD} transparent opacity={0.9} />
        </mesh>
      )}
      {labels && (
        <Html
          position={[
            (x < -0.5 ? -1 : 1) * (zone ? 1.35 : 1.6),
            0.45,
            zone ? Math.sign(z) * 0.9 : 0,
          ]}
          center
          zIndexRange={LABEL_Z}
        >
          <div
            className={`b3d-ket${here ? ' has-ball' : ''}${target ? ' is-target' : ''}`}
            data-testid={`board-node-${p}`}
            style={{
              ['--c' as string]: color,
              // Hang the wide label by its inner edge, so it clears the dome on a small board too.
              transform: zone ? `translateX(${flip * 50}%)` : undefined,
            }}
          >
            {KET[p]}
            {zone && <small style={{ color: team }}>{en.game.endzoneLabel(zone)}</small>}
          </div>
        </Html>
      )}
    </group>
  );
}

// ---- edges ----------------------------------------------------------------------------------

export function Edge({
  a,
  b,
  directed,
  gates,
  lit,
  playable,
  dim,
  showLabel,
}: {
  a: Position;
  b: Position;
  directed: boolean;
  gates: readonly string[];
  lit: boolean;
  playable: boolean;
  /** Another line is playable or previewed, so this one steps back. */
  dim: boolean;
  showLabel: boolean;
}) {
  const { from, to } = edgeSegment(a, b);
  const y = 0.08;
  const p0: Vec3 = [from[0], y, from[2]];
  const p1: Vec3 = [to[0], y, to[2]];
  const dir = new THREE.Vector3(p1[0] - p0[0], 0, p1[2] - p0[2]).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const ca = new THREE.Color(lit ? GOLD : stateColors[a]);
  const cb = new THREE.Color(lit ? GOLD : stateColors[b]);
  const t = edgeLabelAt({ a, b, directed });
  const [pa, pb] = [point3(a), point3(b)];
  const label: Vec3 = [pa[0] + (pb[0] - pa[0]) * t, 0.2, pa[2] + (pb[2] - pa[2]) * t];
  return (
    <group>
      <Line
        points={[p0, p1]}
        vertexColors={[
          [ca.r, ca.g, ca.b],
          [cb.r, cb.g, cb.b],
        ]}
        lineWidth={lit ? 6.5 : playable ? 4.5 : dim ? 2 : 3}
        transparent
        opacity={lit ? 1 : playable ? 0.9 : dim ? 0.22 : 0.55}
      />
      {directed && (
        <mesh position={[p1[0] - dir.x * 0.2, y, p1[2] - dir.z * 0.2]} quaternion={quat}>
          <coneGeometry args={lit ? [0.24, 0.56, 16] : [0.17, 0.42, 16]} />
          <meshBasicMaterial
            color={lit ? GOLD : stateColors[b]}
            transparent
            opacity={dim ? 0.25 : 1}
          />
        </mesh>
      )}
      {showLabel && (
        <Html position={label} center zIndexRange={LABEL_Z}>
          <div
            className={`b3d-gate${lit ? ' is-lit' : playable ? ' is-playable' : dim ? ' is-dim' : ''}`}
          >
            {gates.map((g) => CARD_LABEL[g as keyof typeof CARD_LABEL]).join(' ')}
          </div>
        </Html>
      )}
    </group>
  );
}

// ---- ball, fog ------------------------------------------------------------------------------

type Frames = () => Frame;

/** World position of a spot: a dome top, or the board centre. */
function spotPoint(spot: Spot): Vec3 {
  return spot === 'CENTER' ? [0, 0, 0] : point3(spot);
}

function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.25);
  s.bezierCurveTo(-0.45, 0.05, -0.25, 0.4, 0, 0.17);
  s.bezierCurveTo(0.25, 0.4, 0.45, 0.05, 0, -0.25);
  return s;
}
function starShape() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.32 : 0.14;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

function Token({ shape }: { shape: 'football' | 'heart' | 'star' }) {
  const extrude = useMemo(
    () => ({
      depth: 0.12,
      bevelEnabled: true,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      bevelSegments: 3,
    }),
    [],
  );
  if (shape === 'heart') {
    return (
      <mesh position={[0, 0, -0.06]}>
        <extrudeGeometry args={[heartShape(), extrude]} />
        <meshStandardMaterial color="#FF4F7B" emissive="#B0173F" emissiveIntensity={0.5} />
      </mesh>
    );
  }
  if (shape === 'star') {
    return (
      <mesh position={[0, 0, -0.06]}>
        <extrudeGeometry args={[starShape(), extrude]} />
        <meshStandardMaterial color={GOLD} emissive="#C08A00" emissiveIntensity={0.6} />
      </mesh>
    );
  }
  return (
    <group>
      <mesh scale={[0.34, 0.21, 0.21]}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshStandardMaterial
          color="#8B4A22"
          emissive="#8B4A22"
          emissiveIntensity={0.6}
          roughness={0.6}
        />
      </mesh>
      <mesh position={[0, 0.2, 0]} scale={[0.22, 0.015, 0.03]}>
        <boxGeometry />
        <meshBasicMaterial color="#fff" />
      </mesh>
      {[-0.08, -0.03, 0.03, 0.08].map((lx) => (
        <mesh key={lx} position={[lx, 0.205, 0]} scale={[0.012, 0.012, 0.07]}>
          <boxGeometry />
          <meshBasicMaterial color="#fff" />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The ball follows the animation frame: a hop along an arc, a shake before a measurement, a
 * bounce and spin on a touchdown (visual-design §4). Its test id always shows the server's
 * position, so tests never wait for an animation.
 */
function Ball({
  ball,
  shape,
  motion,
  frames,
  worldPos,
}: {
  ball: BallPosition;
  shape: 'football' | 'heart' | 'star';
  motion: boolean;
  frames: Frames;
  worldPos: React.MutableRefObject<THREE.Vector3>;
}) {
  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const f = frames();
    const g = group.current;
    if (!g) return;
    const a = spotPoint(f.from);
    const b = spotPoint(f.to);
    // On a dome the ball rests on its head; at the centre it floats low above the board.
    const baseA = f.from === 'CENTER' ? 0.35 : TOKEN_Y;
    const baseB = f.to === 'CENTER' ? 0.35 : TOKEN_Y;
    const shake = f.shake * 0.07 * Math.sin(state.clock.elapsedTime * 70);
    g.position.set(
      a[0] + (b[0] - a[0]) * f.p + shake,
      baseA + (baseB - baseA) * f.p + f.lift,
      a[2] + (b[2] - a[2]) * f.p,
    );
    g.visible = f.visible;
    worldPos.current.copy(g.position);
    if (ring.current) {
      ring.current.visible = f.visible && f.lift < 0.05 && f.to !== 'CENTER';
      ring.current.position.y = DOME_RADIUS + 0.02 - g.position.y;
    }
    const s = spin.current;
    if (!s) return;
    const t = state.clock.elapsedTime;
    s.rotation.y = f.spin;
    if (!motion) return;
    if (shape === 'heart') s.scale.setScalar(1 + 0.12 * Math.max(0, Math.sin(t * 5)));
    else if (shape === 'star') s.rotation.y = f.spin + Math.sin(t * 1.5) * 0.4;
    else s.rotation.z = Math.sin(t * 2.4) * 0.15;
  });
  return (
    <>
      <group ref={group}>
        <group ref={spin}>
          <Token shape={shape} />
        </group>
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.18, 0.34, 48]} />
          <meshBasicMaterial color={GOLD} transparent opacity={0.65} />
        </mesh>
      </group>
      {ball !== 'FOG' && (
        <Html
          position={[...point3(ball).slice(0, 1), TOKEN_Y, point3(ball)[2]] as Vec3}
          center
          zIndexRange={LABEL_Z}
        >
          <span
            className="b3d-ball-marker"
            data-testid="ball"
            data-position={ball}
            aria-label="ball"
          />
        </Html>
      )}
    </>
  );
}

/** Cloud of points around the ring of states; grows and shrinks with the frame's fog amount. */
function Fog({
  motion,
  frames,
  inFog,
  owner,
}: {
  motion: boolean;
  frames: Frames;
  inFog: boolean;
  owner: FogOwner | null;
}) {
  const look = fogLook(owner);
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const n = 2600;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Team: the cloud takes the owner's colour (rules.md §4.4); Solo keeps the nebula mix.
    const palette = fogCloudPalette(owner)?.map((hex) => {
      const c = new THREE.Color(hex);
      return [c.r, c.g, c.b];
    }) ?? [
      [0.94, 0.49, 0.71],
      [0.71, 0.55, 1],
      [0.93, 0.93, 0.96],
    ];
    for (let i = 0; i < n; i++) {
      // Two dice added up: thick on the ring, thin toward the middle and the outside.
      const r = BOARD_RADIUS + (rnd() + rnd() - 1) * 2;
      const a = rnd() * Math.PI * 2;
      pos.set([Math.cos(a) * r, 0.1 + (rnd() + rnd()) * 0.9, Math.sin(a) * r], i * 3);
      col.set(palette[i % 3]!, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [owner]);
  useFrame((state, dt) => {
    const pts = ref.current;
    if (!pts) return;
    const f = frames();
    pts.visible = f.fog > 0.01;
    pts.scale.setScalar(0.15 + 0.85 * f.fog);
    if (motion) pts.rotation.y += dt * 0.08;
    const m = pts.material as THREE.PointsMaterial;
    const pulse = motion ? 0.1 * Math.sin(state.clock.elapsedTime * 0.8) : 0;
    m.opacity = (0.75 + pulse) * f.fog;
  });
  return (
    <group>
      <points ref={ref} geometry={geo}>
        <pointsMaterial
          size={0.09}
          vertexColors
          transparent
          opacity={0.75}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      {inFog && (
        // Below the ball sphere's own label, so "fog (Blue)" is never hidden behind "Football".
        <Html position={[0, 0.45, 0.9]} center zIndexRange={LABEL_Z}>
          <span
            className="b3d-fog-label"
            data-testid="fog"
            data-owner={owner ?? undefined}
            style={owner ? { color: look.color, textShadow: `0 0 10px ${look.color}` } : undefined}
          >
            {/* Solo says it in the HUD, where the domes cannot cover it. */}
            {owner && look.label}
          </span>
        </Html>
      )}
    </group>
  );
}

// ---- Bloch spheres --------------------------------------------------------------------------

/** Bloch (x, y, z) → board space: +x at the board's |+⟩ (−z), z up, y completes the frame. */
const blochToWorld = ([bx, by, bz]: BlochVector | readonly number[]): Vec3 => [-by!, bz!, -bx!];

const UP = new THREE.Vector3(0, 1, 0);

/** Latitude and longitude lines of a unit sphere, as line segments. */
const SPHERE_GRID = (() => {
  const pts: number[] = [];
  const circle = (at: (t: number) => Vec3) => {
    for (let i = 0; i < 64; i++) {
      pts.push(...at((i * Math.PI) / 32), ...at(((i + 1) * Math.PI) / 32));
    }
  };
  for (const y of [-0.7, 0, 0.7]) {
    const r = Math.sqrt(1 - y * y);
    circle((t) => [r * Math.cos(t), y, r * Math.sin(t)]);
  }
  for (const a of [0, 1, 2, 3].map((k) => (k * Math.PI) / 4)) {
    circle((t) => [Math.cos(t) * Math.cos(a), Math.sin(t), Math.cos(t) * Math.sin(a)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
})();

/**
 * A glass Bloch sphere whose state vector follows the animation (visual-design §3–§4): it turns
 * about the gate's axis while the ball hops, and shrinks to the centre and pulses in the fog.
 */
export function BlochSphere({
  position,
  radius,
  accent,
  label,
  pick,
  motion,
  kets = false,
  onClick,
}: {
  position: Vec3;
  radius: number;
  accent: string;
  label?: string;
  pick: () => readonly number[];
  motion: boolean;
  /** Write the poles and |±i⟩ beside their dots. */
  kets?: boolean;
  onClick?: () => void;
}) {
  const gl = useThree((s) => s.gl);
  const shaft = useRef<THREE.Mesh>(null);
  const tip = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.Mesh>(null);
  const axes: Vec3[] = [
    [radius * 1.15, 0, 0],
    [0, radius * 1.15, 0],
    [0, 0, radius * 1.15],
  ];
  useFrame((state) => {
    const w = blochToWorld(pick());
    const v = new THREE.Vector3(...w).multiplyScalar(radius);
    const len = v.length();
    const show = len > radius * 0.04;
    if (shaft.current) {
      shaft.current.visible = show;
      if (show) {
        shaft.current.quaternion.setFromUnitVectors(UP, v.clone().normalize());
        shaft.current.scale.set(1, len, 1);
        shaft.current.position.copy(v.clone().multiplyScalar(0.5));
      }
    }
    if (tip.current) {
      tip.current.visible = show;
      tip.current.position.copy(v);
    }
    if (core.current) {
      // Length 0 in the fog: a pulsing purple core instead of a vector.
      core.current.visible = len < radius * 0.5;
      const pulse = motion ? 1 + 0.25 * Math.sin(state.clock.elapsedTime * 4) : 1;
      core.current.scale.setScalar(pulse * (1 - len / radius));
    }
  });
  return (
    <group position={position}>
      <mesh
        {...(onClick
          ? {
              onClick,
              onPointerOver: () => (gl.domElement.style.cursor = 'pointer'),
              onPointerOut: () => (gl.domElement.style.cursor = ''),
            }
          : {})}
      >
        <sphereGeometry args={[radius, 32, 16]} />
        <meshStandardMaterial
          color="#598CFF"
          transparent
          opacity={0.16}
          roughness={0.1}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={SPHERE_GRID} scale={radius}>
        <lineBasicMaterial color={accent} transparent opacity={0.45} />
      </lineSegments>
      {axes.map((a, i) => (
        <Line
          key={i}
          points={[a.map((c) => -c) as Vec3, a]}
          color="#cfd6ff"
          lineWidth={1}
          transparent
          opacity={0.35}
        />
      ))}
      {POSITIONS.map((p) => {
        const w = blochToWorld(BLOCH_VECTORS[p]).map((c) => c * radius) as Vec3;
        return (
          <mesh key={p} position={w}>
            <sphereGeometry args={[radius * 0.06, 12, 8]} />
            <meshBasicMaterial color={stateColors[p]} />
          </mesh>
        );
      })}
      <mesh ref={shaft}>
        <cylinderGeometry args={[radius * 0.025, radius * 0.025, 1, 10]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      <mesh ref={tip}>
        <sphereGeometry args={[radius * 0.09, 16, 12]} />
        <meshBasicMaterial color={GOLD} />
      </mesh>
      <mesh ref={core}>
        <sphereGeometry args={[radius * 0.12, 16, 12]} />
        <meshBasicMaterial color={colors.accentPurple} />
      </mesh>
      {kets &&
        (['ZERO', 'ONE', 'PLUS_I', 'MINUS_I'] as const).map((p) => {
          const out = p === 'ZERO' || p === 'ONE' ? 1.2 : 1.24;
          const at = blochToWorld(BLOCH_VECTORS[p]).map((c) => c * radius * out) as Vec3;
          return (
            <Html key={p} position={at} center zIndexRange={LABEL_Z}>
              <div
                className="b3d-sphere-ket"
                style={{ '--c': stateColors[p] } as React.CSSProperties}
              >
                {KET[p]}
              </div>
            </Html>
          );
        })}
      {label && (
        <Html position={[0, -radius - 0.25, 0]} center zIndexRange={LABEL_Z}>
          <div className="b3d-sphere-label">{label}</div>
        </Html>
      )}
    </group>
  );
}

const PARTNER_RADIUS = 0.5;

/** Glowing link from the ball's sphere to a partner sphere while they are entangled. */
function Link({
  to,
  amount,
  motion,
  color = colors.accentPurple,
}: {
  to: Vec3;
  amount: () => number;
  motion: boolean;
  color?: string;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const a = new THREE.Vector3(...MAIN_SPHERE.position);
  const b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const dir = b.clone().sub(a);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  useFrame((state) => {
    const m = ref.current;
    if (!m) return;
    const k = amount();
    m.visible = k > 0.01;
    const pulse = motion ? 0.75 + 0.25 * Math.sin(state.clock.elapsedTime * 3) : 1;
    (m.material as THREE.MeshBasicMaterial).opacity = 0.8 * k * pulse;
  });
  return (
    <mesh ref={ref} position={mid} quaternion={quat}>
      <cylinderGeometry args={[0.035, 0.035, dir.length(), 10]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} />
    </mesh>
  );
}

/** How entangled a partner is with the ball: 1 when its Bloch vector has shrunk to zero. */
const entangled = (frame: Frame, v: readonly number[]) =>
  frame.fog > 0.01 ? frame.link * Math.max(0, 1 - Math.hypot(...v)) : 0;

function Spheres({
  frames,
  motion,
  team,
  kets,
  onSphereClick,
}: {
  frames: Frames;
  motion: boolean;
  team: boolean;
  kets: boolean;
  onSphereClick?: () => void;
}) {
  const base = MAIN_SPHERE.position[1] - MAIN_SPHERE.radius;
  return (
    <group>
      <BlochSphere
        position={MAIN_SPHERE.position}
        radius={MAIN_SPHERE.radius}
        accent="#598CFF"
        kets={kets}
        pick={() => frames().bloch}
        motion={motion}
        {...(onSphereClick ? { onClick: onSphereClick } : {})}
      />
      {team ? (
        <>
          <BlochSphere
            position={teamPartnerSpot('BLUE')}
            radius={PARTNER_RADIUS}
            accent={colors.teamBlueSoft}
            label={en.game.bluePartner}
            pick={() => frames().partner}
            motion={motion}
          />
          <BlochSphere
            position={teamPartnerSpot('RED')}
            radius={PARTNER_RADIUS}
            accent={colors.teamRedSoft}
            label={en.game.redPartner}
            pick={() => frames().partner2}
            motion={motion}
          />
          {/* Only the partners that share the fog are linked (rules.md §4.4). */}
          <Link
            to={teamPartnerSpot('BLUE')}
            amount={() => entangled(frames(), frames().partner)}
            motion={motion}
            color={colors.teamBlueSoft}
          />
          <Link
            to={teamPartnerSpot('RED')}
            amount={() => entangled(frames(), frames().partner2)}
            motion={motion}
            color={colors.teamRedSoft}
          />
        </>
      ) : (
        <>
          <BlochSphere
            position={PARTNER_SPHERE}
            radius={PARTNER_RADIUS}
            accent={colors.accentCyan}
            label={en.game.partner}
            pick={() => frames().partner}
            motion={motion}
          />
          {/* A glowing link joins the spheres while they are entangled (visual-design §3). */}
          <Link to={PARTNER_SPHERE} amount={() => frames().link} motion={motion} />
        </>
      )}
      {/* Beam and double-ring pad link the sphere to the board (visual-design §3). */}
      <Line
        points={[
          [0, 0.05, 0],
          [0, base, 0],
        ]}
        color="#598CFF"
        lineWidth={1.2}
        transparent
        opacity={0.5}
      />
      {[0.8, 1.25].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[r, r + 0.05, 64]} />
          <meshBasicMaterial color="#9FB4FF" transparent opacity={0.8} />
        </mesh>
      ))}
    </group>
  );
}

// ---- board ----------------------------------------------------------------------------------

/**
 * 3D board (visual-design §1–§3, §5), same props and data as the 2D board. Positions come from
 * boardPoint() and edges from boardEdges(); the HTML labels carry the ui-spec §14 test ids.
 */
export default function Board3D({
  ball,
  orientation,
  playable = [],
  preview = null,
  showLabels = true,
  ballShape = 'football',
  swirl = 100,
  qubits,
  fogOwner = null,
  camera = 'GOAL',
  active,
  reduceMotion = false,
  player,
  scale = 1,
  onSphereClick,
}: Board3DProps) {
  const motion = !reduceMotion;
  const flip = orientation === 'RED' ? -1 : 1;
  const rest = useMemo(() => restFrame(ball, qubits ?? null), [ball, qubits]);
  const frames: Frames = () => (player ? player.frame(performance.now()) : rest);
  const ballPos = useRef(new THREE.Vector3());
  const inFog = ball === 'FOG';
  const targets = new Set(preview?.targets ?? []);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="board3d" data-orientation={orientation} data-camera={camera}>
      <Canvas
        dpr={Math.min(2, Math.max(1, window.devicePixelRatio * scale))}
        // The game stage is CSS-scaled; measure the unscaled box or the canvas shrinks twice.
        resize={{ offsetSize: true }}
        camera={{ fov: CAMERA_FOV, near: 0.1, far: 400, position: [0, 9, 17] }}
        // Transparent, so the app's one sky shows through (space-background.tsx).
        gl={{
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
          // The default (ACES) washes the state colours out.
          toneMapping: THREE.NeutralToneMapping,
        }}
        aria-label="Board"
      >
        <ambientLight color="#8090C0" intensity={0.5} />
        <directionalLight position={[-6 * flip, 12, 8 * flip]} intensity={1.6} />
        <directionalLight position={[8 * flip, 4, -10 * flip]} intensity={0.9} color="#9FB4FF" />
        <CameraRig
          view={camera}
          side={orientation}
          ball={ball}
          active={active ?? orientation}
          instant={!motion}
        />
        <Swirl brightness={swirl} motion={motion} />
        {EDGES.map((e, i) => {
          const lit = preview?.edge ? matches(e.a, e.b, e.directed, preview.edge) : false;
          const canPlay = playable.some((m) => matches(e.a, e.b, e.directed, m));
          return (
            <Edge
              key={i}
              a={e.a}
              b={e.b}
              directed={e.directed}
              gates={e.gates}
              lit={lit}
              playable={canPlay}
              dim={(playable.length > 0 || !!preview?.edge) && !lit && !canPlay}
              showLabel={showLabels}
            />
          );
        })}
        {POSITIONS.map((p, i) => (
          <Dome
            key={p}
            p={p}
            index={i}
            here={ball === p}
            target={targets.has(p)}
            confused={inFog}
            motion={motion}
            frames={frames}
            ballPos={ballPos}
            flip={flip}
          />
        ))}
        {preview && preview.targets.length > 0 && (
          <Html position={point3(preview.targets[0]!)} center zIndexRange={LABEL_Z}>
            <span
              className="b3d-target-marker"
              data-testid="preview-target"
              data-positions={preview.targets.join(' ')}
            />
          </Html>
        )}
        <Fog motion={motion} frames={frames} inFog={inFog} owner={fogOwner} />
        <Ball ball={ball} shape={ballShape} motion={motion} frames={frames} worldPos={ballPos} />
        {qubits && (
          <Spheres
            frames={frames}
            motion={motion}
            team={qubits.length === 8}
            // From higher up the sphere is in front of the board: its labels would cover the board's.
            kets={camera === 'GOAL' || camera === 'LOW'}
            {...(onSphereClick ? { onSphereClick } : {})}
          />
        )}
      </Canvas>
      {!ready && (
        <div className="board3d__loading">
          <Loader label={en.common.loading} size="small" />
        </div>
      )}
    </div>
  );
}
