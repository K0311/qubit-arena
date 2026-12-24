import { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { boardEdges, END_ZONE, POSITIONS } from '@qa/engine';
import { en } from '../../i18n/en';
import { restFrame } from '../../lib/anim/player';
import { KET } from '../../lib/format';
import { useReduceMotion } from '../../lib/use-reduce-motion';
import { useSettings } from '../../state/settings';
import { colors } from '../../theme/tokens';
import { BlochSphere, Dome, Edge, Swirl } from './board-3d';
import { DOME_RADIUS, point3, type Vec3 } from './layout';

const EDGES = boardEdges();
const SPHERE: Vec3 = [0, 2.3, 0];
const SPHERE_RADIUS = 1.25;
const RIM = '#598CFF';

/** Camera from the design: low, in front of the |−⟩ end zone, drifting a few degrees. */
const TARGET = new THREE.Vector3(0, 0.4, 0);
const CAMERA_DIR = new THREE.Vector3(0, 7.15, 17.2).normalize();
const UP = new THREE.Vector3(0, 1, 0);
const DISTANCE = 18.6;
/** Size in px of the board and its swirl at DISTANCE, in a window this high. */
const FIT = { width: 968, height: 661, window: 900 };
const NARROW = 900;
/** Slower than this on average and the board becomes a still picture, like the sky does. */
const SLOW_FRAME = 0.045;
const SLOW_SAMPLE = 120;

const zoneEdge = (side: 'BLUE' | 'RED', dx: number, y: number) => {
  const [x, , z] = point3(END_ZONE[side]);
  return new THREE.Vector3(x + dx, y, z);
};
/** `dir` and `dy`: which way the leader line runs from the point, in px. */
const NOTES = [
  {
    at: new THREE.Vector3(SPHERE[0] - 0.93, SPHERE[1] + 0.7, 0),
    dir: -1,
    dy: -56,
    title: en.menu.sphere,
    text: en.menu.sphereNote,
  },
  {
    at: zoneEdge('BLUE', 0, DOME_RADIUS),
    dir: 1,
    dy: -64,
    title: en.menu.zone(KET[END_ZONE.BLUE]!),
    text: en.menu.zoneNote('BLUE'),
  },
  {
    at: zoneEdge('RED', 1.3, 0),
    dir: 1,
    dy: 64,
    title: en.menu.zone(KET[END_ZONE.RED]!),
    text: en.menu.zoneNote('RED'),
  },
];

type NoteRefs = {
  lines: (SVGPolylineElement | null)[];
  dots: (SVGCircleElement | null)[];
  texts: (HTMLDivElement | null)[];
};

/**
 * Fits the board into the space right of the menu, drifts the camera, and keeps the callouts on
 * their points. The callouts are moved directly: a React render every frame would be wasteful.
 */
function Rig({ motion, notes, onSlow }: { motion: boolean; notes: NoteRefs; onSlow: () => void }) {
  const sample = useRef({ time: 0, frames: 0 });
  const point = useRef(new THREE.Vector3());
  const { width, height } = useThree((s) => s.size);
  useFrame(({ camera, clock }, dt) => {
    const s = sample.current;
    // A long gap means the tab was in the background, not that the machine is slow.
    if (motion && dt < 0.5 && s.frames < SLOW_SAMPLE) {
      s.time += dt;
      s.frames++;
      if (s.frames === SLOW_SAMPLE && s.time / SLOW_SAMPLE > SLOW_FRAME) onSlow();
    }
    const cam = camera as THREE.PerspectiveCamera;
    const wide = width > NARROW;
    // Same numbers as main-menu.css: text from 80 px, min(420px, 32vw) wide. On narrow windows
    // the scene has a strip of its own above the text.
    const left = wide ? 120 + Math.min(420, width * 0.32) : 0;
    const right = wide ? width - 24 : width;
    const shrink = Math.max(
      FIT.width / (right - left),
      FIT.height / (height * (wide ? 0.74 : 0.95)),
    );
    cam.aspect = width / height;
    cam.setViewOffset(
      width,
      height,
      (width - left - right) / 2,
      wide ? -height * 0.035 : 0,
      width,
      height,
    );
    const drift = motion ? Math.sin(clock.elapsedTime * 0.08) * 0.05 : 0;
    cam.position
      .copy(CAMERA_DIR)
      .multiplyScalar((DISTANCE * shrink * height) / FIT.window)
      .applyAxisAngle(UP, drift)
      .add(TARGET);
    cam.lookAt(TARGET);
    cam.updateMatrixWorld();
    if (!wide) return;
    NOTES.forEach(({ at, dir, dy }, i) => {
      const p = point.current.copy(at).project(cam);
      const x = ((p.x + 1) / 2) * width;
      const y = ((1 - p.y) / 2) * height;
      // On a big screen the lines grow with the board, or the texts would sit on the sphere.
      const grow = Math.max(1, 1 / shrink);
      const endX = x + dir * 96 * grow;
      const endY = y + dy * grow;
      notes.lines[i]?.setAttribute('points', `${x},${y} ${x + dir * 24},${endY} ${endX},${endY}`);
      notes.dots[i]?.setAttribute('cx', String(x));
      notes.dots[i]?.setAttribute('cy', String(y));
      const text = notes.texts[i];
      if (text) {
        text.style.transform = `translate(${endX + dir * 8}px, ${endY}px) translate(${dir < 0 ? '-100%' : '0'}, -50%)`;
      }
    });
  });
  return null;
}

/** The live board on the main menu (ui-spec §4): decoration, with no ball and no game state. */
export default function MenuBoard() {
  const reduce = useReduceMotion();
  const [slow, setSlow] = useState(false);
  const motion = !reduce && !slow;
  const swirl = useSettings((s) => s.swirl);
  const notes = useRef<NoteRefs>({ lines: [], dots: [], texts: [] });
  const nowhere = useRef(new THREE.Vector3());
  // Nothing is in play, so the domes just idle and face the camera.
  const idle = useMemo(() => ({ ...restFrame('ZERO', null), visible: false }), []);
  // The arrow wanders over the sphere; with reduced motion it stays where it starts.
  const wander = () => {
    const t = motion ? performance.now() / 1000 : 4;
    const theta = 1 + 0.7 * Math.sin(t * 0.3);
    const phi = t * 0.45;
    return [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)];
  };
  return (
    <div className="menu-board" aria-hidden="true">
      <Canvas
        dpr={[1, 1.5]}
        frameloop={motion ? 'always' : 'demand'}
        camera={{ fov: 36, near: 0.1, far: 100 }}
        gl={{ alpha: true, antialias: true }}
      >
        <ambientLight intensity={0.55} />
        <pointLight position={[0, 9, 4]} intensity={60} color="#bcd0ff" />
        <pointLight position={[0, 3, 0]} intensity={12} color={colors.accentGold} />
        <Rig motion={motion} notes={notes.current} onSlow={() => setSlow(true)} />
        <Swirl brightness={swirl} motion={motion} />
        {EDGES.map((e, i) => (
          <Edge key={i} {...e} lit={false} playable dim={false} showLabel={false} />
        ))}
        {POSITIONS.map((p, i) => (
          <Dome
            key={p}
            p={p}
            index={i}
            here={false}
            target={false}
            confused={false}
            motion={motion}
            frames={() => idle}
            ballPos={nowhere}
            labels={false}
          />
        ))}
        <BlochSphere
          position={SPHERE}
          radius={SPHERE_RADIUS}
          accent={RIM}
          pick={wander}
          motion={motion}
        />
        <Line
          points={[
            [0, 0.05, 0],
            [0, SPHERE[1] - SPHERE_RADIUS, 0],
          ]}
          color={RIM}
          lineWidth={2}
        />
        {[0.8, 1.25].map((r) => (
          <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
            <ringGeometry args={[r, r + 0.05, 64]} />
            <meshBasicMaterial color={RIM} transparent opacity={0.8} />
          </mesh>
        ))}
      </Canvas>
      <svg className="menu-board__lines">
        {NOTES.map((n, i) => (
          <g key={n.title}>
            <polyline ref={(el) => void (notes.current.lines[i] = el)} />
            <circle ref={(el) => void (notes.current.dots[i] = el)} r={2.5} />
          </g>
        ))}
      </svg>
      {NOTES.map((n, i) => (
        <div
          key={n.title}
          ref={(el) => void (notes.current.texts[i] = el)}
          className="menu-board__note"
        >
          <b>{n.title}</b>
          {n.text}
        </div>
      ))}
    </div>
  );
}
