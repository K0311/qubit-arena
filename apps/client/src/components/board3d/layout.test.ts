import { describe, expect, it } from 'vitest';
import { boardEdges, POSITIONS } from '@qa/engine';
import * as THREE from 'three';
import {
  BOARD_RADIUS,
  CAMERA_FOV,
  CAMERA_VIEWS,
  cameraPose,
  DOME_RADIUS,
  edgeSegment,
  FLOOR_Y,
  hasWebGL,
  MAIN_SPHERE,
  PARTNER_RADIUS,
  PARTNER_SPHERE,
  point3,
  swirlLayers,
  teamPartnerSpot,
} from './layout';

describe('3D board layout (visual-design §2, Blender path radius 4.6)', () => {
  it('puts every position on the ring from boardPoint(); |+⟩ far (−z), |−⟩ near (+z)', () => {
    for (const p of POSITIONS) {
      const [x, y, z] = point3(p);
      expect(Math.hypot(x, z)).toBeCloseTo(BOARD_RADIUS);
      expect(y).toBe(0);
    }
    expect(point3('PLUS')[2]).toBeCloseTo(-BOARD_RADIUS);
    expect(point3('MINUS')[2]).toBeCloseTo(BOARD_RADIUS);
  });

  it('edges stop at the dome rim and keep their direction', () => {
    for (const e of boardEdges()) {
      const { from, to } = edgeSegment(e.a, e.b);
      const full = Math.hypot(...point3(e.b).map((v, i) => v - point3(e.a)[i]!));
      const short = Math.hypot(...to.map((v, i) => v - from[i]!));
      expect(short).toBeLessThan(full - 2 * DOME_RADIUS + 1e-9);
    }
  });
});

describe('orbit swirl (visual-design §3: about 57 loops in 3 layers)', () => {
  it('builds 57 closed loops in 3 layers, the same every time', () => {
    const a = swirlLayers();
    const b = swirlLayers();
    expect(a).toHaveLength(3);
    expect(a.reduce((n, l) => n + l.loops, 0)).toBe(57);
    expect(a[0]!.positions).toEqual(b[0]!.positions);
    // Line segments: two vertices of 3 floats per segment, one colour per vertex.
    for (const l of a) expect(l.positions.length).toBe(l.colors.length);
  });

  it('can draw fewer loops for slow machines', () => {
    expect(swirlLayers(24).reduce((n, l) => n + l.loops, 0)).toBe(24);
  });
});

