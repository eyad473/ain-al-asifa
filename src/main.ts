import './ui/style.css';
import { App } from './game/app';

const canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('app')!, splash = document.getElementById('splash')!;
const fail = (text: string): void => { splash.querySelector('p')!.textContent = text; };

async function boot(): Promise<void> {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) { fail('يحتاج تشغيل اللعبة إلى متصفح يدعم WebGL2. حدّث المتصفح أو فعّل تسريع الرسوميات.'); return; }
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  // Give the splash one paint before the heavy synchronous work begins.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const app = new App(canvas, root);
  await app.stage.warm();
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  app.start(); splash.classList.add('gone'); setTimeout(() => splash.remove(), 700);
  if (import.meta.env.DEV || import.meta.env.VITE_DEBUG === '1') (await import('./debug/api')).expose(app);
  document.documentElement.dataset.ready = '1'; performance.mark('ready');
}
boot().catch((e: unknown) => { console.error(e); fail('تعذّر تشغيل اللعبة. أعد تحميل الصفحة، وإن تكرر ذلك فجرّب متصفحًا آخر.'); });
if (import.meta.env.PROD && !('AndroidApp' in window) && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
