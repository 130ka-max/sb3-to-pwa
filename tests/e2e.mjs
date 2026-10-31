// ツール全体のテスト: sb3 を選ぶ → zip をダウンロード → 展開した PWA をスマホの幅で動かす。
// 実行: node tests/e2e.mjs   (Playwright は PLAYWRIGHT_MODULES か make-slide の node_modules を借りる。
//   ブラウザはインストール済みの Chrome / Edge。抜けている素材を取るため assets.scratch.mit.edu に接続する)
import { readFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, fixture, launch, startServer, checker, extractZip } from './lib.mjs';

const { server, base } = await startServer();
const browser = await launch();
const c = checker();
const check = c.check;
const watchErrors = (page, list) => {
  page.on('pageerror', (e) => list.push(String(e)));
  page.on('console', (msg) => { if (msg.type() === 'error') list.push(msg.text().slice(0, 160)); });
};

try {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  // --- 変換ツール ---
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'ja-JP', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const toolErrors = [];
  watchErrors(page, toolErrors);
  await page.goto(base + '/');
  await page.setInputFiles('#file', fixture('timer.sb3'));
  await page.waitForSelector('#workspace:not([hidden])', { timeout: 30000 });
  const info = await page.textContent('#file-info');
  check(info.includes('360×780'), 'ステージの大きさ 360×780 を読み取る');
  check(info.includes('1 個を Scratch のサーバーから'), '抜けている音 (ポップ) を補う');
  check(await page.inputValue('#name') === 'timer', 'ファイル名からアプリ名を入れる');
  await page.fill('#name', 'タイマー');
  await page.fill('#short-name', 'タイマー');
  await page.fill('#icon-text', 'タ');
  await page.click('#preview-start');
  await page.waitForTimeout(800);
  // ステージの画面からアイコンを作る経路も通す
  await page.check('input[name=icon-type][value=stage]');
  await page.click('#snap');
  await page.waitForTimeout(500);
  await page.check('input[name=icon-type][value=text]');
  await page.screenshot({ path: join(OUT, 'tool.png'), fullPage: true });

  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#build')]);
  check(dl.suggestedFilename() === 'timer-pwa.zip', `zip の名前 (${dl.suggestedFilename()})`);
  const zipPath = join(OUT, dl.suggestedFilename());
  await dl.saveAs(zipPath);
  check(toolErrors.length === 0, `ツールのページでエラーが出ない ${toolErrors.join(' / ')}`);

  const names = await extractZip(page, zipPath, join(OUT, 'app'));
  const expect = ['index.html', 'player.js', 'sw.js', 'manifest.webmanifest', 'project.sb3', 'scaffolding-min.js', 'README.txt',
    'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'LICENSES/scaffolding-LICENSE.txt'];
  for (const e of expect) check(names.includes(e), `zip に ${e} が入っている`);
  const man = JSON.parse(await readFile(join(OUT, 'app', 'manifest.webmanifest'), 'utf8'));
  check(man.name === 'タイマー' && man.orientation === 'portrait' && man.display === 'standalone', 'manifest の名前・向き・表示');
  const html = await readFile(join(OUT, 'app', 'index.html'), 'utf8');
  check(!/\{\{[A-Z_]+\}\}/.test(html), 'index.html に埋め残しが無い');
  check(html.includes('"width":360') && html.includes('"height":780'), 'index.html にステージの大きさが入る');
  check(html.includes('Content-Security-Policy'), 'index.html に CSP がある');
  check(!/<script>(?!<\/script>)/.test(html), 'index.html に直接書いたスクリプトが無い (CSP で止まらない)');
  await ctx.close();

  // --- できた PWA をスマホの幅で動かす ---
  const m = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ja-JP' });
  const app = await m.newPage();
  const appErrors = [];
  watchErrors(app, appErrors);
  await app.goto(base + '/tests/out/app/');
  await app.waitForFunction(() => document.getElementById('start-label').textContent.includes('タップ'), null, { timeout: 30000 });
  await app.tap('#start');
  await app.waitForTimeout(800);
  const box = await app.locator('#project canvas').first().boundingBox();
  check(box && box.height > 600, `ステージが縦いっぱいに出る (${box && Math.round(box.width)}×${box && Math.round(box.height)})`);
  await app.screenshot({ path: join(OUT, 'app-start.png') });
  // スタートボタン (ステージ座標 0,-90) をタップしてカウントダウンする
  await app.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + (90 / 780) * box.height);
  await app.waitForTimeout(2500);
  await app.screenshot({ path: join(OUT, 'app-running.png') });
  const sw = await app.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    const n = keys.length ? (await (await caches.open(keys[0])).keys()).length : 0;
    return { active: !!r.active, keys, n };
  });
  check(sw.active && sw.n === 9, `Service Worker が 9 ファイルを保存する (${sw.n}・${sw.keys})`);
  check(appErrors.length === 0, `PWA のページでエラーが出ない (CSP 違反を含む) ${appErrors.join(' / ')}`);
  await m.close();
} finally {
  await browser.close();
  server.close();
}
console.log(c.failures ? `\n${c.failures} 件失敗` : '\nすべて ok');
process.exit(c.failures ? 1 : 0);
