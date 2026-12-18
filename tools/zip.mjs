// zip を読む (Node の zlib だけで。ほかの部品は入れない)。名前に .. や絶対パスがある zip は断る。
import { inflateRawSync } from 'node:zlib';

const MAX_TOTAL = 500 * 1024 * 1024;

export function safeEntryName(name) {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[a-zA-Z]:/.test(n) || n.split('/').some((p) => p === '..' || p === '.')) return null;
  return n;
}

// { 'index.html': Buffer, 'icons/icon-192.png': Buffer, ... } を返す (フォルダの項目は入れない)
export function readZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip ファイルとして読めません');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  let total = 0;
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip の目次が壊れています');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const raw = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + elen + clen;
    if (raw.endsWith('/')) continue;
    const name = safeEntryName(raw);
    if (!name) throw new Error(`zip の中に使えない名前があります: ${raw}`);
    total += usize;
    if (total > MAX_TOTAL) throw new Error('zip の中身が大きすぎます (500 MB まで)');
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('zip の中身が壊れています');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (method === 0) files[name] = Buffer.from(data);
    else if (method === 8) files[name] = inflateRawSync(data, { maxOutputLength: usize || undefined });
    else throw new Error(`この zip の圧縮の形式 (${method}) は読めません`);
  }
  return files;
}
