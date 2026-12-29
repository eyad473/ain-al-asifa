import { UNITS, type UnitKind, type UnitSpec } from '../config/units';

export type AiState = 'patrol' | 'suspicious' | 'search' | 'engage' | 'cover' | 'retreat';
export type Role = 'none' | 'pin' | 'flank' | 'cover';
export type Team = 'enemy' | 'friend' | 'neutral';

/** One reusable slot for any soldier, vehicle or destructible. Plain numbers only, so updates never allocate. */
export class Unit {
  kind: UnitKind = 'rifle';
  spec: UnitSpec = UNITS.rifle;
  team: Team = 'enemy';
  active = false;
  alive = false;
  /** Bumped on every spawn so views can tell a reused slot from the previous occupant. */
  serial = 0;
  tag = '';
  x = 0; y = 0; z = 0; yaw = 0; pitch = 0; roll = 0;
  px = 0; py = 0; pz = 0; pyaw = 0; ppitch = 0; proll = 0; pturret = 0; pgun = 0;
  vx = 0; vy = 0; vz = 0; speed = 0;
  /** Turret angles relative to the hull. */
  turret = 0; gun = 0;
  hp = 1; maxHp = 1;
  deadTime = 0;
  /** Direction of the killing blow, for wreck and fall physics. */
  hitX = 0; hitZ = 0;
  parent = -1; ox = 0; oy = 0; oz = 0;
  invulnerable = false;

  // Perception and mind
  state: AiState = 'patrol';
  stateTime = 0;
  aware = 0;
  sees = false;
  exposure = 0;
  knownX = 0; knownY = 0; knownZ = 0; knownAge = Infinity;
  thinkAt = 0;
  suppressed = 0;
  blinded = 0;
  squad = -1;
  role: Role = 'none';
  aggression = 1;
  camo = false;
  /** Convoy members keep driving and only return fire. */
  keepRoute = false;
  escaped = false;
  /** Attacks the defended structure in preference to the player. */
  siege = false;

  // Movement
  route: [number, number][] = [];
  routeIdx = 0;
  loopRoute = true;
  readonly path = new Float32Array(96);
  pathLen = 0; pathIdx = 0;
  goalX = 0; goalZ = 0; hasGoal = false; needPath = false;
  homeX = 0; homeZ = 0;
  stuckTime = 0; stuckX = 0; stuckZ = 0; stuckCount = 0; reverse = 0;
  crouch = 0;
  /** Seconds left in which movement should be a run. */
  hurry = 0;
  phase = 0;

  // Weapons
  burst = 0; burstsFired = 0; shotAt = 0; readyAt = 0;
  heavyAt = 0; tell = 0; heavyArmed = false;
  errX = 0; errY = 0; errZ = 0;
  smokeAt = 0; deployed = false;
  recoil = 0;
  /** Boss only: phase already announced. */
  phaseSeen = 0;

  // Player-side knowledge
  spotted = 0; seenOnce = false; scanned = 0;

  constructor(readonly id: number) {}

  reset(kind: UnitKind, team: Team, x: number, y: number, z: number, yaw: number, hpScale: number): void {
    const spec = UNITS[kind];
    this.kind = kind; this.spec = spec; this.team = team;
    this.active = true; this.alive = true; this.serial++;
    this.tag = '';
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; this.yaw = this.pyaw = yaw;
    this.pitch = this.ppitch = this.roll = this.proll = 0;
    this.vx = this.vy = this.vz = this.speed = 0;
    this.turret = this.pturret = this.gun = this.pgun = 0;
    this.hp = this.maxHp = spec.hp * hpScale;
    this.deadTime = 0; this.hitX = this.hitZ = 0;
    this.parent = -1; this.ox = this.oy = this.oz = 0; this.invulnerable = false;
    this.state = 'patrol'; this.stateTime = 0; this.aware = 0; this.sees = false; this.exposure = 0;
    this.knownX = x; this.knownY = y; this.knownZ = z; this.knownAge = Infinity;
    this.thinkAt = 0; this.suppressed = 0; this.blinded = 0; this.squad = -1; this.role = 'none'; this.aggression = 1;
    this.camo = false; this.keepRoute = false; this.escaped = false; this.siege = false;
    this.route = []; this.routeIdx = 0; this.loopRoute = true;
    this.pathLen = this.pathIdx = 0; this.hasGoal = this.needPath = false; this.goalX = x; this.goalZ = z;
    this.homeX = x; this.homeZ = z;
    this.stuckTime = 0; this.stuckX = x; this.stuckZ = z; this.stuckCount = 0; this.reverse = 0;
    this.crouch = 0; this.hurry = 0; this.phase = 0;
    this.burst = 0; this.burstsFired = 0; this.shotAt = 0; this.readyAt = 0; this.heavyAt = 0; this.tell = 0; this.heavyArmed = false;
    this.errX = this.errY = this.errZ = 0; this.smokeAt = 0; this.deployed = false; this.recoil = 0; this.phaseSeen = 0;
    this.spotted = 0; this.seenOnce = false; this.scanned = 0;
  }
  savePrev(): void {
    this.px = this.x; this.py = this.y; this.pz = this.z;
    this.pyaw = this.yaw; this.ppitch = this.pitch; this.proll = this.roll;
    this.pturret = this.turret; this.pgun = this.gun;
  }
  /** Height of the centre of mass above the origin. */
  get mid(): number { return this.kind === 'drone' ? 0 : this.spec.hy; }
}
