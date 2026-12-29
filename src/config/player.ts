export type DroneId = 'light' | 'balanced' | 'heavy';
export interface DroneSpec {
  id: DroneId; name: string; desc: string;
  hp: number; speed: number; accel: number; missiles: number; flares: number; clusters: number; size: number; tilt: number;
}
export const DRONES: Record<DroneId, DroneSpec> = {
  light: { id: 'light', name: 'الصقر', desc: 'سريع ورشيق. درع رقيق وصاروخان فقط.', hp: 72, speed: 39, accel: 40, missiles: 2, flares: 4, clusters: 1, size: 0.82, tilt: 1.25 },
  balanced: { id: 'balanced', name: 'الشاهين', desc: 'توازن بين السرعة والدرع والتسليح.', hp: 100, speed: 32, accel: 30, missiles: 4, flares: 3, clusters: 1, size: 1, tilt: 1 },
  heavy: { id: 'heavy', name: 'العُقاب', desc: 'درع سميك وستة صواريخ وقذيفتان عنقوديتان، لكنه بطيء.', hp: 150, speed: 26, accel: 21, missiles: 6, flares: 3, clusters: 2, size: 1.2, tilt: 0.75 },
};

export const FLIGHT = {
  drag: 1.35, climbSpeed: 17, climbAccel: 30, minClearance: 1.1, ceiling: 150,
  boostSpeed: 2.05, boostTime: 0.55, boostCooldown: 3.2, boostAccel: 110,
  windInfluence: 0.35, maxTilt: 0.5, tiltPerAccel: 0.016, tiltRate: 6.5,
  pitchMin: -1.35, pitchMax: 0.9, radius: 0.85,
  crashSpeed: 9, crashDamage: 1.7, bounce: 0.45, crashCooldown: 0.35,
  edgeWarn: 640, edgeHard: 700, edgePush: 60,
  gunDrop: 0.35,
  invulnAfterSpawn: 2.5,
};

export type DifficultyId = 'easy' | 'normal' | 'hard' | 'real';
export interface Difficulty {
  id: DifficultyId; name: string; desc: string;
  damage: number; accuracy: number; hp: number; attackers: number; reaction: number; score: number; markers: boolean;
}
export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  easy: { id: 'easy', name: 'سهل', desc: 'ضرر أقل وردود فعل أبطأ.', damage: 0.55, accuracy: 0.6, hp: 0.85, attackers: 3, reaction: 0.7, score: 0.8, markers: true },
  normal: { id: 'normal', name: 'متوسط', desc: 'التجربة المقصودة.', damage: 1, accuracy: 1, hp: 1, attackers: 4, reaction: 1, score: 1, markers: true },
  hard: { id: 'hard', name: 'صعب', desc: 'أعداء أدق ويهاجم عدد أكبر معًا.', damage: 1.35, accuracy: 1.3, hp: 1.12, attackers: 6, reaction: 1.3, score: 1.4, markers: true },
  real: { id: 'real', name: 'واقعي', desc: 'لا علامات على الأهداف، والضرر مضاعف.', damage: 2, accuracy: 1.4, hp: 1.1, attackers: 6, reaction: 1.5, score: 1.8, markers: false },
};
