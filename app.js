// 変換ツールの画面の操作。変換そのものは convert.js。
import { loadSb3, buildPwaZip, escapeHtml } from './convert.js';

const $ = (s) => document.querySelector(s);
const JSZip = Scaffolding.JSZip;
const ICON_SIZES = { 'icon-512.png': 512, 'icon-192.png': 192, 'apple-touch-icon.png': 180 };

const state = { loaded: null, fileName: '', player: null, iconImage: null, stageImage: null };

// ---------- 1. 作品を選ぶ ----------
const drop = $('#drop');
const fileInput = $('#file');
fileInput.addEventListener('change', () => fileInput.files[0] && openFile(fileInput.files[0]));
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f) openFile(f);
});

async function openFile(file) {
  const info = $('#file-info');
  info.hidden = false;
  info.innerHTML = '読み込み中…';
  try {
    const loaded = await loadSb3(JSZip, await file.arrayBuffer());
    state.loaded = loaded;
    state.fileName = file.name;
    state.stageImage = null;
    const base = file.name.replace(/\.sb3$/i, '');
    $('#name').value = base;
    $('#short-name').value = [...base].slice(0, 6).join('');
    $('#icon-text').value = [...base][0] || 'S';
    info.innerHTML = describe(file, loaded);
    $('#workspace').hidden = false;
    setPhoneShape(loaded.config);
    await startPreview();
    drawIconPreview();
  } catch (e) {
    $('#workspace').hidden = true;
    info.innerHTML = `<p class="err">${escapeText(e.message || e)}</p>`;
  }
}

// sb3 の中身 (ファイル名・素材の名前など) は信用しない。画面に出すときは必ず escapeText を通す
function describe(file, l) {
  const c = l.config;
  const items = [];
  items.push(l.tw
    ? `<li class="ok">ステージの大きさ: ${c.width}×${c.height}（TurboWarp の設定から読み取り）・${c.framerate} FPS</li>`
    : `<li class="warn">ステージの大きさ: ${c.width}×${c.height}（標準）。TurboWarp で大きさを変えたときは「高度な設定を保存する」を押してから保存し直してください</li>`);
  if (l.filled.length) items.push(`<li class="ok">作品に入っていなかった素材 ${l.filled.length} 個を Scratch のサーバーから取って入れました（オフラインでも使えるように）</li>`);
  if (l.failed.length) items.push(`<li class="err">素材 ${l.failed.length} 個が見つかりません（${escapeText(l.failed.slice(0, 5).join(', '))}${l.failed.length > 5 ? ' ほか' : ''}）。その音や画像は使えません</li>`);
  if (l.keyboard) items.push('<li class="warn">キーボードのブロックが使われています。スマホにはキーボードが無いので、そのブロックでは操作できません</li>');
  return `<p><strong>${escapeText(file.name)}</strong>（${(file.size / 1024).toFixed(0)} KB）</p><ul>${items.join('')}</ul>`;
}

const escapeText = escapeHtml;

// ---------- 3. プレビュー ----------
function setPhoneShape({ width, height }) {
  // 縦長の作品はスマホの形、横長の作品はそのままの比率で表示する
  const phone = document.querySelector('.phone');
  phone.style.aspectRatio = height > width ? '9 / 19.5' : `${width} / ${height}`;
}

async function startPreview() {
  const box = $('#preview');
  if (state.player) {
    state.player.vm.stopAll();
    state.player.vm.quit && state.player.vm.quit();
  }
  box.innerHTML = '';
  const c = state.loaded.config;
  const s = new Scaffolding.Scaffolding();
  s.width = c.width;
  s.height = c.height;
  s.resizeMode = 'preserve-ratio';
  s.setup();
  s.appendTo(box);
  s.vm.setFramerate(c.framerate);
  s.vm.setTurboMode(c.turbo);
  s.vm.setInterpolation(c.interpolation);
  s.vm.setRuntimeOptions(c.runtimeOptions);
  if (c.hq) s.renderer.setUseHighQualityRender(true);
  state.player = s;
  await s.loadProject(state.loaded.sb3.slice().buffer);
  document.querySelector('.phone').style.background = $('#bg').value;
  const btn = $('#preview-start');
  btn.hidden = false;
  btn.onclick = () => { btn.hidden = true; s.start(); };
}

$('#bg').addEventListener('input', () => { document.querySelector('.phone').style.background = $('#bg').value; });

