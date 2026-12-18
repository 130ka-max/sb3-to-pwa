// コマンドで sb3 → PWA に変換する。画面のツール (index.html) を見えないブラウザで開いて同じ操作をするので、
// できる zip は画面で作ったものと同じ。最後に、できた PWA をスマホの大きさで開いて、画面を png に保存する。
//
// 使い方: node tools/convert.mjs <作品.sb3> [--name アプリ名] [--short ホーム画面の名前] [--icon text|stage|<画像>] ...
//   くわしくは node tools/convert.mjs --help
import { parseArgs } from 'node:util';
import { existsSync, statSync } from 'node:fs';
import { rm, mkdir, readFile, copyFile } from 'node:fs/promises';
import { resolve, basename, join, relative } from 'node:path';
import { ROOT, launch, startServer, extractZip } from './browser.mjs';
import { fileBase } from '../convert.js';

const HELP = `使い方: node tools/convert.mjs <作品.sb3> [オプション]

  --name <文字>       アプリの名前 (既定: sb3 のファイル名)
  --short <文字>      ホーム画面に出る短い名前・12 文字まで (既定: 名前の最初の 6 文字)
  --bg <#rrggbb>      作品のまわりの色 (既定: #000000)
  --theme <#rrggbb>   アプリの色 (はじめるボタン・上のバー。既定: #4c97ff)
  --icon <種類>       text (文字から・既定) / stage (ステージの画面から) / 画像ファイルの場所
  --icon-text <文字>  アイコンの文字・1〜3 文字 (既定: 名前の最初の 1 文字)
  --icon-fg <#rrggbb> アイコンの文字の色 (既定: #ffffff)
  --icon-bg <#rrggbb> アイコンの背景の色 (既定: #4c97ff)
  --wait <秒>         stage のとき、作品を動かしてから画面を撮るまでの秒数 (既定: 2)
  --out <フォルダ>    出力先 (既定: out/<英数字の名前>/)
  --no-check          できた PWA を開いて確かめるのを省く

出力: <名前>-pwa.zip・app/ (zip を展開したもの)・icon.png・check-start.png・check-running.png`;

const COLOR = /^#[0-9a-f]{6}$/i;

// 使う人が直せる間違い。ERR の 1 行だけを出して終わる
class UserError extends Error {}
function fail(msg) {
  throw new UserError(msg);
}

async function main() {

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' }, short: { type: 'string' }, bg: { type: 'string', default: '#000000' }, theme: { type: 'string', default: '#4c97ff' },
      icon: { type: 'string', default: 'text' }, 'icon-text': { type: 'string' }, 'icon-fg': { type: 'string', default: '#ffffff' }, 'icon-bg': { type: 'string', default: '#4c97ff' },
      wait: { type: 'string', default: '2' }, out: { type: 'string' }, 'no-check': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' },
    },
  });
} catch (e) {
  fail(`${e.message}\n\n${HELP}`);
}
const o = args.values;
if (o.help) { console.log(HELP); process.exit(0); }
if (args.positionals.length !== 1) fail(`変換する .sb3 を 1 つ指定してください\n\n${HELP}`);

const sb3 = resolve(args.positionals[0]);
if (!existsSync(sb3) || !statSync(sb3).isFile()) fail(`ファイルがありません: ${sb3}`);
if (!/\.sb3$/i.test(sb3)) fail('.sb3 のファイルを指定してください (Scratch 3 か TurboWarp で保存したもの)');
const name = (o.name ?? basename(sb3).replace(/\.sb3$/i, '')).trim();
const shortName = (o.short ?? [...name].slice(0, 6).join('')).trim();
if (!name) fail('--name が空です');
if (!shortName) fail('--short が空です');
if ([...name].length > 45) fail('--name は 45 文字までにしてください');
if ([...shortName].length > 12) fail('--short は 12 文字までにしてください (ホーム画面で切れるため)');
for (const k of ['bg', 'theme', 'icon-fg', 'icon-bg']) if (!COLOR.test(o[k])) fail(`--${k} は #rrggbb の形にしてください (例 #4c97ff)`);
const iconText = o['icon-text'] ?? ([...name][0] || 'S');
if ([...iconText].length < 1 || [...iconText].length > 3) fail('--icon-text は 1〜3 文字にしてください');
let iconType = o.icon;
let iconFile = null;
if (!['text', 'stage'].includes(iconType)) {
  iconFile = resolve(iconType);
  if (!existsSync(iconFile)) fail(`--icon の画像がありません: ${iconFile} (text か stage か、画像ファイルの場所を指定します)`);
  if (!/\.(png|jpe?g|webp)$/i.test(iconFile)) fail('--icon の画像は PNG / JPEG / WebP にしてください');
  iconType = 'image';
}
const waitSec = Number(o.wait);
if (!(waitSec >= 0 && waitSec <= 60)) fail('--wait は 0〜60 秒にしてください');

const outDir = resolve(o.out ?? join(ROOT, 'out', fileBase({ name, shortName, sourceName: basename(sb3) })));
const show = (p) => relative(process.cwd(), p) || '.';

