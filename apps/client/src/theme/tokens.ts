import type { CardKind } from '@qa/engine';

/** Design tokens from ui-spec §2. The same values are CSS variables in tokens.css. */
export const colors = {
  bgDeep: '#05071A',
  bgBase: '#0B0E1F',
  surfacePanel: '#1C2038',
  surfaceRaised: '#141729',
  strokeSubtle: 'rgba(236, 238, 246, .12)',
  accentCyan: '#ECEEF6',
  accentGold: '#FFD166',
  accentPurple: '#B48CFF',
  // The 3D fog cloud adds its points together, so a shared Team fog needs a deep purple.
  accentPurpleDeep: '#5A2DB8',
  accentGreen: '#3EE69A',
  teamBlue: '#3D8CFF',
  teamBlueSoft: '#8DB8FF',
  teamRed: '#FF4646',
  teamRedSoft: '#FF8C8C',
  textPrimary: '#ECEEF6',
  textMuted: '#A3A9C2',
} as const;

/** ui-spec §2.2: one colour per gate family, so X, Y and Z match; the letter tells them apart. */
export const gateColors: Readonly<Record<CardKind, string>> = {
  H: '#A98BF5',
  X: '#F0B84A',
  Y: '#F0B84A',
  Z: '#F0B84A',
  S: '#3CC4B0',
  SX: '#8CD05A',
  I: '#A3ADC8',
  MEASURE: '#5FB8E8',
  CNOT: '#F07DB4',
};

export const fonts = {
  display: "'Fraunces Variable', Georgia, serif",
  body: "'IBM Plex Sans', system-ui, sans-serif",
  ket: "'IBM Plex Mono', ui-monospace, monospace",
} as const;

export const space = [4, 8, 12, 16, 24, 32] as const;

/** Glow is reserved for the active player, selected card, primary buttons, main panel. */
export const glow = (hex: string): string => `0 0 24px ${hex}80`;
