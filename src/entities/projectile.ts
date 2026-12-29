export type ProjectileKind = 'round' | 'bullet' | 'flak' | 'shell' | 'missile' | 'mini' | 'rocket' | 'sam' | 'bomblet';

export class Projectile {
  active = false;
  kind: ProjectileKind = 'round';
  /** True when fired by the player or allies. */
  friendly = false;
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0;
  vx = 0; vy = 0; vz = 0;
  life = 0; age = 0;
  damage = 0;
  owner = -1;
  /** Unit id, -2 for the player, -1 for none. */
  target = -1;
  tx = 0; ty = 0; tz = 0;
  /** Index of the flare this missile is chasing, or -1. */
  decoy = -1;
  decoyRolled = -1;
  lost = false;
  serial = 0;
  whizzed = false;
  weak = false;
}

export class Flare {
  active = false;
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0;
  vx = 0; vy = 0; vz = 0;
  life = 0;
}

export class SmokeCloud { active = false; x = 0; y = 0; z = 0; r = 0; life = 0 }

export const MAX_PROJECTILES = 420;
export const MAX_FLARES = 36;
export const MAX_SMOKE = 14;
