/** Everything the simulation tells the presentation layer. */
export type SimEventType =
  | 'shot' | 'impact' | 'explosion' | 'launch' | 'flare' | 'cluster' | 'smoke' | 'kill' | 'hit' | 'hurt' | 'bump'
  | 'boost' | 'overheat' | 'empty' | 'reload' | 'locked' | 'incoming' | 'lost-track' | 'telegraph' | 'alert' | 'whiz'
  | 'say' | 'stage' | 'objective' | 'checkpoint' | 'won' | 'lost' | 'phase' | 'pulse' | 'slowmo' | 'shield' | 'deploy' | 'wave';

export interface SimEvent {
  type: SimEventType;
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  /** Magnitude: damage, blast size, count. */
  v: number;
  /** Related unit id, or -1. */
  id: number;
  tag: string;
}

/** Fixed ring of reusable events: the hot loop never allocates. */
export class EventQueue {
  private readonly ring: SimEvent[] = [];
  private head = 0;
  private count = 0;
  dropped = 0;
  constructor(private readonly capacity = 512) {
    for (let i = 0; i < capacity; i++) {
      this.ring.push({ type: 'shot', x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, v: 0, id: -1, tag: '' });
    }
  }
  emit(type: SimEventType, x = 0, y = 0, z = 0, v = 0, tag = '', id = -1, dx = 0, dy = 0, dz = 0): void {
    if (this.count === this.capacity) { this.head = (this.head + 1) % this.capacity; this.count--; this.dropped++; }
    const e = this.ring[(this.head + this.count) % this.capacity]!;
    e.type = type; e.x = x; e.y = y; e.z = z; e.v = v; e.tag = tag; e.id = id; e.dx = dx; e.dy = dy; e.dz = dz;
    this.count++;
  }
  drain(fn: (e: SimEvent) => void): void {
    while (this.count > 0) {
      const e = this.ring[this.head]!;
      this.head = (this.head + 1) % this.capacity;
      this.count--;
      fn(e);
    }
  }
  clear(): void { this.count = 0; }
}