// ---------- 2. アイコン ----------
const iconType = () => document.querySelector('input[name=icon-type]:checked').value;
for (const r of document.querySelectorAll('input[name=icon-type]')) {
  r.addEventListener('change', () => {
    for (const el of document.querySelectorAll('.icon-opts')) el.hidden = el.dataset.for !== iconType();
    drawIconPreview();
  });
}
for (const id of ['icon-text', 'icon-fg', 'icon-bg']) $('#' + id).addEventListener('input', drawIconPreview);
$('#icon-file').addEventListener('change', async () => {
  const f = $('#icon-file').files[0];
  state.iconImage = f ? await loadImage(URL.createObjectURL(f)) : null;
  drawIconPreview();
});
$('#snap').addEventListener('click', () => {
  state.player.renderer.requestSnapshot(async (url) => {
    state.stageImage = await loadImage(url);
    drawIconPreview();
  });
});

function loadImage(src) {
  return new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = src; });
}

// アイコンの真ん中 80% を大事な部分にする (Android の丸や角丸で切れないように)
function drawIcon(size) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const type = iconType();
  g.fillStyle = type === 'text' ? $('#icon-bg').value : $('#bg').value;
  g.fillRect(0, 0, size, size);
  if (type === 'text') {
    const t = $('#icon-text').value || '?';
    const n = [...t].length;
    g.fillStyle = $('#icon-fg').value;
    g.font = `700 ${size * (n === 1 ? 0.56 : n === 2 ? 0.4 : 0.28)}px system-ui, "Hiragino Sans", "Yu Gothic UI", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, size / 2, size * 0.53);
  } else if (type === 'image' && state.iconImage) {
    const im = state.iconImage;
    const k = Math.min((size * 0.8) / im.width, (size * 0.8) / im.height);
    g.drawImage(im, (size - im.width * k) / 2, (size - im.height * k) / 2, im.width * k, im.height * k);
  } else if (type === 'stage' && state.stageImage) {
    const im = state.stageImage;
    const sq = Math.min(im.width, im.height);
    g.drawImage(im, (im.width - sq) / 2, (im.height - sq) / 2, sq, sq, 0, 0, size, size);
  }
  return cv;
}

function drawIconPreview() {
  const g = $('#icon-canvas').getContext('2d');
  g.clearRect(0, 0, 180, 180);
  g.drawImage(drawIcon(180), 0, 0);
}

// ---------- 4. ダウンロード ----------
let filesCache = null;
async function templateFiles() {
  if (filesCache) return filesCache;
  const text = (p) => fetch(p).then((r) => { if (!r.ok) throw new Error(p); return r.text(); });
  const [indexTemplate, playerScript, swTemplate, readmeTemplate, scaffolding, lic1, lic2] = await Promise.all([
    text('template/index.html'), text('template/player.js'), text('template/sw.js'), text('template/README.txt'),
    fetch('vendor/scaffolding-min.js').then((r) => r.arrayBuffer()),
    text('vendor/scaffolding-LICENSE.txt'), text('vendor/scaffolding-min.js.LICENSE.txt'),
  ]);
  filesCache = {
    indexTemplate, playerScript, swTemplate, readmeTemplate, scaffolding,
    licenses: { 'scaffolding-LICENSE.txt': lic1, 'scaffolding-min.js.LICENSE.txt': lic2 },
  };
  return filesCache;
}

const toBlob = (cv) => new Promise((ok) => cv.toBlob(ok, 'image/png'));

$('#build').addEventListener('click', async () => {
  const btn = $('#build');
  const info = $('#build-info');
  const name = $('#name').value.trim();
  const shortName = $('#short-name').value.trim();
  info.hidden = false;
  if (!name || !shortName) { info.innerHTML = '<p class="err">アプリの名前と、ホーム画面に出る名前を入れてください</p>'; return; }
  if (iconType() === 'image' && !state.iconImage) { info.innerHTML = '<p class="err">アイコンの画像を選んでください</p>'; return; }
  if (iconType() === 'stage' && !state.stageImage) { info.innerHTML = '<p class="err">「いまのステージの画面を使う」を押してください</p>'; return; }
  btn.disabled = true;
  info.innerHTML = '作成中…';
  try {
    const icons = {};
    for (const [file, size] of Object.entries(ICON_SIZES)) icons[file] = await toBlob(drawIcon(size));
    const settings = { name, shortName, sourceName: state.fileName, bg: $('#bg').value, theme: $('#theme').value };
    const { blob, filename, version } = await buildPwaZip(JSZip, { loaded: state.loaded, settings, icons, files: await templateFiles() });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    info.innerHTML = `<p class="ok">${escapeText(filename)}（${(blob.size / 1024 / 1024).toFixed(1)} MB・版 ${version}）をダウンロードしました</p>`;
  } catch (e) {
    info.innerHTML = `<p class="err">作れませんでした: ${escapeText(e.message || e)}</p>`;
  } finally {
    btn.disabled = false;
  }
});
