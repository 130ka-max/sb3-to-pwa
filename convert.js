// sb3 → PWA の変換処理 (画面に依存しない部分)。JSZip は Scaffolding に入っているものを受け取って使う。

export const ASSET_SERVER = 'https://assets.scratch.mit.edu/internalapi/asset/';

const KEYBOARD_OPCODES = new Set(['event_whenkeypressed', 'sensing_keypressed']);

// TurboWarp の「高度な設定を保存する」でステージのコメントに書かれる設定を読む
export function readTwConfig(project) {
  const stage = project.targets.find((t) => t.isStage);
  for (const c of Object.values((stage && stage.comments) || {})) {
    const m = /(\{[\s\S]*\})\s*\/\/\s*_twconfig_/.exec(c.text || '');
    if (m) {
      try { return JSON.parse(m[1]); } catch { /* 壊れた設定は無いものとして扱う */ }
    }
  }
  return null;
}

// sb3 の中身は信用しない。数・真偽値だけを、決まった範囲で受け取る (出力の HTML に入るため)
const int = (v, def, min, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
};

export function playerConfig(tw) {
  const t = tw || {};
  const ro = t.runtimeOptions && typeof t.runtimeOptions === 'object' ? t.runtimeOptions : {};
  const runtimeOptions = {};
  // 「クローンの制限を解除」は JSON で Infinity を書けないので null や大きな数で保存される
  if ('maxClones' in ro) runtimeOptions.maxClones = ro.maxClones === null || Number(ro.maxClones) > 1e6 ? 1e9 : int(ro.maxClones, 300, 1, 1e6);
  if ('miscLimits' in ro) runtimeOptions.miscLimits = !!ro.miscLimits;
  if ('fencing' in ro) runtimeOptions.fencing = !!ro.fencing;
  return {
    width: int(t.width, 480, 1, 4096),
    height: int(t.height, 360, 1, 4096),
    framerate: int(t.framerate, 30, 1, 250),
    turbo: !!t.turbo,
    interpolation: !!t.interpolation,
    hq: !!t.hq,
    runtimeOptions,
  };
}

// Scratch の素材の名前は「md5 32 桁.拡張子」。それ以外の名前はサーバーに問い合わせない
export const ASSET_NAME = /^[0-9a-f]{32}\.(svg|png|jpg|jpeg|bmp|gif|wav|mp3)$/i;
export const MAX_SB3_BYTES = 200 * 1024 * 1024;
const MAX_FETCH = 300;

export function assetNames(project) {
  const names = new Set();
  for (const t of project.targets) {
    for (const a of [...(t.costumes || []), ...(t.sounds || [])]) {
      names.add(a.md5ext || `${a.assetId}.${a.dataFormat}`);
    }
  }
  return [...names];
}

export function usesKeyboard(project) {
  return project.targets.some((t) => Object.values(t.blocks || {}).some((b) => b && KEYBOARD_OPCODES.has(b.opcode)));
}

// sb3 を読み、抜けている素材 (Scratch の標準の音・画像など) を Scratch のサーバーから取って入れ直す
export async function loadSb3(JSZip, data, { fetchImpl = fetch } = {}) {
  if (data.byteLength > MAX_SB3_BYTES) throw new Error('ファイルが大きすぎます（200 MB まで）');
  let zip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new Error('sb3 ファイルとして読めません（.sb3 を選んでください）');
  }
  const pj = zip.file('project.json');
  if (!pj) throw new Error('project.json が入っていません（Scratch 3 / TurboWarp の .sb3 ではないようです）');
  const project = JSON.parse(await pj.async('string'));
  if (!Array.isArray(project.targets)) throw new Error('Scratch 3 の作品ではないようです（Scratch 2 の .sb2 は使えません）');

  const filled = [];
  const failed = [];
  for (const name of assetNames(project)) {
    if (zip.file(name)) continue;
    if (!ASSET_NAME.test(name) || filled.length + failed.length >= MAX_FETCH) {
      failed.push(name);
      continue;
    }
    try {
      const res = await fetchImpl(ASSET_SERVER + name + '/get/');
      if (!res.ok) throw new Error(String(res.status));
      zip.file(name, await res.arrayBuffer());
      filled.push(name);
    } catch {
      failed.push(name);
    }
  }
  const sb3 = filled.length
    ? await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } })
    : new Uint8Array(data);
  const tw = readTwConfig(project);
  return { project, tw, config: playerConfig(tw), filled, failed, sb3, keyboard: usesKeyboard(project) };
}

export function orientation({ width, height }) {
  if (height > width) return 'portrait';
  if (width > height) return 'landscape';
  return 'any';
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ファイル名に使える英数字だけの名前。日本語だけの名前なら既定名にする
export function slugify(s) {
  const a = String(s).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return a || 'scratch-app';
}

export async function shortHash(...parts) {
  const enc = new TextEncoder();
  const bufs = parts.map((p) => (typeof p === 'string' ? enc.encode(p) : p));
  const all = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const b of bufs) { all.set(b, o); o += b.length; }
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', all));
  return [...h.slice(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function manifest({ name, shortName, bg, theme, config }) {
  return {
    name,
    short_name: shortName,
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: orientation(config),
    background_color: bg,
    theme_color: theme,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

// <script type="application/json"> の中に入れても閉じタグ等で抜け出せない JSON
export function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const COLOR = /^#[0-9a-f]{6}$/i;

export function fill(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in values ? values[k] : m));
}

// PWA 一式の zip を作る。files: { indexTemplate, swTemplate, readmeTemplate, scaffolding, licenses: {name: text} }
export async function buildPwaZip(JSZip, { loaded, settings, icons, files }) {
  const { name, shortName, bg, theme } = settings;
  if (!COLOR.test(bg) || !COLOR.test(theme)) throw new Error('色は #rrggbb の形で指定してください');
  // 読み込み後に書き換えられていても、出力には範囲を確かめた値だけを使う
  const config = playerConfig(loaded.config);
  const version = await shortHash(loaded.sb3, JSON.stringify(settings), JSON.stringify(config));
  const id = fileBase(settings) + '-' + version.slice(0, 4);
  const html = fill(files.indexTemplate, {
    TITLE: escapeHtml(name),
    SHORT_NAME: escapeHtml(shortName),
    THEME: theme,
    BG: bg,
    CONFIG_JSON: safeJson({ ...config, id }),
  });
  const zip = new JSZip();
  zip.file('index.html', html);
  zip.file('player.js', files.playerScript);
  zip.file('sw.js', fill(files.swTemplate, { VERSION: version }));
  zip.file('manifest.webmanifest', JSON.stringify(manifest({ name, shortName, bg, theme, config }), null, 2) + '\n');
  zip.file('project.sb3', loaded.sb3);
  zip.file('scaffolding-min.js', files.scaffolding);
  zip.file('README.txt', fill(files.readmeTemplate, { TITLE: name }));
  for (const [file, data] of Object.entries(icons)) zip.file('icons/' + file, data);
  for (const [file, text] of Object.entries(files.licenses)) zip.file('LICENSES/' + file, text);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { blob, version, filename: fileBase(settings) + '-pwa.zip' };
}

// zip の名前。アプリ名が日本語だけなら、元の sb3 のファイル名から作る
export function fileBase({ name, shortName, sourceName = '' }) {
  for (const s of [name, shortName, sourceName.replace(/\.sb3$/i, '')]) {
    const a = slugify(s);
    if (a !== 'scratch-app') return a;
  }
  return 'scratch-app';
}
