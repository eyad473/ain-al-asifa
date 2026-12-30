/** What the Android shell offers the page; absent in browsers. */
export interface Bridge { version(): string; check(): void; install(): void }
export type UpdateState = 'idle' | 'checking' | 'latest' | 'available' | 'permission' | 'downloading' | 'installing' | 'offline' | 'failed';
interface Host { AndroidApp?: Bridge; appEvent?: (state: UpdateState, text: string) => void }

/** Mirrors the shell's updater so screens can show it. The shell does the network and install work. */
export class NativeApp {
  state: UpdateState = 'idle';
  readonly version: string;
  /** Version on offer, kept while it downloads. */
  next = '';
  percent = 0;
  onChange: () => void = () => undefined;

  constructor(private readonly bridge: Bridge, host: Host) {
    this.version = bridge.version();
    host.appEvent = (state, text) => {
      if (state === 'available') this.next = text;
      if (state === 'downloading') this.percent = Number(text) || 0;
      this.state = state; this.onChange();
    };
  }
  static find(host: Host): NativeApp | null { return host.AndroidApp ? new NativeApp(host.AndroidApp, host) : null; }

  get busy(): boolean { return this.state === 'checking' || this.state === 'downloading' || this.state === 'installing'; }
  /** True once an update is known, whatever happened to it since. */
  get pending(): boolean { return this.next !== ''; }
  check(): void { if (!this.busy) { this.next = ''; this.state = 'checking'; this.onChange(); this.bridge.check(); } }
  install(): void { if (!this.busy && this.pending) this.bridge.install(); }
  get status(): string {
    switch (this.state) {
      case 'checking': return 'نبحث عن إصدار جديد';
      case 'latest': return 'لديك أحدث إصدار';
      case 'available': return `الإصدار ${this.next} جاهز للتنزيل`;
      case 'permission': return 'اسمح للعبة بتثبيت التطبيقات، ثم ارجع إليها';
      case 'downloading': return `ننزّل التحديث ${this.percent}%`;
      case 'installing': return 'وافق على التثبيت، ثم افتح اللعبة من جديد';
      case 'offline': return 'تعذّر الوصول إلى خادم التحديث. تحقق من الإنترنت وحاول مجددًا';
      case 'failed': return 'لم يكتمل التحديث. حاول مجددًا';
      default: return '';
    }
  }
}
