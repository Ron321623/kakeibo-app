// 依存なしでPWA用アイコン(PNG)を生成する: 黒の背景にピンク→イエローのグラデーションの「¥」
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// 座標は 0..1 の正規化。scale で記号の大きさを調整（maskable は小さめ）
function render(size, scale) {
  const bg = [0x09, 0x09, 0x0d];
  const top = [0xff, 0x3d, 0x8b], bottom = [0xff, 0xd2, 0x3f];
  const c = (v) => 0.5 + (v - 0.5) * scale;
  const segs = [
    [0.30, 0.22, 0.50, 0.50], [0.70, 0.22, 0.50, 0.50], // 上のV字
    [0.50, 0.50, 0.50, 0.80],                           // 縦棒
    [0.33, 0.55, 0.67, 0.55], [0.33, 0.68, 0.67, 0.68], // 横棒2本
  ].map((s) => s.map(c));
  const w = 0.085 * scale / 2;
  const SS = 4;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = (x + (sx + 0.5) / SS) / size, py = (y + (sy + 0.5) / SS) / size;
        if (segs.some((s) => segDist(px, py, ...s) <= w)) hit++;
      }
      const a = hit / (SS * SS);
      const g = Math.min(1, Math.max(0, (y / size - 0.2) / 0.6));
      const fg = top.map((v, i) => v + (bottom[i] - v) * g);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(bg[i] * (1 - a) + fg[i] * a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', render(192, 1));
writeFileSync('public/icons/icon-512.png', render(512, 1));
writeFileSync('public/icons/icon-maskable-512.png', render(512, 0.75));
writeFileSync('public/icons/apple-touch-icon.png', render(180, 1));
console.log('icons generated');
