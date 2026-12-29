import type { App } from '../game/app';
import type { UnitKind } from '../config/units';
import type { MissionId } from '../missions/types';
import { UPGRADES } from '../config/upgrades';
import { STEP } from '../core/loop';
import { Bot } from './bot';

/** Test hooks. Loaded only in development and in the end-to-end build. */
export function expose(app: App): void {
  const api = {
    app,
    unlockAll(): void { for (const id of ['takeoff', 'convoy', 'nighthunt', 'umbrella', 'stormeye', 'raid', 'citadel'] as const) app.store.data.missions[id] ??= { won: true, stars: 2, score: 3000, time: 250, wave: 0, plays: 1, difficulty: 'normal' }; app.store.write(); },
    bot(on = true): void { const s = app.session!; if (on) { const b = new Bot(s.run); s.pilot = (dt) => b.step(dt); } else s.pilot = null; },
    upgrades: () => UPGRADES.map((u) => u.id),
    /** Fast-forwards the mission, then draws `settle` seconds normally so effects catch up. */
    skip(sec: number, settle = 0.6): string { const s = app.session!; for (let t = 0; t < sec && s.run.outcome === 'running'; t += 0.1) { s.skip(0.1); s.sim.events.clear(); } api.run(settle); return s.run.outcome; },
    run(sec: number, fps = 30): void { const keep = app.auto, st = app.stage, scale = st.scale, sh = st.shadowsOn; app.auto = false;
      // Software GL is slow: only the last frame is drawn at full size.
      st.setScale(0.2); st.shadowsOn = false; for (let t = 1 / fps; t < sec; t += 1 / fps) app.frame(1 / fps); st.setScale(scale); st.shadowsOn = sh; (app as unknown as { dirty: boolean }).dirty = true; app.frame(1 / fps); app.auto = keep; },
    /** Freezes the loop so a screenshot shows exactly the last frame drawn. */
    hold(on = true): void { app.auto = !on; },
    look(x: number, y: number, z: number, yaw: number, pitch: number): void { app.stage.rig.fixed = [x, app.world.ground(x, z) + y, z, yaw, pitch]; },
    spawn(kind: UnitKind, x: number, z: number, yaw = 0): number { return app.session!.sim.spawn(kind, x, z, yaw).id; },
    kill(id: number): void { const s = app.session!.sim; s.kill(s.units[id]!, 'missile', 0.4, -1); },
    win(): void { const r = app.session!.run as unknown as { win(): void }; r.win(); }, lose(): void { app.session!.run.lose('أُسقط الدرون'); },
    start(id: MissionId): void { app.play(id); }, step: STEP,
    /** Distinct geometries the stage holds; the GPU uploads each the first time it is drawn. */
    owned(): number { const seen = new Set<unknown>(); app.stage.scene.traverse((o) => { const g = (o as { geometry?: unknown }).geometry; if (g) seen.add(g); }); return seen.size + 1; },
    stats: () => ({ ...app.stage.stats, mode: app.mode, ...app.renderer.info.memory, programs: app.renderer.info.programs?.length ?? 0 }),
  };
  Object.assign(window, { dev: api });
}
