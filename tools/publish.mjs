// 変換した PWA (zip か展開したフォルダ) から GitHub のリポジトリを作り、GitHub Pages で公開する。
// GitHub の操作は gh (GitHub CLI) で行う。ログインは使う人が先に `gh auth login` で済ませておく。
//
// 使い方: node tools/publish.mjs <zip かフォルダ> [--repo リポジトリ名] [--update] [--yes]
//   --yes を付けないときは、何をするかを表示するだけで、何も作らない・公開しない。
import { parseArgs } from 'node:util';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync, readFileSync, readdirSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename, dirname, relative, sep } from 'node:path';
import { readZip, safeEntryName } from './zip.mjs';

const HELP = `使い方: node tools/publish.mjs <zip かフォルダ> [オプション]

  <zip かフォルダ>   node tools/convert.mjs で作った <名前>-pwa.zip か、展開した app/ フォルダ
  --repo <名前>      作る GitHub のリポジトリの名前 (英数字と - _ .。既定: zip の名前から -pwa を除いたもの)
  --update           もうあるリポジトリの中身を入れ替える (作品を直したとき)
  --description <文> リポジトリの説明 (作るときだけ)
  --yes              本当に作って公開する。付けないときは、することを表示するだけ

リポジトリは Public (だれでも見られる) で作り、GitHub Pages を main ブランチのいちばん上で有効にする。
公開の URL は https://<GitHub のユーザー名>.github.io/<リポジトリ名>/`;

const REQUIRED = ['index.html', 'manifest.webmanifest', 'sw.js', 'player.js', 'project.sb3', 'scaffolding-min.js'];
const MAX_FILE = 95 * 1024 * 1024; // GitHub は 1 ファイル 100 MB まで
const MARK = '.sb3-to-pwa'; // この道具で公開したリポジトリの目印 (--update はこれがあるリポジトリだけ)

class UserError extends Error {}
const fail = (msg) => { throw new UserError(msg); };

function run(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
  } catch (e) {
    if (e.code === 'ENOENT') fail(`${cmd} が見つかりません。${cmd === 'gh' ? 'GitHub CLI (https://cli.github.com/) を入れてください' : 'Git を入れてください'}`);
    const err = new Error(`${cmd} ${args.join(' ')} が失敗しました: ${(e.stderr || e.message || '').toString().trim()}`);
    err.stderr = (e.stderr || '').toString();
    throw err;
  }
}
const gh = (...args) => run('gh', args);
const ghJson = (...args) => JSON.parse(gh(...args));
function ghExists(path) {
  try { gh('api', path); return true; } catch (e) { if (/HTTP 404|Not Found/i.test(e.stderr || e.message)) return false; throw e; }
}

function readFolder(dir) {
  const files = {};
  const walk = (d) => {
    for (const ent of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) { if (ent.name !== '.git') walk(p); continue; }
      const name = safeEntryName(relative(dir, p).split(sep).join('/'));
      if (name) files[name] = readFileSync(p);
    }
  };
  walk(dir);
  return files;
}

// フォルダごと zip にされていたら (top/index.html)、いちばん上をはずす
function stripTop(files) {
  if (files['index.html']) return files;
  const tops = new Set(Object.keys(files).map((n) => n.split('/')[0]));
  if (tops.size === 1) {
    const [top] = tops;
    if (files[`${top}/index.html`]) return Object.fromEntries(Object.entries(files).map(([n, b]) => [n.slice(top.length + 1), b]));
  }
  return files;
}