const { server, base } = await startServer({ '/__out/': outDir });
const browser = await launch();
let problems = 0;
try {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  // --- 1. 画面のツールで変換する ---
  const ctx = await browser.newContext({ acceptDownloads: true, locale: 'ja-JP', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const toolErrors = [];
  page.on('pageerror', (e) => toolErrors.push(String(e)));
  await page.goto(base + '/');
  await page.setInputFiles('#file', sb3);
  await page.waitForSelector('#workspace:not([hidden]), #file-info p.err', { timeout: 120000 });
  if (await page.locator('#file-info p.err').count()) {
    const errText = (await page.textContent('#file-info p.err')).trim();
    fail(/extension/i.test(errText) ? `${errText}（作品の中のカスタム拡張機能は、安全のため使えません。その拡張機能を外して保存し直してください）` : errText);
  }

  console.log(`作品: ${show(sb3)}`);
  for (const li of await page.locator('#file-info li').all()) {
    const cls = await li.getAttribute('class');
    console.log(`${cls === 'err' ? 'ERR ' : cls === 'warn' ? 'WARN' : 'ok  '} ${(await li.textContent()).trim()}`);
    if (cls === 'err') problems++;
  }

  await page.fill('#name', name);
  await page.fill('#short-name', shortName);
  await page.fill('#bg', o.bg);
  await page.fill('#theme', o.theme);
  await page.check(`input[name=icon-type][value=${iconType}]`);
  if (iconType === 'text') {
    await page.fill('#icon-text', iconText);
    await page.fill('#icon-fg', o['icon-fg']);
    await page.fill('#icon-bg', o['icon-bg']);
  } else if (iconType === 'image') {
    await page.setInputFiles('#icon-file', iconFile);
    await page.waitForTimeout(500);
  } else {
    await page.click('#preview-start');
    await page.waitForTimeout(waitSec * 1000);
    await page.click('#snap');
    await page.waitForTimeout(500);
  }

  const dlPromise = page.waitForEvent('download', { timeout: 180000 });
  dlPromise.catch(() => {});
  const errPromise = page.waitForSelector('#build-info .err', { timeout: 180000 })
    .then(async (el) => fail('作れませんでした: ' + (await el.textContent())), () => new Promise(() => {}));
  await page.click('#build');
  const dl = await Promise.race([dlPromise, errPromise]);
  const zipPath = join(outDir, dl.suggestedFilename());
  await dl.saveAs(zipPath);
  const built = (await page.textContent('#build-info')).trim();
  const version = (/版 ([0-9a-f]+)/.exec(built) || [])[1] || '?';
  const appDir = join(outDir, 'app');
  const files = await extractZip(page, zipPath, appDir);
  await copyFile(join(appDir, 'icons', 'icon-512.png'), join(outDir, 'icon.png'));
  console.log(`ok   ${show(zipPath)} を作りました (${(statSync(zipPath).size / 1024 / 1024).toFixed(1)} MB・版 ${version}・${files.length} ファイル)`);
  console.log(`ok   ${show(appDir)} に展開しました (このフォルダの中身を GitHub Pages などに置く)`);
  console.log(`ok   アイコン: ${show(join(outDir, 'icon.png'))}`);
  if (toolErrors.length) { console.log(`ERR  ツールのページでエラー: ${toolErrors.join(' / ')}`); problems++; }
  await ctx.close();

  // --- 2. できた PWA をスマホの大きさで開いて確かめる ---
  if (!o['no-check']) {
    const man = JSON.parse(await readFile(join(appDir, 'manifest.webmanifest'), 'utf8'));
    const landscape = man.orientation === 'landscape';
    const m = await browser.newContext({ viewport: landscape ? { width: 812, height: 375 } : { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ja-JP' });
    const app = await m.newPage();
    const appErrors = [];
    app.on('pageerror', (e) => appErrors.push(String(e)));
    app.on('console', (msg) => { if (msg.type() === 'error') appErrors.push(msg.text().slice(0, 200)); });
    await app.goto(base + '/__out/app/');
    const ready = await app.waitForFunction(() => document.getElementById('start-label').textContent.includes('タップ'), null, { timeout: 60000 })
      .then(() => true, () => false);
    if (!ready) {
      console.log(`ERR  PWA が「タップしてはじめる」まで進みません (画面: ${(await app.textContent('#start-label')).trim()})`);
      problems++;
    } else {
      await app.screenshot({ path: join(outDir, 'check-start.png') });
      await app.tap('#start');
      await app.waitForTimeout(Math.max(2000, waitSec * 1000));
      await app.screenshot({ path: join(outDir, 'check-running.png') });
      const box = await app.locator('#project canvas').first().boundingBox();
      console.log(`ok   スマホの大きさ (${landscape ? '横' : '縦'}向き) で動かしました。ステージ ${box ? `${Math.round(box.width)}×${Math.round(box.height)}` : '?'}`);
      console.log(`ok   画面: ${show(join(outDir, 'check-start.png'))}・${show(join(outDir, 'check-running.png'))} (必ず見て確かめる)`);
    }
    if (appErrors.length) { console.log(`ERR  PWA のページでエラー: ${appErrors.join(' / ')}`); problems++; }
    await m.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(problems ? `\n注意: 問題が ${problems} 件あります (上の ERR を見る)` : '\nできあがり');
return problems ? 2 : 0;
}

main().then((code) => process.exit(code), (e) => {
  console.error(e instanceof UserError ? 'ERR ' + e.message : e);
  process.exit(1);
});
