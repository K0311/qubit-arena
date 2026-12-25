import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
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
import { Glow } from './glow';
import {
  BOARD_RADIUS,
  CAMERA_FOV,
  cameraPose,
  DOME_RADIUS,
  edgeSegment,
  FLOOR_Y,
  MAIN_SPHERE,
  PARTNER_RADIUS,
  PARTNER_SPHERE,
  point3,
  swirlLayers,
  teamPartnerSpot,
  type CameraView,
  type Vec3,
} from './layout';
import { GRID, light, RIM } from './light';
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
const UP = new THREE.Vector3(0, 1, 0);
/** Light of the gate lines. On your turn the ones you can play stand out and the rest step back. */
const LINE = { rest: 0.55, playable: 1.1, dim: 0.16 };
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

const DOME_GEO = new THREE.SphereGeometry(DOME_RADIUS, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
const DOME_FLOOR_GEO = new THREE.CircleGeometry(DOME_RADIUS, 48);
const EYE_GEO = new THREE.SphereGeometry(1, 16, 8);
/** Tall, thin eyes that lean outward. */
const EYE = { x: 0.17, y: 0.04, z: 0.74, size: [0.055, 0.13, 0.03] as Vec3, lean: 0.3 };
const BLINK = { every: 4.6, lasts: 0.12, offset: 0.83 };
/** How far the eyes turn from the camera toward the ball, in radians. */
const LOOK_MAX = 0.45;

/** A glowing tube bent into a ring that lies flat on the board. */
function Ring({
  radius,
  tube,
  color,
  strength,
  y = 0,
}: {
  radius: number;
  tube: number;
  color: string;
  strength: number;
  y?: number;
}) {
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, y, 0]}>
      <torusGeometry args={[radius, tube, 8, 64]} />
      <meshBasicMaterial color={light(color, strength)} />
    </mesh>
  );
}

/** Gold ring around the dome a move leads to; it breathes so it is found at once. */
function TargetRing({ motion }: { motion: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    ref.current?.scale.setScalar(motion ? 1 + 0.04 * Math.sin(clock.elapsedTime * 4) : 1);
  });
  return (
    <group ref={ref}>
      <Ring radius={DOME_RADIUS + 0.32} tube={0.055} color={GOLD} strength={2.2} y={-0.03} />
    </group>
  );
}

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
  shine = 0.7,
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
  /** How strongly the dome lights up by itself. */
  shine?: number;
}) {
  const body = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const look = useRef({ x: 0, y: 0 });
  const [x, , z] = point3(p);
  const zone = zoneOf(p);
  const color = stateColors[p];
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const f = frames();
    const b = body.current;
    if (b) {
      const phase = t * 1.5 + index * 1.1;
      b.position.y = motion ? 0.06 * Math.sin(phase) : 0;
      const breath = motion ? 0.02 * Math.sin(phase + 1.4) : 0;
      // Bouncy squash when the ball lands on this head (visual-design §3).
      const sq =
        f.landing === p && motion ? Math.sin(f.squash * Math.PI) * Math.exp(-f.squash * 2) : 0;
      const wide = 1 + breath + 0.18 * sq;
      b.scale.set(wide, 1 - breath - 0.28 * sq, wide);
    }
    const e = eyes.current;
    if (!e) return;
    // The eyes face the camera. Everyone turns a little toward the ball while it flies, and in the
    // fog they look around, confused.
    let [turn, nod] = [0, 0];
    if (f.lift > 0.05 && f.visible) {
      const to = e.getWorldPosition(new THREE.Vector3()).sub(ballPos.current).negate();
      to.applyQuaternion(state.camera.quaternion.clone().invert()).normalize();
      turn = to.x * LOOK_MAX;
      nod = -to.y * LOOK_MAX;
    } else if (confused && motion) {
      turn = Math.sin(t * 2.5 + index) * LOOK_MAX * 0.5;
    }
    const k = 1 - Math.exp(-dt * 12);
    look.current.x += (nod - look.current.x) * k;
    look.current.y += (turn - look.current.y) * k;
    e.quaternion
      .setFromEuler(new THREE.Euler(look.current.x, look.current.y, 0))
      .premultiply(state.camera.quaternion);
    const shut = motion && (t + index * BLINK.offset) % BLINK.every < BLINK.lasts;
    for (const eye of e.children) eye.scale.y = EYE.size[1] * (shut ? 0.12 : 1);
  });
  const team = zone === 'BLUE' ? colors.teamBlueSoft : colors.teamRedSoft;
  // Labels sit beside the dome, on the outside of the ring; the wide end zone labels also step
  // back from the lines that meet there.
  return (
    <group position={[x, 0, z]}>
      <group ref={body}>
        {[DOME_GEO, DOME_FLOOR_GEO].map((geometry, i) => (
          <mesh key={i} geometry={geometry} rotation={[i * (Math.PI / 2), 0, 0]}>
            <meshStandardMaterial
              color={light(color)}
              emissive={light(color)}
              emissiveIntensity={shine}
              roughness={0.35}
              metalness={0}
            />
          </mesh>
        ))}
        <group ref={eyes} position={[0, 0.28, 0]}>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[EYE.x * side, EYE.y, EYE.z]}
              rotation={[0, 0, -EYE.lean * side]}
              scale={EYE.size}
              geometry={EYE_GEO}
            >
              <meshBasicMaterial color={light('#FFFFFF', 1.6)} />
            </mesh>
          ))}
        </group>
      </group>
      <Ring radius={DOME_RADIUS + 0.2} tube={0.03} color={color} strength={1} y={0.01} />
      {zone && (
        <Ring radius={DOME_RADIUS + 0.45} tube={0.05} color={team} strength={1.1} y={-0.02} />
      )}
      {target && <TargetRing motion={motion} />}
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

