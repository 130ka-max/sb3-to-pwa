// わざと悪い sb3 (tests/fixtures/evil-*.sb3・make-evil.py で作る) を、ツールと出力した PWA の両方で開き、
// 外部のスクリプトが読み込まれない・仕込んだ HTML / スクリプトが動かないことを確かめる。
// 実行: node tests/security.mjs
import { rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { OUT, fixture, launch, startServer, checker, extractZip } from './lib.mjs';

const { server, base } = await startServer();
const browser = await launch();
const c = checker();
const check = c.check;
const ALLOWED_HOSTS = new Set([new URL(base).host, 'assets.scratch.mit.edu']);
const MARKS = ['__pwned', '__xss1', '__xss2', '__xss3'];

// ページから出ていく通信を見張る。許可した先以外へのリクエストは止めて記録する
async function guard(ctx, label) {
  const outside = [];
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === 'data:' || u.protocol === 'blob:' || ALLOWED_HOSTS.has(u.host)) return route.continue();
    outside.push(u.href);
    return route.abort();
  });
  return () => check(outside.length === 0, `${label}: 許可していない外部への通信が無い ${outside.join(' ')}`);
}

const marks = (page) => page.evaluate((ms) => ms.filter((m) => window[m] !== undefined), MARKS);

try {
  await rm(join(OUT, 'security'), { recursive: true, force: true });
  for (const name of ['evil-extension.sb3', 'evil-asset-name.sb3', 'evil-config.sb3']) {
    console.log(`--- ${name}`);
    const ctx = await browser.newContext({ acceptDownloads: true, locale: 'ja-JP' });
    const done = await guard(ctx, `ツール (${name})`);
    const page = await ctx.newPage();
    await page.goto(base + '/');
    await page.setInputFiles('#file', fixture(name));
    await page.waitForFunction(() => !document.getElementById('file-info').textContent.includes('読み込み中'), null, { timeout: 30000 });
    const opened = await page.isVisible('#workspace');
    if (opened) {
      await page.click('#preview-start');
      await page.waitForTimeout(1500);
    }
    check((await marks(page)).length === 0, `ツール (${name}): 仕込んだスクリプトが動かない ${await marks(page)}`);
    done();
    if (!opened) {
      console.log(`     (ツールが読み込みを断った: ${(await page.textContent('#file-info')).trim()})`);
      await ctx.close();
      continue;
    }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#build')]);
    const dir = join(OUT, 'security', name.replace('.sb3', ''));
    await mkdir(dir, { recursive: true });
    const zipPath = join(dir, 'out.zip');
    await dl.saveAs(zipPath);
    await extractZip(page, zipPath, join(dir, 'app'));
    await ctx.close();

    const m = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'ja-JP' });
    const done2 = await guard(m, `出力した PWA (${name})`);
    const app = await m.newPage();
    const csp = [];
    app.on('console', (msg) => { if (/Content Security Policy/i.test(msg.text())) csp.push(msg.text().slice(0, 120)); });
    await app.goto(`${base}/tests/out/security/${name.replace('.sb3', '')}/app/`);
    await app.waitForTimeout(1500);
    if (await app.isVisible('#start')) { await app.click('#start'); await app.waitForTimeout(1500); }
    check((await marks(app)).length === 0, `出力した PWA (${name}): 仕込んだスクリプトが動かない ${await marks(app)}`);
    done2();
    if (csp.length) console.log(`     (CSP が止めたもの: ${csp.length} 件・例 ${csp[0]})`);
    await m.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(c.failures ? `\n${c.failures} 件失敗` : '\nすべて ok');
process.exit(c.failures ? 1 : 0);
