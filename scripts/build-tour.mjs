import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Only the simulator and the renderer belong on Pages, never the dashboard client.
const { outputFiles } = await build({
  entryPoints: ['client/src/tour/main.ts'], bundle: true, write: false, minify: true,
  platform: 'browser', format: 'iife', define: { 'import.meta.env.DEV': 'false' },
  plugins: [{ name: 'single-locale', setup(ctx) {
    ctx.onResolve({ filter: /^\.\/locales\/all$/ }, () => ({ path: resolve('shared/locales/none.ts') }));
  } }],
});
const script = outputFiles[0].text;
if (/<\/script/i.test(script)) throw new Error('Unsafe inline bundle');
const html = readFileSync('client/src/tour/index.html', 'utf8')
  .replace('__ICON__', readFileSync('client/public/assets/brand/favicon-32.png').toString('base64'))
  .replace('__HASH__', createHash('sha256').update(script).digest('base64'))
  .replace('__SCRIPT__', () => script);
mkdirSync('dist/pages', { recursive: true });
writeFileSync('dist/pages/index.html', html);
writeFileSync('dist/pages/LICENSE', readFileSync('LICENSE'));
writeFileSync('dist/pages/.nojekyll', '');
