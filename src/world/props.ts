/** Static props: collision size and gameplay flags. Geometry lives in models/. */
export type PropKind =
  | 'hangar' | 'bunker' | 'tower' | 'container' | 'tent' | 'barrier' | 'sandbags' | 'pole' | 'berm' | 'crate' | 'net' | 'gate' | 'mast' | 'barracks';
export interface PropSpec { hx: number; hy: number; hz: number; solid: boolean; cover: boolean }
export const PROPS: Record<PropKind, PropSpec> = {
  hangar: { hx: 13, hy: 5.2, hz: 16, solid: true, cover: true },
  bunker: { hx: 6, hy: 1.9, hz: 4.5, solid: true, cover: true },
  tower: { hx: 2, hy: 6, hz: 2, solid: true, cover: false },
  container: { hx: 1.25, hy: 1.3, hz: 3.05, solid: true, cover: true },
  tent: { hx: 3, hy: 1.7, hz: 5, solid: true, cover: true },
  barrier: { hx: 3, hy: 1.6, hz: 0.45, solid: true, cover: true },
  sandbags: { hx: 2.2, hy: 0.6, hz: 0.6, solid: true, cover: true },
  pole: { hx: 0.18, hy: 4.5, hz: 0.18, solid: true, cover: false },
  berm: { hx: 5, hy: 1.1, hz: 1.8, solid: true, cover: true },
  crate: { hx: 1.1, hy: 0.95, hz: 1.1, solid: true, cover: true },
  net: { hx: 5.2, hy: 2.1, hz: 5.2, solid: false, cover: false },
  gate: { hx: 1.1, hy: 2.6, hz: 1.1, solid: true, cover: true },
  mast: { hx: 0.7, hy: 9, hz: 0.7, solid: true, cover: false },
  barracks: { hx: 4.2, hy: 2.2, hz: 9, solid: true, cover: true },
};
export interface Prop {
  kind: PropKind; x: number; y: number; z: number; yaw: number;
  hx: number; hy: number; hz: number; cos: number; sin: number; variant: number;
}
