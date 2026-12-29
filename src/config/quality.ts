export type QualityId = 'low' | 'medium' | 'high';
export interface Quality {
  id: QualityId; name: string;
  /** Upper bound on device pixel ratio, and the floor the live scaler may reach. */
  maxDpr: number; minScale: number;
  shadow: number; cascades: number; shadowRange: number;
  msaa: number; bloom: boolean; particles: number; lights: number;
  plants: number; plantRange: number; lodNear: number; terrainLod: number; hrtf: boolean; env: boolean;
}
export const QUALITY: Record<QualityId, Quality> = {
  low: { id: 'low', name: 'منخفضة', maxDpr: 1.25, minScale: 0.55, shadow: 1024, cascades: 1, shadowRange: 90, msaa: 0, bloom: true, particles: 700, lights: 1, plants: 0.35, plantRange: 130, lodNear: 45, terrainLod: 0.6, hrtf: false, env: false },
  medium: { id: 'medium', name: 'متوسطة', maxDpr: 1.6, minScale: 0.6, shadow: 2048, cascades: 1, shadowRange: 130, msaa: 2, bloom: true, particles: 1300, lights: 2, plants: 0.65, plantRange: 190, lodNear: 80, terrainLod: 1, hrtf: false, env: true },
  high: { id: 'high', name: 'عالية', maxDpr: 2, minScale: 0.7, shadow: 2048, cascades: 3, shadowRange: 420, msaa: 4, bloom: true, particles: 2200, lights: 4, plants: 1, plantRange: 260, lodNear: 130, terrainLod: 1.6, hrtf: true, env: true },
};
