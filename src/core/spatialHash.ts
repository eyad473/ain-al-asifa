/** Uniform grid of integer ids using linked lists in typed arrays. Rebuilt every tick for moving things. */
export class SpatialHash {
  private readonly heads: Int32Array;
  private readonly next: Int32Array;
  private readonly item: Int32Array;
  private used = 0;
  private readonly n: number;
  constructor(private readonly half: number, private readonly cell: number, capacity: number) {
    this.n = Math.ceil((half * 2) / cell);
    this.heads = new Int32Array(this.n * this.n).fill(-1);
    this.next = new Int32Array(capacity);
    this.item = new Int32Array(capacity);
  }
  private c(v: number): number {
    const i = Math.floor((v + this.half) / this.cell);
    return i < 0 ? 0 : i >= this.n ? this.n - 1 : i;
  }
  clear(): void { this.heads.fill(-1); this.used = 0; }
  insert(id: number, x: number, z: number, r = 0): void {
    const x0 = this.c(x - r), x1 = this.c(x + r), z0 = this.c(z - r), z1 = this.c(z + r);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (this.used >= this.item.length) return;
      const k = cz * this.n + cx, s = this.used++;
      this.item[s] = id;
      this.next[s] = this.heads[k]!;
      this.heads[k] = s;
    }
  }
  /** Writes ids whose cells overlap the query square into `out` (may repeat ids inserted with a radius) and returns the count. */
  query(x: number, z: number, r: number, out: Int32Array): number {
    const x0 = this.c(x - r), x1 = this.c(x + r), z0 = this.c(z - r), z1 = this.c(z + r);
    let n = 0;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      for (let s = this.heads[cz * this.n + cx]!; s >= 0; s = this.next[s]!) {
        if (n >= out.length) return n;
        out[n++] = this.item[s]!;
      }
    }
    return n;
  }
}
