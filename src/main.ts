import { WebGLRenderer } from 'three';
import { QUALITY, type QualityId } from './config/quality';
import { STEP } from './core/loop';
import { startMission } from './missions';
import type { MissionId } from './missions/types';
import { Stage } from './render/stage';
import { World } from './world/world';
import { Bot } from './debug/bot';
const q = new URLSearchParams(location.search);
const world = new World();
const r = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
document.body.style.margin = '0'; document.body.append(r.domElement);
const stage = new Stage(r, world, QUALITY[(q.get('q') ?? 'high') as QualityId]);
stage.resize(innerWidth, innerHeight);
let g = startMission(world, (q.get('m') ?? 'takeoff') as MissionId, 5, { drone: 'balanced', difficulty: 'normal', upgrades: new Set() });
let bot = new Bot(g.run);
stage.setLighting(g.run.def.tod);
const frame = (steps: number, useBot = true): void => {
  for (let i = 0; i < steps; i++) { if (useBot) bot.step(STEP); g.sim.step(STEP); g.run.step(STEP); }
  g.sim.events.drain((e) => { stage.effects.handle(e, g.sim); if (e.type === 'hurt') stage.onHurt(e.v); });
};
Object.assign(window, { dev: { stage, world, get g() { return g; }, frame, tick: (steps: number, b = true) => { for (let i = 0; i < steps; i += 4) { frame(4, b); (stage as never as { fast(a: unknown): void }).fast?.(0); } }, draw: (dt = 0.016) => { stage.render(g.sim, 1, dt); return { ...stage.stats }; }, mission: (id: MissionId) => { g = startMission(world, id, 5, { drone: 'balanced', difficulty: 'normal', upgrades: new Set() }); bot = new Bot(g.run); stage.reset(); stage.setLighting(g.run.def.tod); } } });
document.title = 'ready';
Object.assign((window as unknown as { dev: object }).dev, {
  look(x: number, y: number, z: number, yaw: number, pitch: number) { stage.rig.fixed = [x, world.ground(x, z) + y, z, yaw, pitch]; stage.render(g.sim, 1, 0.016); stage.render(g.sim, 1, 0.5); return { ...stage.stats }; },
  play(sec: number, b = true) { for (let i = 0; i < sec * 20; i++) { frame(3, b); (stage as unknown as { effects: { update(d: number): void } }).effects.update(0); } },
  free() { stage.rig.fixed = null; },
});
Object.assign((window as unknown as { dev: object }).dev, {
  /** Lines up one of each unit in front of a fixed camera. */
  parade(kinds: string[], dist = 9, yaw = 2.4) {
    const s = g.sim, p = s.player; for (const u of s.units) u.active = false;
    kinds.forEach((k, i) => { const u = s.spawn(k as never, -430 + i * dist, 470, yaw); u.x = u.px = -430 + i * dist; u.z = u.pz = 470; u.y = u.py = world.ground(u.x, u.z) + (k === 'drone' ? 2.5 : 0); u.yaw = u.pyaw = yaw; });
    p.x = p.px = -300; p.z = p.pz = 600; void p;
  },
  boom(i: number, src = 'missile') { const u = g.sim.units.filter((q) => q.active)[i]!; g.sim.kill(u, src as never, 0.4, -1); },
  /** Advances simulation and visuals together with small steps, drawing only the last frame. */
  run(sec: number, b = false) { const f = 1 / 30; for (let t = 0; t < sec; t += f) { frame(2, b); stage.render(g.sim, 1, f); } return { ...stage.stats }; },
});
