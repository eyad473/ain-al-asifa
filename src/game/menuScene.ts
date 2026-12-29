import { BASE } from '../config/worldmap';
import { CONDITIONS } from '../config/conditions';
import { DRONES, type DroneId } from '../config/player';
import { Sim } from '../entities/sim';
import type { Stage } from '../render/stage';
import type { World } from '../world/world';

/** Camera sits up-sun so the airframe is lit, with the base beyond it. */
const ANGLE = -1.12;
const HOVER = { x: BASE.x - 225, z: BASE.z + 112, agl: 10 };
/** The living backdrop: a drone hovering over the approach road while patrols circle the base. */
export class MenuScene {
  readonly sim: Sim;
  hangar = false;
  private t = 0; private y: number; private turn = ANGLE;
  constructor(world: World, drone: DroneId) {
    this.sim = new Sim({ world, seed: 3, drone: DRONES[drone], conditions: { ...CONDITIONS.sunset, windX: 0.6, windZ: -0.4 } });
    this.y = world.ground(HOVER.x, HOVER.z) + HOVER.agl;
    const patrol: [number, number][] = [[BASE.x, BASE.z + 165], [215, 30], [185, 120], [215, 30]], inner: [number, number][] = [[BASE.x - 100, BASE.z], [BASE.x + 50, BASE.z], [BASE.x, BASE.z + 90]];
    ([['apc', 0, 60, patrol], ['truck', 0, 78, patrol], ['tank', -20, 40, inner], ['aa', -50, -10, inner], ['rifle', 10, 70, inner], ['rifle', 14, 74, inner]] as const).forEach(([k, x, z, route], i) => {
      // Permanently dazzled, so the show stays peaceful.
      const u = this.sim.spawn(k, BASE.x + x, BASE.z + z, 0); u.blinded = Infinity; u.squad = i < 2 ? 1 : 2 + i; u.route = route.map((p) => [...p] as [number, number]);
    });
  }
  setDrone(id: DroneId): void { const p = this.sim.player; p.reset(DRONES[id], p.upgrades, HOVER.x, this.y, HOVER.z, 0); }
  step(dt: number): void {
    this.sim.step(dt); this.sim.events.clear(); this.t += dt;
    const p = this.sim.player, bob = Math.sin(this.t * 0.9) * 0.12;
    p.x = HOVER.x + Math.sin(this.t * 0.37) * 0.15; p.z = HOVER.z; p.y = this.y + bob; p.vx = p.vy = p.vz = 0; p.yaw = ANGLE - 2.25 + Math.sin(this.t * 0.21) * 0.12; p.pitch = -0.25; p.clusters = 0;
  }
  frame(stage: Stage, dt: number, still: boolean): void {
    const wide = innerWidth > innerHeight, r = this.hangar ? (wide ? 2.9 : 4.2) : wide ? 4.1 : 5.6, size = this.sim.player.spec.size;
    this.turn += still ? 0 : dt * (this.hangar ? 0.22 : 0.012); if (!this.hangar) this.turn = ANGLE + Math.sin(this.t * 0.07) * (still ? 0 : 0.09);
    // The subject sits left of centre in landscape and above it in portrait, clear of the menu column.
    // Look past the drone so it sits left of centre in landscape and above centre in portrait, clear of the panels.
    const a = this.turn, c = HOVER, side = wide ? (this.hangar ? 0.5 : 0.4) : 0, lift = this.hangar ? 1.3 : 0.34, pitch = this.hangar ? (wide ? -0.62 : -0.62) : wide ? -0.13 : -0.3;
    stage.rig.fixed = [c.x + Math.sin(a) * r * size, this.y + lift * size, c.z + Math.cos(a) * r * size, a - side, pitch];
  }
}
