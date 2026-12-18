// convert.js の、画面にも JSZip にも依存しない部分のテスト。実行: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readTwConfig, playerConfig, assetNames, usesKeyboard, orientation, escapeHtml, slugify, fill, manifest, shortHash, fileBase, safeJson, ASSET_NAME } from '../convert.js';

const stage = (comments = {}, extra = {}) => ({ isStage: true, comments, costumes: [], sounds: [], blocks: {}, ...extra });

test('readTwConfig: TurboWarp の設定コメントを読む', () => {
  const text = 'Configuration for https://turbowarp.org/\nYou can move...\n{"framerate":60,"width":360,"height":780} // _twconfig_';
  const p = { targets: [stage({ a: { text } })] };
  assert.deepEqual(readTwConfig(p), { framerate: 60, width: 360, height: 780 });
});

test('readTwConfig: 設定が無い・壊れているときは null', () => {
  assert.equal(readTwConfig({ targets: [stage()] }), null);
  assert.equal(readTwConfig({ targets: [stage({ a: { text: '{broken // _twconfig_' } })] }), null);
});

test('playerConfig: 無い値は Scratch の標準にする', () => {
  assert.deepEqual(playerConfig(null), { width: 480, height: 360, framerate: 30, turbo: false, interpolation: false, hq: false, runtimeOptions: {} });
  assert.equal(playerConfig({ width: 360, height: 780 }).height, 780);
});

test('playerConfig: sb3 の値を信用せず、数と真偽値だけを範囲内で受け取る', () => {
  const c = playerConfig({
    width: '360</script>', height: 1e9, framerate: '60', turbo: 'yes',
    runtimeOptions: { maxClones: '</script><script>x()</script>', miscLimits: 0, fencing: 'no', evil: '<b>' },
  });
  assert.equal(c.width, 480);
  assert.equal(c.height, 360);
  assert.equal(c.framerate, 60);
  assert.equal(c.turbo, true);
  assert.deepEqual(c.runtimeOptions, { maxClones: 300, miscLimits: false, fencing: true });
  assert.equal(playerConfig({ runtimeOptions: { maxClones: null } }).runtimeOptions.maxClones, 1e9);
});

test('safeJson: script の中で閉じタグにならない', () => {
  const s = safeJson({ a: '</script><script>alert(1)</script>', b: '& ' });
  assert.ok(!s.includes('<') && !s.includes('>') && !s.includes('&'));
  assert.deepEqual(JSON.parse(s), { a: '</script><script>alert(1)</script>', b: '& ' });
});

test('ASSET_NAME: md5.拡張子 の形だけを素材の名前として受け取る', () => {
  assert.ok(ASSET_NAME.test('83a9787d4cb6f3b7632b4ddfebf74367.wav'));
  assert.ok(!ASSET_NAME.test('../../x.wav'));
  assert.ok(!ASSET_NAME.test('<img src=x onerror=alert(1)>.wav'));
  assert.ok(!ASSET_NAME.test('83a9787d4cb6f3b7632b4ddfebf74367.js'));
});

test('assetNames: 衣装と音の重複を除いた一覧', () => {
  const p = { targets: [
    stage({}, { costumes: [{ md5ext: 'a.svg' }], sounds: [{ assetId: 'b', dataFormat: 'wav' }] }),
    { isStage: false, costumes: [{ md5ext: 'a.svg' }], sounds: [] },
  ] };
  assert.deepEqual(assetNames(p).sort(), ['a.svg', 'b.wav']);
});

test('usesKeyboard: キーのブロックを見つける', () => {
  assert.equal(usesKeyboard({ targets: [stage({}, { blocks: { x: { opcode: 'event_whenkeypressed' } } })] }), true);
  assert.equal(usesKeyboard({ targets: [stage({}, { blocks: { x: { opcode: 'event_whenthisspriteclicked' } } })] }), false);
});

test('orientation', () => {
  assert.equal(orientation({ width: 360, height: 780 }), 'portrait');
  assert.equal(orientation({ width: 480, height: 360 }), 'landscape');
  assert.equal(orientation({ width: 400, height: 400 }), 'any');
});

test('escapeHtml / slugify / fill', () => {
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(slugify('My Timer 2'), 'my-timer-2');
  assert.equal(slugify('タイマー'), 'scratch-app');
  assert.equal(slugify('Ｔｉｍｅｒ'), 'timer');
  assert.equal(fill('{{A}}-{{B}}-{{C}}', { A: 1, B: '' }), '1--{{C}}');
});

test('fileBase: 日本語だけの名前なら sb3 のファイル名を使う', () => {
  assert.equal(fileBase({ name: 'タイマー', shortName: 'タイマー', sourceName: 'timer.sb3' }), 'timer');
  assert.equal(fileBase({ name: 'My Timer', shortName: 'タイマー', sourceName: 'x.sb3' }), 'my-timer');
  assert.equal(fileBase({ name: 'タイマー', shortName: 'タイマー', sourceName: 'タイマー.sb3' }), 'scratch-app');
});

test('manifest: アイコンと向き', () => {
  const m = manifest({ name: 'タイマー', shortName: 'タイマー', bg: '#000000', theme: '#4c97ff', config: { width: 360, height: 780 } });
  assert.equal(m.display, 'standalone');
  assert.equal(m.orientation, 'portrait');
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.equal(m.start_url, './');
});

test('shortHash: 同じ入力は同じ値・違う入力は違う値', async () => {
  const a = await shortHash(new Uint8Array([1, 2]), 'x');
  assert.equal(a, await shortHash(new Uint8Array([1, 2]), 'x'));
  assert.notEqual(a, await shortHash(new Uint8Array([1, 2]), 'y'));
  assert.match(a, /^[0-9a-f]{12}$/);
});

test('publish-pwa のスキルは Grok Build 用と Claude Code 用で同じ', async () => {
  const { readFile } = await import('node:fs/promises');
  const a = await readFile(new URL('../.grok/skills/publish-pwa/SKILL.md', import.meta.url), 'utf8');
  const b = await readFile(new URL('../.claude/skills/publish-pwa/SKILL.md', import.meta.url), 'utf8');
  assert.equal(a, b);
});

test('zip の名前: .. や絶対パスは断る', async () => {
  const { safeEntryName } = await import('../tools/zip.mjs');
  assert.equal(safeEntryName('icons/icon-192.png'), 'icons/icon-192.png');
  for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\..\\x', './x', '']) assert.equal(safeEntryName(bad), null, bad);
});
