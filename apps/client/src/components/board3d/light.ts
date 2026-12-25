import * as THREE from 'three';
import { litColor } from '../../theme/state-colors';

/**
 * A colour of the 3D scene, as soft as the characters drawn in SVG (litColor). `strength` above 1
 * shines and gets a glow (glow.tsx).
 */
export function light(hex: string, strength = 1): THREE.Color {
  return new THREE.Color(litColor(hex)).multiplyScalar(strength);
}

export const RIM = '#598CFF';
export const GRID = '#8CA6D9';