function writeFiles(dir, files) {
  for (const [name, data] of Object.entries(files)) {
    const p = resolve(dir, name);
    if (!p.startsWith(resolve(dir) + sep)) fail(`使えない名前があります: ${name}`);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  }
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: { repo: { type: 'string' }, update: { type: 'boolean', default: false }, description: { type: 'string' }, yes: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' } },
    });
  } catch (e) { fail(`${e.message}\n\n${HELP}`); }
  const o = args.values;
  if (o.help) { console.log(HELP); return 0; }
  if (args.positionals.length !== 1) fail(`公開する zip かフォルダを 1 つ指定してください\n\n${HELP}`);

  // --- 1. 中身を読んで確かめる ---
  const src = resolve(args.positionals[0]);
  if (!existsSync(src)) fail(`見つかりません: ${src}`);
  const isDir = statSync(src).isDirectory();
  if (!isDir && !/\.zip$/i.test(src)) fail('node tools/convert.mjs で作った .zip か、展開したフォルダを指定してください');
  const files = stripTop(isDir ? readFolder(src) : readZip(readFileSync(src)));
  delete files[MARK];
  delete files['.nojekyll'];
  const missing = REQUIRED.filter((f) => !files[f]);
  if (missing.length) fail(`sb3-to-pwa で作った PWA ではないようです (${missing.join('・')} がありません)`);
  for (const [n, b] of Object.entries(files)) if (b.length > MAX_FILE) fail(`${n} が大きすぎます (GitHub は 1 ファイル 100 MB まで)`);
  let man;
  try { man = JSON.parse(files['manifest.webmanifest'].toString('utf8')); } catch { fail('manifest.webmanifest が読めません'); }
  const total = Object.values(files).reduce((n, b) => n + b.length, 0);

  const defaultRepo = basename(isDir && basename(src) === 'app' ? dirname(src) : src).replace(/\.zip$/i, '').replace(/-pwa$/i, '');
  const repo = o.repo ?? defaultRepo;
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) fail(`リポジトリの名前は英数字と - _ . だけにしてください (--repo で指定。いま: ${repo})`);

  // --- 2. GitHub のアカウントとリポジトリを確かめる ---
  let owner;
  try { owner = gh('api', 'user', '-q', '.login'); } catch (e) {
    if (e instanceof UserError) throw e;
    fail('GitHub にログインしていません。使う人が自分で `gh auth login` を実行してから、もう一度実行してください');
  }
  if (repo.toLowerCase() === `${owner}.github.io`.toLowerCase()) fail(`${repo} はアカウントのホームページ用の名前なので使いません。別の名前にしてください`);
  const full = `${owner}/${repo}`;
  const exists = ghExists(`repos/${full}`);
  if (exists && !o.update) fail(`${full} はもうあります。作品を直して入れ替えるときは --update を付けます。別のアプリなら --repo で別の名前にしてください`);
  if (!exists && o.update) fail(`${full} はまだありません。はじめて公開するときは --update を外します`);
  // 入れ替えてよいのは、この道具で公開したリポジトリ (目印のファイルがあるもの) だけ。ほかのリポジトリは消さない
  if (exists && !ghExists(`repos/${full}/contents/${MARK}`)) fail(`${full} は sb3-to-pwa で公開したリポジトリではありません (目印の ${MARK} がありません)。中身を消さないように止めました。--repo で別の名前にしてください`);
  const url = `https://${owner.toLowerCase()}.github.io/${repo}/`;

  console.log(`アプリ: ${man.name || '?'} (${Object.keys(files).length} ファイル・${(total / 1024 / 1024).toFixed(1)} MB)`);
  console.log(`元: ${relative(process.cwd(), src) || src}`);
  console.log(`リポジトリ: https://github.com/${full} (${exists ? 'あるものの中身を入れ替える' : 'Public で新しく作る'})`);
  console.log(`公開の URL: ${url}`);
  console.log('注意: インターネットに公開され、だれでも見られます。作品の中の名前・画像・音に、本名や顔写真などが入っていないか確かめてください。');
  if (!o.yes) {
    console.log('\nまだ何もしていません。公開してよければ、同じコマンドに --yes を付けて実行します。');
    return 0;
  }

  // --- 3. リポジトリを作る (か中身を入れ替える) ---
  const work = mkdtempSync(join(tmpdir(), 'sb3-pwa-publish-'));
  try {
    const git = (...a) => run('git', ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', ...a], { cwd: work });
    if (exists) {
      gh('repo', 'clone', full, work, '--', '--depth', '1');
      for (const ent of readdirSync(work)) if (ent !== '.git') rmSync(join(work, ent), { recursive: true, force: true });
    } else {
      git('init', '-q', '-b', 'main');
    }
    writeFiles(work, files);
    writeFileSync(join(work, '.nojekyll'), ''); // Pages がファイルを加工しないように
    writeFileSync(join(work, MARK), 'このリポジトリは sb3-to-pwa (node tools/publish.mjs) で公開しました。--update で中身を入れ替えます。\n');
    git('add', '-A');
    if (!git('status', '--porcelain')) {
      console.log('ok   中身は前と同じなので、入れ替えるものはありません');
    } else {
      git('commit', '-q', '-m', `${exists ? '作品を入れ替え' : '公開'}: ${man.name || repo}`);
      if (exists) {
        git('push', '-q', 'origin', 'HEAD');
        console.log(`ok   ${full} の中身を入れ替えました`);
      } else {
        const desc = o.description ?? `${man.name || repo} (Scratch の作品を sb3-to-pwa でアプリにしたもの)`;
        gh('repo', 'create', full, '--public', '--description', desc, '--homepage', url, '--source', work, '--push');
        console.log(`ok   https://github.com/${full} を作りました`);
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  // --- 4. GitHub Pages を有効にして、公開されるのを待つ ---
  if (!ghExists(`repos/${full}/pages`)) {
    gh('api', '-X', 'POST', `repos/${full}/pages`, '-f', 'source[branch]=main', '-f', 'source[path]=/');
    console.log('ok   GitHub Pages を有効にしました');
  }
  const head = gh('api', `repos/${full}/commits/main`, '-q', '.sha');
  let status = '';
  for (let i = 0; i < 60; i++) { // 最大 5 分
    await sleep(5000);
    try {
      const b = ghJson('api', `repos/${full}/pages/builds/latest`);
      status = b.status;
      if (b.status === 'errored') fail(`GitHub Pages の公開に失敗しました: ${(b.error && b.error.message) || '?'}`);
      if (b.status === 'built' && b.commit === head) break;
    } catch (e) { if (e instanceof UserError) throw e; }
  }
  let live = false;
  for (let i = 0; i < 24 && !live; i++) { // 反映まで最大 2 分
    try {
      const res = await fetch(url + 'manifest.webmanifest', { cache: 'no-store' });
      live = res.ok && (await res.text()).includes(JSON.stringify(man.name || '').slice(1, -1));
    } catch {}
    if (!live) await sleep(5000);
  }
  if (!live) {
    console.log(`WARN まだ開けません (Pages の状態: ${status || '不明'})。数分待ってから ${url} を開いてください`);
    return 2;
  }
  console.log(`ok   公開しました: ${url}`);
  console.log('iPhone: Safari で開く → 共有ボタン → ホーム画面に追加。Android: Chrome で開く → メニュー → ホーム画面に追加');
  if (exists) console.log('前の版を入れているスマホは、アプリを一度閉じて開き直すと新しい版に入れ替わります');
  return 0;
}

main().then((code) => process.exit(code), (e) => {
  console.error('ERR ' + (e instanceof UserError ? e.message : e.message || e));
  process.exit(1);
});
