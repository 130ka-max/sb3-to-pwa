// コマンドの変換 (tools/convert.mjs) とテスト (tests/) の共通部品: 静的サーバー・ブラウザの起動・判定・zip の展開。
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// このリポの node_modules (npm install) を先に探し、無ければ PLAYWRIGHT_MODULES か make-slide のものを借りる
export function loadPlaywright() {
  const dirs = [join(ROOT, 'node_modules') + sep, process.env.PLAYWRIGHT_MODULES, 'C:/Projects/make-slide/node_modules/', '/mnt/c/Projects/make-slide/node_modules/'];
  for (const d of dirs.filter(Boolean)) {
    for (const pkg of ['playwright-core', 'playwright']) {
      try { return createRequire(/[\\/]$/.test(d) ? d : d + '/')(pkg); } catch {}
    }
  }
  throw new Error('Playwright が見つかりません。このフォルダで npm install を 1 回実行してください');
}

// ブラウザは入っている Chrome か Edge を使う (Playwright のブラウザはダウンロードしない)
export async function launch() {
  const exe = [
    process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].find((p) => p && existsSync(p));
  const { chromium } = loadPlaywright();
  if (exe) return chromium.launch({ executablePath: exe });
  for (const channel of ['chrome', 'msedge']) {
    try { return await chromium.launch({ channel }); } catch {}
  }
  throw new Error('Chrome か Edge が見つかりません (CHROME にブラウザの場所を指定できます)');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain', '.sb3': 'application/octet-stream', '.svg': 'image/svg+xml' };

// GitHub Pages と同じく、フォルダをそのまま配信する。extra は { '/url/の頭/': 'フォルダ' } で別の場所も配信する
export async function startServer(extra = {}, { port = 0 } = {}) {
  const roots = Object.entries({ ...extra, '/': ROOT });
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const [prefix, dir] = roots.find(([pre]) => p.startsWith(pre));
    const f = resolve(dir, '.' + p.slice(prefix.length - 1));
    if (f !== dir && !f.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(f);
      res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

export function checker() {
  const c = { failures: 0 };
  c.check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) c.failures++; };
  return c;
}

// ダウンロードした zip を、ページに読み込まれている JSZip で展開して dir に書き出す
export async function extractZip(page, zipPath, dir) {
  const b64 = (await readFile(zipPath)).toString('base64');
  const entries = await page.evaluate(async (b) => {
    const zip = await Scaffolding.JSZip.loadAsync(b, { base64: true });
    const out = {};
    for (const [name, f] of Object.entries(zip.files)) if (!f.dir) out[name] = await f.async('base64');
    return out;
  }, b64);
  for (const [name, data] of Object.entries(entries)) {
    const p = resolve(dir, name);
    if (!p.startsWith(resolve(dir) + sep)) throw new Error('zip の中に変な名前があります: ' + name);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, Buffer.from(data, 'base64'));
  }
  return Object.keys(entries);
}
