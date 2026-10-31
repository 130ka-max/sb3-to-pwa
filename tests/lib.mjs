// e2e.mjs と security.mjs の共通部品: 静的サーバー・Playwright の読み込み・判定・zip の展開。
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'tests', 'out');
export const fixture = (name) => join(ROOT, 'tests', 'fixtures', name);

export function loadPlaywright() {
  for (const d of [process.env.PLAYWRIGHT_MODULES, 'C:/Projects/make-slide/node_modules/', '/mnt/c/Projects/make-slide/node_modules/'].filter(Boolean)) {
    try { return createRequire(d.endsWith('/') ? d : d + '/')('playwright'); } catch {}
  }
  throw new Error('playwright が見つからない (PLAYWRIGHT_MODULES で node_modules を指定)');
}

export async function launch() {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => p && existsSync(p));
  return loadPlaywright().chromium.launch(exe ? { executablePath: exe } : {});
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.txt': 'text/plain', '.sb3': 'application/octet-stream', '.svg': 'image/svg+xml' };

// GitHub Pages と同じく、フォルダをそのまま配信する
export async function startServer() {
  const server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = join(ROOT, p);
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(f);
      res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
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
    const p = join(dir, name);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, Buffer.from(data, 'base64'));
  }
  return Object.keys(entries);
}
