export const GRAVITY = 9.8;

export const CANNON = {
  damage: 7, interval: 1 / 13, speed: 330, life: 1.25, spread: 0.0045,
  heatPerShot: 0.021, coolRate: 0.34, coolDelay: 0.25, overheatPenalty: 1.7, killCool: 0.45,
  /** Radius within which a round intercepts a hostile missile. */
  interceptRadius: 2.4,
};

export const MISSILE = {
  damage: 185, splash: 5.5, splashDamage: 55, launchSpeed: 28, speed: 92, accel: 85, turn: 2.7, life: 6.5,
  lockTime: 1.05, lockCone: 0.16, touchLockCone: 0.24, lockRange: 340, reload: 5.8, cooldown: 0.35, splitDamage: 60,
  lockGrace: 0.25, stickyGrace: 1.8,
};

export const CLUSTER = { bomblets: 14, damage: 58, radius: 6.5, spread: 13, cooldown: 15, fallSpeed: 34, seekRadius: 16, seekSpeed: 9 };

export const FLARES = { life: 3.4, cooldown: 1.2, reload: 11, radius: 70, decoyChance: 0.92, blindRadius: 85, blindTime: 4.5, perUse: 6 };

/** Hostile weapons. `speed` in m/s, `spread0` is the initial aim error in radians, `spread1` the settled error. */
export const ENEMY = {
  rifle: { damage: 1.5, speed: 210, burst: 4, gap: 0.12, pause: 1.9, range: 115, spread0: 0.075, spread1: 0.02 },
  mg: { damage: 2.3, speed: 230, burst: 9, gap: 0.095, pause: 2.1, range: 170, spread0: 0.065, spread1: 0.016 },
  flak: { damage: 2, speed: 260, burst: 20, gap: 0.06, pause: 3.1, range: 235, spread0: 0.06, spread1: 0.017 },
  droneGun: { damage: 1.9, speed: 210, burst: 5, gap: 0.1, pause: 1.5, range: 95, spread0: 0.06, spread1: 0.022 },
  bossGun: { damage: 1.9, speed: 240, burst: 18, gap: 0.08, pause: 3.6, range: 250, spread0: 0.055, spread1: 0.026 },
  shell: { damage: 34, speed: 105, splash: 7, pause: 4.8, range: 230, spread: 0.012, tell: 0.75 },
  rocket: { damage: 24, speed: 58, splash: 5, pause: 6.5, range: 165, turn: 0.55, tell: 1.35, life: 4 },
  sam: { damage: 32, speed: 66, splash: 6, pause: 10, range: 330, turn: 1.45, tell: 1.6, life: 8.5 },
  hitForgiveness: 0.85,
};

export const AI = {
  thinkInterval: 0.2,
  frontCone: Math.cos((65 * Math.PI) / 180),
  suspicion: 0.35,
  gain: 1.5, decay: 0.13,
  hearBase: 40, hearSpeed: 2.6, hearFire: 130,
  exposureTime: 6.5, exposureDecay: 0.5,
  forgetAfter: 9, searchTime: 14,
  suppressedTime: 2.6, retreatHp: 0.28, coverHp: 0.55,
  warnRadius: 110,
  firstBurstError: 0.085,
  smokeTime: 7, smokeCooldown: 24, smokeRadius: 13,
  repairRadius: 28, repairRate: 0.022,
  deployHp: 0.6, deployCount: 3,
  stuckTime: 2.2, stuckDistance: 1.1,
  pathsPerTick: 2,
};
