import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { drawnByCpu } from '../../lib/graphics-card';

/** Bloom of the design prototype: only what is brighter than THRESHOLD spreads light. */
const STRENGTH = 0.32;
const RADIUS = 0.4;
const THRESHOLD = 0.86;
/** Slower than this on average and the board is drawn without the glow. */
const SLOW_FRAME = 0.036;
const SLOW_SAMPLE = 120;

function createComposer(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  // The canvas' own antialiasing does not reach a render target, so it gets samples of its own.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(gl, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), STRENGTH, RADIUS, THRESHOLD);
  // Add the light but leave alpha alone: bloom normally makes the canvas opaque, and that would
  // cover the app's sky behind the board.
  Object.assign(bloom.blendMaterial, {
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);
  return {
    render: () => composer.render(),
    resize(width: number, height: number, dpr: number) {
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      // The blur is counted in pixels; at CSS size it is as wide on every screen, and cheaper.
      bloom.setSize(width, height);
    },
    dispose() {
      bloom.dispose();
      output.dispose();
      composer.dispose();
    },
  };
}

function Bloom({ onSlow }: { onSlow: () => void }) {
  const { gl, scene, camera, size } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const composer = useMemo(() => createComposer(gl, scene, camera), [gl, scene, camera]);
  const sample = useRef({ time: 0, frames: 0 });
  useEffect(() => () => composer.dispose(), [composer]);
  useEffect(
    () => composer.resize(size.width, size.height, dpr),
    [composer, size.width, size.height, dpr],
  );
  // A priority above 0 takes the drawing over from react-three-fiber.
  useFrame((_, dt) => {
    composer.render();
    const s = sample.current;
    // A long gap means the tab was in the background, not that the machine is slow.
    if (dt > 0.5 || s.frames >= SLOW_SAMPLE) return;
    s.time += dt;
    s.frames++;
    if (s.frames === SLOW_SAMPLE && s.time / SLOW_SAMPLE > SLOW_FRAME) onSlow();
  }, 1);
  return null;
}

/** Soft light around the eyes, rings and arrows; left out where it would make the board stutter. */
export function Glow() {
  const gl = useThree((s) => s.gl);
  const [on, setOn] = useState(() => !drawnByCpu(gl.getContext() as WebGLRenderingContext));
  return on ? <Bloom onSlow={() => setOn(false)} /> : null;
}
