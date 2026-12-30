import { describe, expect, it } from 'vitest';
import { NativeApp, type UpdateState } from '../src/game/native';

const rig = () => {
  const calls: string[] = [];
  const host: { AndroidApp: { version(): string; check(): void; install(): void }; appEvent?: (s: UpdateState, t: string) => void } = { AndroidApp: { version: () => '1.1.0', check: () => { calls.push('check'); }, install: () => { calls.push('install'); } } };
  return { calls, host, app: NativeApp.find(host)! };
};
describe('android updater state', () => {
  it('is absent in a browser', () => expect(NativeApp.find({})).toBeNull());
  it('goes from check to install and ignores presses while busy', () => {
    const { calls, host, app } = rig();
    app.install(); expect(calls).toEqual([]);
    app.check(); app.check(); expect(calls).toEqual(['check']);
    host.appEvent!('available', '1.2.0'); expect(app.pending).toBe(true); expect(app.status).toContain('1.2.0');
    app.install(); host.appEvent!('downloading', '40'); expect(app.status).toContain('40%');
    app.install(); expect(calls).toEqual(['check', 'install']);
    host.appEvent!('failed', ''); expect(app.pending).toBe(true); app.install(); expect(calls.length).toBe(3);
  });
  it('offers nothing when current or offline', () => {
    const { host, app } = rig();
    for (const s of ['latest', 'offline'] as const) { app.check(); host.appEvent!(s, ''); expect(app.pending).toBe(false); expect(app.status).not.toBe(''); }
  });
});
