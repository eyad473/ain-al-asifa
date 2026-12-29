import type { TimeOfDay } from './conditions';

export interface Lighting {
  /** Sun (or moon) azimuth and elevation in radians. */
  az: number; el: number;
  sun: number; sunPower: number;
  sky: number; ground: number; ambient: number;
  zenith: number; horizon: number; glow: number;
  fog: number; fogGlow: number; fogDensity: number;
  clouds: number; cloudLit: number; cloudDark: number;
  stars: number; exposure: number; bloom: number;
  shadowTint: number; lamps: number;
}
export const LIGHTING: Record<TimeOfDay, Lighting> = {
  dawn: { az: 1.25, el: 0.24, sun: 0xffcfa2, sunPower: 3.9, sky: 0x9fb2cf, ground: 0x8a6c52, ambient: 1.15, zenith: 0x4a6f9e, horizon: 0xf0c9a2, glow: 0xffb070, fog: 0xd9bda3, fogGlow: 0xffcf9a, fogDensity: 0.0009, clouds: 0.5, cloudLit: 0xffe0c4, cloudDark: 0x9a8a98, stars: 0.05, exposure: 1.15, bloom: 0.5, shadowTint: 0x6f7fa8, lamps: 0.32 },
  noon: { az: 0.7, el: 0.98, sun: 0xfff0d6, sunPower: 4.6, sky: 0xaec8e6, ground: 0xa98a62, ambient: 1.25, zenith: 0x2f6db0, horizon: 0xcfd9da, glow: 0xfff0d0, fog: 0xb9c0c2, fogGlow: 0xfff1d2, fogDensity: 0.00058, clouds: 0.38, cloudLit: 0xffffff, cloudDark: 0xa9b3bf, stars: 0, exposure: 0.9, bloom: 0.35, shadowTint: 0x7d90b0, lamps: 0 },
  sunset: { az: -1.35, el: 0.15, sun: 0xffae70, sunPower: 4.8, sky: 0x8c9ccc, ground: 0x7d5a42, ambient: 1.35, zenith: 0x3c5a92, horizon: 0xf09a5c, glow: 0xff7a30, fog: 0xc9977a, fogGlow: 0xffa862, fogDensity: 0.00095, clouds: 0.62, cloudLit: 0xffb07a, cloudDark: 0x6d5670, stars: 0.06, exposure: 1.22, bloom: 0.6, shadowTint: 0x6a6a90, lamps: 0.55 },
  night: { az: 0.5, el: 0.72, sun: 0xb4c4e4, sunPower: 2.1, sky: 0x666e80, ground: 0x34313a, ambient: 1.45, zenith: 0x12141a, horizon: 0x31343b, glow: 0x3a4a70, fog: 0x23272f, fogGlow: 0x3a404c, fogDensity: 0.0011, clouds: 0.35, cloudLit: 0x4a4f5c, cloudDark: 0x171a20, stars: 1, exposure: 1.55, bloom: 0.8, shadowTint: 0x363a46, lamps: 1 },
  storm: { az: 0.9, el: 0.6, sun: 0xf0cfa4, sunPower: 1.9, sky: 0xc4a888, ground: 0x7d6248, ambient: 1.45, zenith: 0x9c7c58, horizon: 0xbd9a70, glow: 0xe6bf8c, fog: 0xb08e66, fogGlow: 0xd2ac7a, fogDensity: 0.0088, clouds: 0.9, cloudLit: 0xbd9a70, cloudDark: 0x8a6c4c, stars: 0, exposure: 1.02, bloom: 0.45, shadowTint: 0x7a6a58, lamps: 1 },
};