describe('cameras (visual-design §5)', () => {
  const dir = (side: 'BLUE' | 'RED') => {
    const { position, target } = cameraPose('GOAL', side);
    return target[2] - position[2];
  };

  it('goal view looks toward the viewer’s own end zone: Blue toward |+⟩, Red toward |−⟩', () => {
    expect(dir('BLUE')).toBeLessThan(0); // toward −z, where |+⟩ is
    expect(dir('RED')).toBeGreaterThan(0); // toward +z, where |−⟩ is
  });

  it('top view looks straight down with |+⟩ at the top; every view has a pose', () => {
    const top = cameraPose('TOP', 'BLUE');
    expect(top.position[0]).toBeCloseTo(0);
    expect(top.position[1]).toBeGreaterThan(15);
    for (const v of CAMERA_VIEWS) expect(cameraPose(v, 'RED').position).toHaveLength(3);
  });

  it('the ball’s sphere floats above the domes, over its pad', () => {
    const foot = MAIN_SPHERE.position[1] - MAIN_SPHERE.radius;
    expect(foot).toBeGreaterThan(DOME_RADIUS);
    expect(FLOOR_Y).toBeLessThan(0);
  });

  /** Projects points to the screen in a view; y is up, both axes in halves of the height. */
  const screen = (view: 'GOAL' | 'OVERVIEW', side: 'BLUE' | 'RED') => {
    const cam = new THREE.PerspectiveCamera(CAMERA_FOV, 1.6);
    const { position, target } = cameraPose(view, side, { aspect: 1.6 });
    cam.position.set(...position);
    cam.lookAt(...target);
    cam.updateMatrixWorld();
    return (at: readonly [number, number, number], radius = 0) => {
      const v = new THREE.Vector3(...at);
      const r = radius / (Math.tan((CAMERA_FOV * Math.PI) / 360) * cam.position.distanceTo(v));
      const q = v.project(cam);
      return { x: q.x * 1.6, y: q.y, r };
    };
  };

  it('in Goal view the face of the far end zone is clear below the ball’s sphere', () => {
    const at = screen('GOAL', 'BLUE');
    const sphere = at(MAIN_SPHERE.position, MAIN_SPHERE.radius);
    const [x, , z] = point3('PLUS');
    // The eyes sit about 0.3 above the base of the dome.
    expect(at([x, 0.3, z]).y).toBeLessThan(sphere.y - sphere.r);
  });

  it.each(['GOAL', 'OVERVIEW'] as const)('no partner sphere covers a dome in %s view', (view) => {
    for (const side of ['BLUE', 'RED'] as const) {
      const at = screen(view, side);
      const turn = side === 'BLUE' ? 1 : -1;
      const [px, py, pz] = PARTNER_SPHERE;
      const spots = {
        solo: [px * turn, py, pz * turn] as const,
        blue: teamPartnerSpot('BLUE', side),
        red: teamPartnerSpot('RED', side),
      };
      for (const [name, spot] of Object.entries(spots)) {
        const s = at(spot, PARTNER_RADIUS);
        for (const p of POSITIONS) {
          const [x, , z] = point3(p);
          const d = at([x, DOME_RADIUS / 2, z], DOME_RADIUS);
          expect(Math.hypot(s.x - d.x, s.y - d.y), `${name} on ${p}, ${side}`).toBeGreaterThan(
            s.r + d.r,
          );
        }
      }
    }
  });

  it.each([2.7, 16 / 9, 1])('fits all six domes and the sphere at aspect %f', (aspect) => {
    const cam = new THREE.PerspectiveCamera(CAMERA_FOV, aspect);
    for (const side of ['BLUE', 'RED'] as const) {
      for (const v of CAMERA_VIEWS.filter((x) => x !== 'BALL')) {
        const { position, target } = cameraPose(v, side, { aspect });
        cam.position.set(...position);
        cam.lookAt(...target);
        cam.updateMatrixWorld();
        const top = MAIN_SPHERE.position[1] + MAIN_SPHERE.radius;
        const seen = [...POSITIONS.map(point3), [0, top, 0] as const].map(([x, y, z]) =>
          new THREE.Vector3(x, y, z).project(cam),
        );
        for (const q of seen) expect(Math.max(Math.abs(q.x), Math.abs(q.y))).toBeLessThan(0.9);
        // The viewer's own end zone is at the top (ui-spec §7.2).
        const own = seen[POSITIONS.indexOf(side === 'BLUE' ? 'PLUS' : 'MINUS')]!;
        const other = seen[POSITIONS.indexOf(side === 'BLUE' ? 'MINUS' : 'PLUS')]!;
        expect(own.y).toBeGreaterThan(other.y);
      }
    }
  });

  it('ball cam sits behind the ball, looking toward the active side’s goal', () => {
    const { position, target } = cameraPose('BALL', 'BLUE', { ball: 'MINUS_I', active: 'BLUE' });
    const ball = point3('MINUS_I');
    const goal = point3('PLUS');
    const look = [target[0] - position[0], target[2] - position[2]];
    const want = [goal[0] - ball[0], goal[2] - ball[2]];
    expect(look[0]! * want[0]! + look[1]! * want[1]!).toBeGreaterThan(0);
  });
});

describe('WebGL detection', () => {
  it('is false in jsdom, so tests and old browsers get the 2D board', () => {
    expect(hasWebGL()).toBe(false);
  });
});
