/** Hand-placed geography. North is -Z, east is +X. Units are metres, origin at the map centre. */
export const MAP = { size: 1536, half: 768, cell: 3, seed: 7341, navCell: 8 };

export const BASE = { x: 260, z: -260, hx: 150, hz: 120 };
export const SITES = {
  base: { x: 260, z: -260, r: 190 },
  relay: { x: -300, z: 230, r: 48 },
  range: { x: -400, z: 440, r: 60 },
  samA: { x: -150, z: -370, r: 30 },
  samB: { x: -430, z: -150, r: 30 },
  samC: { x: 420, z: 110, r: 30 },
  samD: { x: 30, z: 380, r: 30 },
  depot: { x: -30, z: 60, r: 42 },
  camp: { x: 330, z: 420, r: 40 },
} as const;
export type SiteId = keyof typeof SITES;

/** Flat-topped rock: centre, radius, height. */
export const MESAS: readonly [number, number, number, number][] = [
  [-570, -480, 95, 58], [-300, -590, 70, 44], [40, -110, 48, 34], [560, -20, 62, 50], [-590, 90, 62, 42],
  [270, 140, 34, 26], [590, 260, 82, 54], [-160, 330, 42, 30], [470, 590, 95, 52], [-560, 610, 80, 46],
  [-120, -170, 34, 24], [-230, 100, 30, 20], [130, 560, 48, 36], [40, -560, 66, 40],
];
export const WADI: readonly [number, number][] = [
  [-800, -70], [-600, -20], [-480, -40], [-340, 20], [-200, 10], [-90, 160], [60, 200], [210, 230], [350, 300], [520, 430], [800, 480],
];
export const WADI_WIDTH = 24;
export const WADI_DEPTH = 15;

export const ROADS: Record<'west' | 'south' | 'relay' | 'east' | 'range', readonly [number, number][]> = {
  west: [[110, -260], [20, -245], [-120, -230], [-260, -260], [-430, -290], [-600, -300], [-768, -310]],
  south: [[260, -140], [258, -60], [215, 30], [185, 120], [170, 220], [120, 330], [60, 440], [10, 560], [-20, 680], [-30, 768]],
  relay: [[-300, 230], [-330, 130], [-345, 20], [-330, -90], [-280, -190], [-260, -260]],
  east: [[260, -140], [330, -70], [420, 0], [420, 110]],
  range: [[-300, 230], [-350, 330], [-400, 440], [-420, 600], [-400, 768]],
};
export const ROAD_WIDTH = 5;
