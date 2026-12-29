import type { Conditions } from '../entities/sim';

export type TimeOfDay = 'dawn' | 'noon' | 'sunset' | 'night' | 'storm';
/** How light and weather change what everyone can see, and how hard the wind pushes. */
export const CONDITIONS: Record<TimeOfDay, Conditions> = {
  dawn: { windX: 1.5, windZ: 0.8, gust: 0.3, sight: 0.92, dark: 0.25, storm: 0 },
  noon: { windX: 2.5, windZ: 1.5, gust: 0.4, sight: 1, dark: 0, storm: 0 },
  sunset: { windX: 3, windZ: -1.5, gust: 0.4, sight: 0.9, dark: 0.2, storm: 0 },
  night: { windX: 1.5, windZ: 2, gust: 0.3, sight: 0.5, dark: 1, storm: 0 },
  storm: { windX: 9, windZ: 4, gust: 1, sight: 0.36, dark: 0.35, storm: 1 },
};
