import type { QualityId } from './quality';

export type Action = 'forward' | 'back' | 'left' | 'right' | 'up' | 'down' | 'boost' | 'fire' | 'missile' | 'cluster' | 'flares' | 'thermal' | 'camera' | 'missileCam' | 'pause';
export const ACTIONS: readonly { id: Action; name: string }[] = [
  { id: 'forward', name: 'للأمام' }, { id: 'back', name: 'للخلف' }, { id: 'left', name: 'لليسار' }, { id: 'right', name: 'لليمين' },
  { id: 'up', name: 'صعود' }, { id: 'down', name: 'هبوط' }, { id: 'boost', name: 'دفعة سريعة' },
  { id: 'fire', name: 'المدفع' }, { id: 'missile', name: 'صاروخ' }, { id: 'cluster', name: 'قذيفة عنقودية' }, { id: 'flares', name: 'شعلات' },
  { id: 'thermal', name: 'الكاميرا الحرارية' }, { id: 'camera', name: 'تبديل المنظور' }, { id: 'missileCam', name: 'كاميرا الصاروخ' }, { id: 'pause', name: 'إيقاف مؤقت' },
];
/** KeyboardEvent.code values, plus Mouse0..Mouse4. */
export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', up: 'Space', down: 'ControlLeft', boost: 'ShiftLeft',
  fire: 'Mouse0', missile: 'Mouse2', cluster: 'KeyF', flares: 'KeyG', thermal: 'KeyT', camera: 'KeyC', missileCam: 'KeyV', pause: 'Escape',
};

export type TouchButton = 'fire' | 'missile' | 'cluster' | 'flares' | 'boost' | 'up' | 'down' | 'thermal' | 'camera';
/** Distance in px from the bottom corner to the button centre. `side` 0 is the firing hand, 1 the stick hand. */
export interface TouchSpot { side: 0 | 1; dx: number; dy: number; size: number }
export type TouchLayout = Record<TouchButton, TouchSpot>;
export const DEFAULT_TOUCH: TouchLayout = {
  fire: { side: 0, dx: 74, dy: 118, size: 92 }, missile: { side: 0, dx: 164, dy: 74, size: 68 }, boost: { side: 0, dx: 160, dy: 156, size: 62 }, flares: { side: 0, dx: 74, dy: 208, size: 62 },
  cluster: { side: 0, dx: 146, dy: 230, size: 58 }, up: { side: 1, dx: 42, dy: 212, size: 60 }, down: { side: 1, dx: 112, dy: 212, size: 60 }, thermal: { side: 0, dx: 40, dy: 282, size: 56 }, camera: { side: 0, dx: 104, dy: 292, size: 56 },
};
export const TOUCH_SIZE = { min: 56, max: 130 };

export interface Settings {
  quality: 'auto' | QualityId;
  sensitivity: number; touchSensitivity: number; padSensitivity: number; invertY: boolean; assist: number;
  sfx: number; music: number; vibration: boolean;
  textSize: number; colorblind: boolean; reduceFlash: boolean; reduceMotion: boolean;
  leftHanded: boolean; touchOpacity: number; touch: TouchLayout; keys: Record<Action, string>;
  view: 'chase' | 'fpv';
}
export const defaultSettings = (reducedMotion = false): Settings => ({
  quality: 'auto', sensitivity: 1, touchSensitivity: 1, padSensitivity: 1, invertY: false, assist: 0.5, sfx: 0.8, music: 0.55, vibration: true,
  textSize: 1, colorblind: false, reduceFlash: reducedMotion, reduceMotion: reducedMotion, leftHanded: false, touchOpacity: 0.75,
  touch: structuredClone(DEFAULT_TOUCH), keys: { ...DEFAULT_KEYS }, view: 'chase',
});
export const TEXT_SIZES: readonly (readonly [number, string])[] = [[1, 'عادي'], [1.15, 'كبير'], [1.3, 'كبير جدًا']];
