import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Bundle the real client and its static assets. No server, service worker or remote fonts.
function png(file) {
  if (!/^(art|brand|illustrations)\/[\w@./-]+\.png$/.test(file) || file.includes('..')) throw Error('Unexpected asset: ' + file);
  return 'data:image/png;base64,' + readFileSync('client/public/assets/' + file).toString('base64');
}
const art = JSON.parse(readFileSync('client/public/assets/manifest.json', 'utf8'),
  (key, value) => key === 'file' ? png(value) : value);
const { outputFiles } = await build({
  entryPoints: ['client/src/main.ts'], bundle: true, write: false, minify: true, outfile: 'office.js',
  platform: 'browser', format: 'iife', loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.MODE': '"offline-demo"',
    'import.meta.url': 'location.href', OFFLINE_ART: JSON.stringify(art) },
  plugins: [{ name: 'offline', setup(ctx) {
    ctx.onResolve({ filter: /^\.\/locales\/all$/ }, () => ({ path: resolve('shared/locales/none.ts') }));
    ctx.onLoad({ filter: /[/\\]ui[/\\].+\.ts$/ }, ({path}) => ({ loader: 'ts',
      contents: readFileSync(path, 'utf8').replace(/\/assets\/([\w@./-]+\.png)/g, (_, file) => png(file)) }));
  } }],
});
const script = outputFiles.find(f => f.path.endsWith('.js')).text;
const css = outputFiles.find(f => f.path.endsWith('.css')).text;
if (outputFiles.length !== 2 || /<\/script/i.test(script) || /<\/style/i.test(css)) throw Error('Unexpected inline bundle');
const hash = createHash('sha256').update(script).digest('base64');
const shell = readFileSync('client/index.html', 'utf8');
const html = `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>77园区 · 完整演示</title><link rel="icon" href="${png('brand/favicon-32.png')}">
${shell.slice(shell.indexOf('<style>'), shell.indexOf('</style>') + 8)}
<style>${css}</style></head><body>
<canvas id="world"></canvas><div id="ui"></div><script>${script}</script></body></html>`;
mkdirSync('dist/pages', { recursive: true });
writeFileSync('dist/pages/index.html', html);
writeFileSync('dist/pages/LICENSE', readFileSync('LICENSE'));
writeFileSync('dist/pages/.nojekyll', '');
writeFileSync('dist/pages/NOTICE.txt', ['@fontsource/pixelify-sans', '@xterm/xterm', '@xterm/addon-fit']
  .map(pkg => `${pkg}\n${readFileSync(`node_modules/${pkg}/LICENSE`, 'utf8')}`).join('\n\n'));
