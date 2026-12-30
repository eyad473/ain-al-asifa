import { type Action, ACTIONS, DEFAULT_KEYS, defaultSettings, TEXT_SIZES } from '../../config/settings';
import { QUALITY } from '../../config/quality';
import type { NativeApp } from '../../game/native';
import { clear, h } from '../dom';
import { PAD_HELP } from '../input/gamepad';
import { keyName } from '../input/keyboard';
import { button, choice, confirmButton, header, row, type Screen, type Shell, slider, toggle } from './shared';

type Tab = 'control' | 'keys' | 'sound' | 'picture' | 'access';
const TABS: readonly (readonly [Tab, string])[] = [['control', 'التحكم'], ['keys', 'الأزرار'], ['sound', 'الصوت'], ['picture', 'الصورة'], ['access', 'الإتاحة']];
let last: Tab = 'control';
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** Only inside the Android app: shows the version and follows the updater live. */
function updateRow(s: Shell, n: NativeApp): HTMLElement {
  const box = row(`إصدار التطبيق ${n.version}`, button('', () => { s.click(); if (n.pending) n.install(); else n.check(); }), ' '), b = box.querySelector('button')!, note = box.querySelector('small')!;
  note.setAttribute('aria-live', 'polite');
  const draw = (): void => { b.textContent = n.pending ? 'حدّث الآن' : 'ابحث عن تحديث'; b.disabled = n.busy; note.textContent = n.status; };
  s.native!.onChange = draw; draw(); return box;
}
export function settings(s: Shell): Screen {
  const d = s.store.data.settings, body = h('div', { class: 'scroll set-body' });
  const save = (): void => { s.applySettings(); s.store.write(); };
  const views: Record<Tab, () => void> = {
    control: () => body.append(
      row('منظور البداية', choice('منظور البداية', [['chase', 'مطاردة'], ['fpv', 'من الدرون']] as const, d.view, (v) => { d.view = v; save(); })),
      slider('حساسية الفأرة', d.sensitivity, 0.2, 3, 0.05, pct, (v) => { d.sensitivity = v; save(); }), slider('حساسية اللمس', d.touchSensitivity, 0.2, 3, 0.05, pct, (v) => { d.touchSensitivity = v; save(); }), slider('حساسية ذراع التحكم', d.padSensitivity, 0.2, 3, 0.05, pct, (v) => { d.padSensitivity = v; save(); }),
      toggle('اعكس المحور العمودي', d.invertY, (v) => { d.invertY = v; save(); }), slider('مساعدة التصويب', d.assist, 0, 1, 0.05, pct, (v) => { d.assist = v; save(); }, 'تعمل مع اللمس وذراع التحكم فقط'),
      toggle('الاهتزاز', d.vibration, (v) => { d.vibration = v; save(); s.input.vibrate(0.6, 60); }), toggle('وضع اليد اليسرى', d.leftHanded, (v) => { d.leftHanded = v; save(); }, 'ينقل أزرار اللمس إلى الجهة الأخرى'),
      row('أزرار اللمس', button('عدّل المواضع والأحجام', () => { s.click(); s.go('touch'); }))),
    keys: () => {
      const map = h('div', { class: 'keymap' }), note = h('p', { class: 'hint', 'aria-live': 'polite' }, 'اختر أمرًا، ثم اضغط المفتاح أو زر الفأرة الجديد. Esc يلغي التغيير.');
      const draw = (): void => { clear(map); for (const a of ACTIONS) { const b = h('button', { type: 'button', class: 'keybtn', 'data-key': a.id }, keyName(d.keys[a.id])); b.addEventListener('click', () => listen(a.id, b)); map.append(h('div', { class: 'keyrow' }, h('span', null, a.name), b)); } };
      const listen = (a: Action, b: HTMLElement): void => {
        s.input.keys.capture?.(null); b.textContent = 'اضغط مفتاحًا'; b.classList.add('wait');
        s.input.keys.capture = (code) => {
          if (code) { const other = (Object.keys(d.keys) as Action[]).find((o) => o !== a && d.keys[o] === code); if (other) { d.keys[other] = d.keys[a]; note.textContent = `«${keyName(code)}» كان لأمر «${ACTIONS.find((x) => x.id === other)!.name}»، فتبادل الأمران المفاتيح.`; } d.keys[a] = code; save(); }
          setTimeout(() => { draw(); (map.querySelector(`[data-key=${a}]`) as HTMLElement | null)?.focus(); }, 0);
        };
      };
      draw(); body.append(note, map, button('استعد المفاتيح الأصلية', () => { s.click(); d.keys = { ...DEFAULT_KEYS }; save(); draw(); }), h('h2', null, 'ذراع التحكم'), h('dl', { class: 'padhelp' }, ...PAD_HELP.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));
    },
    sound: () => body.append(slider('المؤثرات', d.sfx, 0, 1, 0.05, pct, (v) => { d.sfx = v; save(); }), slider('الموسيقى', d.music, 0, 1, 0.05, pct, (v) => { d.music = v; save(); }), row('تجربة الصوت', button('أطلق إنذارًا', () => s.click('locked')))),
    picture: () => body.append(row('الجودة', choice('الجودة', [['auto', 'تلقائية'], ...Object.values(QUALITY).map((q) => [q.id, q.name] as const)] as const, d.quality, (v) => { d.quality = v; save(); }), 'التلقائية تختار حسب جهازك، ثم تضبط الدقة أثناء اللعب')),
    access: () => body.append(
      row('حجم النص', choice('حجم النص', TEXT_SIZES, d.textSize, (v) => { d.textSize = v; save(); })), toggle('وضع عمى الألوان', d.colorblind, (v) => { d.colorblind = v; save(); }, 'علامات بيضاء وصفراء عالية التباين'), toggle('تقليل الوميض', d.reduceFlash, (v) => { d.reduceFlash = v; save(); }, 'يخفف وميض الانفجارات وتشويش البث'), toggle('تقليل الحركة', d.reduceMotion, (v) => { d.reduceMotion = v; save(); }, 'يخفف اهتزاز الكاميرا وحركة القوائم'),
      row('التقدم', confirmButton('امحُ التقدم', 'اضغط مجددًا للتأكيد', () => { s.store.reset(); s.click('back'); s.announce('مُحي التقدم'); }, 'danger'), 'يمحو المهام والترقيات والأوسمة، ويُبقي الإعدادات'), row('الإعدادات', button('استعد الإعدادات الأصلية', () => { s.click(); Object.assign(d, defaultSettings(matchMedia('(prefers-reduced-motion: reduce)').matches)); save(); show('access'); s.announce('عادت الإعدادات إلى أصلها'); })), s.native ? updateRow(s, s.native) : ''),
  };
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const show = (t: Tab): void => { last = t; s.input.keys.capture = null; clear(body); views[t](); body.scrollTop = 0; for (const b of tabs.children) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.tab === t)); };
  for (const [id, name] of TABS) tabs.append(h('button', { type: 'button', role: 'tab', 'data-tab': id, onclick: () => { s.click(); show(id); } }, name));
  show(last);
  return { el: h('section', { class: 'screen panel settings' }, header(s, 'الإعدادات'), tabs, body), destroy: () => { s.input.keys.capture = null; } };
}
