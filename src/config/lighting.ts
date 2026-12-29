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
  sunset: { az: -1.35, el: 0.15, sun: 0xffae70, sunPower: 4.8, sky: 0x8c9ccc, ground: 0x7d5a42, ambient: 1.35, zenith: 0x3c5a92, horizon: 0xf09a5c, glow: 0xff7a30, fog: 0xc9977a, fogGlow: 0xffa862, fogDensity: 0.00095, clouds: 0.62, cloudLit: 0xffb07a, cloudDark: 0x6d5670, stars: 0.06, exposure: 1.22, bloom: 0.6, shadowTint: 0x5f6296, lamps: 0.55 },
  night: { az: 0.5, el: 0.72, sun: 0xb4c4e4, sunPower: 1.5, sky: 0x5a6680, ground: 0x2c2a30, ambient: 1.2, zenith: 0x0a1226, horizon: 0x27324c, glow: 0x3a4a70, fog: 0x1f283c, fogGlow: 0x33425f, fogDensity: 0.0011, clouds: 0.35, cloudLit: 0x3f4d6c, cloudDark: 0x141a2a, stars: 1, exposure: 1.55, bloom: 0.8, shadowTint: 0x2b3a60, lamps: 1 },
  storm: { az: 0.9, el: 0.6, sun: 0xe8a765, sunPower: 1.5, sky: 0xc08e5c, ground: 0x7a5534, ambient: 1.35, zenith: 0x9a6a3c, horizon: 0xb98450, glow: 0xe0a062, fog: 0xad7a49, fogGlow: 0xcf965a, fogDensity: 0.0088, clouds: 0.9, cloudLit: 0xb98450, cloudDark: 0x855b35, stars: 0, exposure: 0.92, bloom: 0.45, shadowTint: 0x7a6048, lamps: 1 },
};
