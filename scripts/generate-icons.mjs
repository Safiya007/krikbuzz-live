import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createIconPng(size, radiusRatio, roundedBg = false) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;
  const r = size * radiusRatio;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      let R = 11, G = 16, B = 27, A = 255;

      if (roundedBg) {
        const corner = size * 0.18;
        const qx = Math.max(Math.abs(x - cx) - (cx - corner), 0);
        const qy = Math.max(Math.abs(y - cy) - (cy - corner), 0);
        if (Math.hypot(qx, qy) > corner) {
          A = 0;
        }
      }

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist <= r + 1.2) {
        const edge = Math.min(1, Math.max(0, r + 0.8 - dist));
        const nx = dx / r;
        const ny = dy / r;
        const light = Math.max(0, Math.min(1, 0.55 - nx * 0.35 - ny * 0.45));
        const spec = Math.pow(Math.max(0, 1 - Math.hypot(nx + 0.32, ny + 0.34) * 1.65), 2.4);

        let bR = Math.round(115 + light * 95 + spec * 55);
        let bG = Math.round(18 + light * 28 + spec * 45);
        let bB = Math.round(22 + light * 22 + spec * 45);

        const seamOffset = Math.abs(nx);
        const onVertical = Math.abs(ny) < 0.96;
        const dashMain = Math.sin(ny * 26) > -0.15;
        const dashSide = Math.sin(ny * 22 + 0.4) > 0.05;

        if (onVertical) {
          if (seamOffset < 0.025) {
            bR = 235; bG = 238; bB = 242;
          } else if (dashMain && seamOffset > 0.05 && seamOffset < 0.095) {
            bR = 248; bG = 250; bB = 252;
          } else if (dashSide && seamOffset > 0.135 && seamOffset < 0.175) {
            bR = 232; bG = 236; bB = 240;
          }
        }

        R = Math.round(R * (1 - edge) + bR * edge);
        G = Math.round(G * (1 - edge) + bG * edge);
        B = Math.round(B * (1 - edge) + bB * edge);
      }

      raw[idx] = Math.min(255, Math.max(0, R));
      raw[idx + 1] = Math.min(255, Math.max(0, G));
      raw[idx + 2] = Math.min(255, Math.max(0, B));
      raw[idx + 3] = A;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const pubDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(pubDir, { recursive: true });
fs.writeFileSync(path.join(pubDir, 'pwa-192x192.png'), createIconPng(192, 0.36, true));
fs.writeFileSync(path.join(pubDir, 'pwa-512x512.png'), createIconPng(512, 0.36, true));
fs.writeFileSync(path.join(pubDir, 'pwa-maskable-512x512.png'), createIconPng(512, 0.28, false));
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), createIconPng(180, 0.35, false));
console.log('Generated PWA PNG icons successfully.');
