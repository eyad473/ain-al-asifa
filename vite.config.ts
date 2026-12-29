import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Emits sw.js with a precache list of every built file so the game runs offline after one load. */
function serviceWorker(): Plugin {
  const files: string[] = [];
  const hash = createHash('sha256');
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_opts, bundle) {
      for (const [name, item] of Object.entries(bundle)) {
        files.push(name);
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      const walk = (dir: string): void => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else {
            files.push(relative('public', p).replaceAll('\\', '/'));
            hash.update(readFileSync(p));
          }
        }
      };
      walk('public');
      const list = JSON.stringify(['./', ...files.filter((f) => !f.endsWith('.map'))]);
      const source = readFileSync('scripts/sw.template.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', () => list);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
  plugins: [serviceWorker()],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 600_000 },
} as Parameters<typeof defineConfig>[0]);