/** A tube of length and radius 1 that blends from one state's colour to the other's. */
function tubeGeometry(from: string, to: string) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, 12, true);
  const y = g.getAttribute('position');
  const [a, b] = [light(from), light(to)];
  const rgb: number[] = [];
  for (let i = 0; i < y.count; i++)
    rgb.push(
      ...a
        .clone()
        .lerp(b, y.getY(i) + 0.5)
        .toArray(),
    );
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return g;
}

export function Edge({
  a,
  b,
  directed,
  gates,
  lit,
  playable,
  dim,
  brightness,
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
  /** Light of the tube when it is not the previewed one. */
  brightness: number;
  showLabel: boolean;
}) {
  const { from, to } = edgeSegment(a, b);
  const y = lit ? 0.09 : 0.05;
  const p0 = new THREE.Vector3(from[0], y, from[2]);
  const p1 = new THREE.Vector3(to[0], y, to[2]);
  const dir = p1.clone().sub(p0).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
  const geometry = useMemo(() => tubeGeometry(stateColors[a], stateColors[b]), [a, b]);
  const cone = lit ? { radius: 0.24, height: 0.56 } : { radius: 0.17, height: 0.42 };
  const thick = lit ? 0.075 : 0.04;
  const t = edgeLabelAt({ a, b, directed });
  const [pa, pb] = [point3(a), point3(b)];
  const label: Vec3 = [pa[0] + (pb[0] - pa[0]) * t, 0.2, pa[2] + (pb[2] - pa[2]) * t];
  return (
    <group>
      <mesh
        position={p0.clone().add(p1).multiplyScalar(0.5)}
        quaternion={quat}
        scale={[thick, p0.distanceTo(p1), thick]}
        geometry={geometry}
      >
        {/* The key builds a new material: vertex colours cannot be switched on a used one. */}
        <meshBasicMaterial
          key={lit ? 'gold' : 'states'}
          vertexColors={!lit}
          color={lit ? light(GOLD, 1.8) : light('#FFFFFF', brightness)}
        />
      </mesh>
      {directed && (
        <mesh position={p1.clone().addScaledVector(dir, -cone.height / 2)} quaternion={quat}>
          <coneGeometry args={[cone.radius, cone.height, 16]} />
          <meshBasicMaterial
            color={lit ? light(GOLD, 1.8) : light(stateColors[b], Math.min(1.6, brightness * 2))}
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
  const ring = useRef<THREE.Group>(null);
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
      ring.current.position.y = DOME_RADIUS + 0.06 - g.position.y;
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
        <group ref={ring}>
          <Ring radius={0.5} tube={0.025} color={GOLD} strength={1.6} />
        </group>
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
      [0.93, 0.16, 0.55],
      [0.62, 0.25, 0.96],
      [0.9, 0.88, 1],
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

/** Latitude and longitude lines of a unit sphere, as line segments. */
const SPHERE_GRID = (() => {
  const pts: number[] = [];
  const circle = (at: (t: number) => Vec3) => {
    for (let i = 0; i < 64; i++) {
      pts.push(...at((i * Math.PI) / 32), ...at(((i + 1) * Math.PI) / 32));
    }
  };
  for (const y of [-Math.SQRT1_2, 0, Math.SQRT1_2]) {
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
  kets = [],
  axes = false,
  onClick,
}: {
  position: Vec3;
  radius: number;
  accent: string;
  label?: string;
  pick: () => readonly number[];
  motion: boolean;
  /** States whose name is written beside their dot. */
  kets?: readonly Position[];
  /** Draw the x, y and z axes. */
  axes?: boolean;
  onClick?: () => void;
}) {
  const gl = useThree((s) => s.gl);
  const arrow = useRef<THREE.Group>(null);
  const tip = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const w = blochToWorld(pick());
    const v = new THREE.Vector3(...w).multiplyScalar(radius);
    const len = v.length();
    const show = len > radius * 0.04;
    if (arrow.current) {
      arrow.current.visible = show;
      if (show) {
        arrow.current.quaternion.setFromUnitVectors(UP, v.clone().normalize());
        arrow.current.scale.set(radius, len, radius);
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
        <sphereGeometry args={[radius, 40, 20]} />
        <meshPhysicalMaterial
          color={light(RIM)}
          emissive={light(RIM)}
          emissiveIntensity={0.14}
          transparent
          opacity={0.16}
          roughness={0.15}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <lineSegments geometry={SPHERE_GRID} scale={radius}>
        <lineBasicMaterial color={light(accent, 0.8)} transparent opacity={0.75} />
      </lineSegments>
      {axes &&
        (
          [
            [0, 0, 0],
            [Math.PI / 2, 0, 0],
            [0, 0, Math.PI / 2],
          ] as Vec3[]
        ).map((rotation, i) => (
          <mesh key={i} rotation={rotation}>
            <cylinderGeometry args={[0.012, 0.012, radius * 2.36, 6]} />
            <meshBasicMaterial color={light('#F5F5FA', 1.2)} />
          </mesh>
        ))}
      {POSITIONS.map((p) => (
        <mesh key={p} position={blochToWorld(BLOCH_VECTORS[p]).map((c) => c * radius) as Vec3}>
          <sphereGeometry args={[radius * 0.052, 16, 8]} />
          <meshBasicMaterial color={light(stateColors[p], 2.5)} />
        </mesh>
      ))}
      {/* Drawn one unit long; the group is stretched to the length of the state vector. */}
      <group ref={arrow}>
        <mesh position={[0, 0.42, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 0.84, 16]} />
          <meshBasicMaterial color={light('#FFFFFF', 2)} />
        </mesh>
        <mesh position={[0, 0.92, 0]}>
          <coneGeometry args={[0.067, 0.16, 20]} />
          <meshBasicMaterial color={light('#FFFFFF', 2)} />
        </mesh>
      </group>
      <mesh ref={tip}>
        <sphereGeometry args={[radius * 0.074, 16, 12]} />
        <meshBasicMaterial color={light(GOLD, 3)} />
      </mesh>
      <mesh ref={core}>
        <sphereGeometry args={[radius * 0.12, 20, 12]} />
        <meshBasicMaterial color={light('#BF8CFF', 2.4)} />
      </mesh>
      {kets.map((p) => {
        const at = blochToWorld(BLOCH_VECTORS[p]).map((c) => c * radius * 1.24) as Vec3;
        // Raised above its dot, or |±i⟩ would touch the label of the end zone behind the sphere.
        if (!axes && at[1] === 0) at[1] = radius * 0.28;
        // Beside its pole: under it, |1⟩ would sit on the face of the end zone's dome.
        const beside = p === 'ONE';
        if (beside) at[1] = -radius * 0.9;
        return (
          <Html key={p} position={at} center zIndexRange={LABEL_Z}>
            <div
              className="b3d-sphere-ket"
              style={
                {
                  '--c': stateColors[p],
                  transform: beside ? 'translateX(-90%)' : undefined,
                } as React.CSSProperties
              }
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
      <meshBasicMaterial color={light(color, 1.6)} transparent opacity={0.8} />
    </mesh>
  );
}

/** How entangled a partner is with the ball: 1 when its Bloch vector has shrunk to zero. */
const entangled = (frame: Frame, v: readonly number[]) =>
  frame.fog > 0.01 ? frame.link * Math.max(0, 1 - Math.hypot(...v)) : 0;

/** |±⟩ lie on the line of sight, where their names would cover the sphere. */
const SPHERE_KETS: readonly Position[] = ['ZERO', 'ONE', 'PLUS_I', 'MINUS_I'];

function Spheres({
  frames,
  motion,
  team,
  kets,
  flip,
  onSphereClick,
}: {
  frames: Frames;
  motion: boolean;
  team: boolean;
  kets: boolean;
  /** -1 when the camera looks from Red's side. */
  flip: number;
  onSphereClick?: () => void;
}) {
  // Solo: the partner joins the board only while it is linked with the ball, so nothing stands in
  // front of the domes the rest of the time (its state is always in the Quantum state window).
  const [linked, setLinked] = useState(false);
  useFrame(() => {
    const now = !team && frames().link > 0.01;
    if (now !== linked) setLinked(now);
  });
  const viewer: Side = flip === 1 ? 'BLUE' : 'RED';
  const partnerSpot = PARTNER_SPHERE.map((c, i) => (i === 1 ? c : c * flip)) as Vec3;
  return (
    <group>
      <BlochSphere
        position={MAIN_SPHERE.position}
        radius={MAIN_SPHERE.radius}
        accent={GRID}
        kets={kets ? SPHERE_KETS : []}
        pick={() => frames().bloch}
        motion={motion}
        {...(onSphereClick ? { onClick: onSphereClick } : {})}
      />
      {team ? (
        <>
          <BlochSphere
            position={teamPartnerSpot('BLUE', viewer)}
            radius={PARTNER_RADIUS}
            accent={colors.teamBlueSoft}
            label={en.game.bluePartner}
            pick={() => frames().partner}
            motion={motion}
          />
          <BlochSphere
            position={teamPartnerSpot('RED', viewer)}
            radius={PARTNER_RADIUS}
            accent={colors.teamRedSoft}
            label={en.game.redPartner}
            pick={() => frames().partner2}
            motion={motion}
          />
          {/* Only the partners that share the fog are linked (rules.md §4.4). */}
          <Link
            to={teamPartnerSpot('BLUE', viewer)}
            amount={() => entangled(frames(), frames().partner)}
            motion={motion}
            color={colors.teamBlueSoft}
          />
          <Link
            to={teamPartnerSpot('RED', viewer)}
            amount={() => entangled(frames(), frames().partner2)}
            motion={motion}
            color={colors.teamRedSoft}
          />
        </>
      ) : linked ? (
        <>
          <BlochSphere
            position={partnerSpot}
            radius={PARTNER_RADIUS}
            accent={colors.accentCyan}
            label={en.game.partner}
            pick={() => frames().partner}
            motion={motion}
          />
          {/* A glowing link joins the spheres while they are entangled (visual-design §3). */}
          <Link to={partnerSpot} amount={() => frames().link} motion={motion} />
        </>
      ) : null}
      <Pad />
    </group>
  );
}

/** Beam and double-ring pad that link the sphere to the board (visual-design §3). */
export function Pad() {
  const height = MAIN_SPHERE.position[1] - MAIN_SPHERE.radius - FLOOR_Y;
  return (
    <group position={[0, FLOOR_Y, 0]}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[0.03, 0.03, height, 12]} />
        <meshBasicMaterial color={light(RIM, 0.8)} />
      </mesh>
      {[0.8, 1.25].map((r) => (
        <Ring key={r} radius={r} tube={0.03} color={RIM} strength={1.5} />
      ))}
    </group>
  );
}

/** One cool fill, a white key light and a blue rim light, turned with the viewer's side. */
export function Lights({ flip = 1 }: { flip?: number }) {
  return (
    <>
      <ambientLight color="#8090C0" intensity={0.5} />
      <directionalLight position={[-6 * flip, 12, 8 * flip]} intensity={1.6} />
      <directionalLight position={[8 * flip, 4, -10 * flip]} intensity={0.9} color="#9FB4FF" />
    </>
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
        <Lights flip={flip} />
        <Glow />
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
          const dim = (playable.length > 0 || !!preview?.edge) && !lit && !canPlay;
          return (
            <Edge
              key={i}
              a={e.a}
              b={e.b}
              directed={e.directed}
              gates={e.gates}
              lit={lit}
              playable={canPlay}
              brightness={canPlay ? LINE.playable : dim ? LINE.dim : LINE.rest}
              dim={dim}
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
            flip={flip}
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
