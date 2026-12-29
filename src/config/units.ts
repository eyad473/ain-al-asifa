export type UnitKind =
  | 'tank' | 'apc' | 'aa' | 'truck' | 'rifle' | 'rocket' | 'drone'
  | 'fuel' | 'radar' | 'relay' | 'boss' | 'pod' | 'target';

export interface UnitSpec {
  name: string;
  hp: number;
  /** Half extents of the hit volume. */
  hx: number; hy: number; hz: number;
  speed: number; accel: number; turn: number;
  turretTurn: number;
  /** Cannon damage multipliers by struck side. */
  front: number; side: number; rear: number;
  /** Missile multiplier from behind. */
  missileRear: number;
  view: number;
  score: number;
  /** Radius and damage of the secondary blast on death. */
  blast: number; blastDamage: number;
}

const S = (s: Partial<UnitSpec> & Pick<UnitSpec, 'name' | 'hp' | 'hx' | 'hy' | 'hz'>): UnitSpec => ({
  speed: 0, accel: 0, turn: 0, turretTurn: 0, front: 1, side: 1, rear: 1, missileRear: 1, view: 0, score: 0, blast: 0, blastDamage: 0, ...s,
});

export const UNITS: Record<UnitKind, UnitSpec> = {
  tank: S({ name: 'دبابة', hp: 430, hx: 1.9, hy: 1.35, hz: 3.6, speed: 7.5, accel: 3, turn: 0.55, turretTurn: 0.75, front: 0.12, side: 0.25, rear: 0.85, missileRear: 1.8, view: 210, score: 300, blast: 9, blastDamage: 60 }),
  apc: S({ name: 'مدرعة', hp: 220, hx: 1.5, hy: 1.35, hz: 3.4, speed: 13, accel: 5, turn: 0.9, turretTurn: 1.7, front: 0.5, side: 0.75, rear: 1, missileRear: 1.3, view: 220, score: 180, blast: 7, blastDamage: 45 }),
  aa: S({ name: 'مضاد جوي', hp: 290, hx: 1.8, hy: 1.7, hz: 3.4, speed: 9, accel: 3, turn: 0.7, turretTurn: 1.5, front: 0.4, side: 0.65, rear: 1, missileRear: 1.4, view: 310, score: 350, blast: 9, blastDamage: 60 }),
  truck: S({ name: 'شاحنة إمداد', hp: 120, hx: 1.35, hy: 1.6, hz: 3.6, speed: 11, accel: 4, turn: 0.8, view: 130, score: 200, blast: 13, blastDamage: 130 }),
  rifle: S({ name: 'جندي بندقية', hp: 20, hx: 0.4, hy: 0.9, hz: 0.4, speed: 4.6, accel: 14, turn: 6, turretTurn: 5, view: 150, score: 40 }),
  rocket: S({ name: 'جندي صاروخ', hp: 20, hx: 0.4, hy: 0.9, hz: 0.4, speed: 4, accel: 12, turn: 5, turretTurn: 4, view: 190, score: 70 }),
  drone: S({ name: 'درون معادٍ', hp: 36, hx: 0.9, hy: 0.45, hz: 0.9, speed: 25, accel: 22, turn: 3, turretTurn: 4, view: 270, score: 150 }),
  fuel: S({ name: 'خزان وقود', hp: 60, hx: 3.1, hy: 2.7, hz: 3.1, score: 60, blast: 18, blastDamage: 190 }),
  radar: S({ name: 'رادار القيادة', hp: 380, hx: 3.4, hy: 4.8, hz: 3.4, front: 0.35, side: 0.35, rear: 0.35, score: 600, blast: 12, blastDamage: 90 }),
  relay: S({ name: 'محطة الترحيل', hp: 900, hx: 3.2, hy: 5, hz: 3.2 }),
  boss: S({ name: 'المنصة «ليفياثان»', hp: 820, hx: 6.4, hy: 3.4, hz: 10.5, speed: 3.2, accel: 1, turn: 0.16, turretTurn: 0.5, front: 0.22, side: 0.3, rear: 0.5, missileRear: 1.25, view: 420, score: 2500, blast: 28, blastDamage: 120 }),
  pod: S({ name: 'نقطة ضعف', hp: 250, hx: 1.7, hy: 1.5, hz: 1.7, front: 0.55, side: 0.55, rear: 0.55, score: 400, blast: 6, blastDamage: 0 }),
  target: S({ name: 'هدف تدريب', hp: 30, hx: 1.3, hy: 1.5, hz: 1.3, score: 20 }),
};

export const isInfantry = (k: UnitKind): boolean => k === 'rifle' || k === 'rocket';
export const isGroundVehicle = (k: UnitKind): boolean => k === 'tank' || k === 'apc' || k === 'aa' || k === 'truck';
export const isStatic = (k: UnitKind): boolean => k === 'fuel' || k === 'radar' || k === 'relay' || k === 'target' || k === 'pod';
export const MAX_UNITS = 110;
export const WRECK_LIFETIME = 90;
export const CORPSE_LIFETIME = 7;
