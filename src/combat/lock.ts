import { MISSILE } from '../config/combat';

export interface LockCandidate { id: number; angle: number; dist: number; visible: boolean }

/** Missile lock: hold a target inside the cone; progress decays gradually when it leaves. */
export class LockTracker {
  target = -1;
  progress = 0;
  second = -1;
  secondProgress = 0;
  private lostFor = 0;
  get locked(): boolean { return this.target >= 0 && this.progress >= 1; }
  get secondLocked(): boolean { return this.second >= 0 && this.secondProgress >= 1; }
  reset(): void { this.target = this.second = -1; this.progress = this.secondProgress = this.lostFor = 0; }

  /** `list` holds candidates already filtered by range and cone. Returns true on the tick the primary lock completes. */
  update(list: readonly LockCandidate[], count: number, dt: number, sticky: boolean, dual: boolean): boolean {
    let best = -1, bestScore = Infinity, held = false, next = -1, nextScore = Infinity;
    for (let i = 0; i < count; i++) {
      const c = list[i]!;
      if (!c.visible) continue;
      if (c.id === this.target) held = true;
      const score = c.angle * (c.id === this.target ? 0.45 : 1) + c.dist * 0.00012;
      if (score < bestScore) { next = best; nextScore = bestScore; best = c.id; bestScore = score; }
      else if (score < nextScore) { next = c.id; nextScore = score; }
    }
    const was = this.locked;
    if (this.target >= 0 && !held) {
      this.lostFor += dt;
      if (this.lostFor > (sticky && was ? MISSILE.stickyGrace : MISSILE.lockGrace)) { this.target = -1; this.progress = 0; }
    } else this.lostFor = 0;
    if (best >= 0 && (this.target < 0 || (held && best !== this.target))) {
      this.target = best; this.progress = 0; this.lostFor = 0;
    }
    if (this.target >= 0 && this.lostFor === 0) this.progress = Math.min(1, this.progress + dt / MISSILE.lockTime);
    if (dual) {
      const other = best === this.target ? next : best;
      if (other !== this.second) { this.second = other; this.secondProgress = 0; }
      if (this.second >= 0) this.secondProgress = Math.min(1, this.secondProgress + dt / MISSILE.lockTime);
    } else this.second = -1;
    return !was && this.locked;
  }
}
