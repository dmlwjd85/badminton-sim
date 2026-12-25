/** 배드민턴 도트 경기장: 바닥, 네트, 심판 의자, 셔틀콕 */
import { ramp } from './athleteDraw.js';
import { bayer, mixHex } from './athleteSprites.js';

const L = 13.4; const W = 6.1; const S_IN = 0.46; const SHORT = 1.98; const LONG = 0.76;
export const NET_H = 27; // 네트 높이(도트 칸)
const WOOD = ramp('#8a5a38', 0.5); const LINE = [244, 248, 244]; const LINE2 = [186, 214, 200];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

export function paintBdFloor(scene, a) {
  const cw = Math.ceil(scene.W / a); const ch = Math.ceil(scene.H / a); const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); const d = g.createImageData(cw, ch); const r = scene.rect; const port = scene.orient === 'portrait';
  const half = (hex) => ramp(mixHex('#1f8a5f', hex, 0.2), 0.5); const HA = half(scene.kits.A.hex); const HB = half(scene.kits.B.hex); const MAT = ramp('#14533f', 0.5); const mU = (L / (port ? r.h : r.w)) * a; const mV = (W / (port ? r.w : r.h)) * a; const near = (v, at, w) => Math.abs(v - at) < w * 0.95;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const px = (x + 0.5) * a; const py = (y + 0.5) * a; let u = port ? (1 - (py - r.y0) / r.h) * L : ((px - r.x0) / r.w) * L; let v = port ? ((px - r.x0) / r.w) * W : ((py - r.y0) / r.h) * W; if (scene.flip) { u = L - u; v = W - v; } const b = bayer(x, y) - 0.5; let col;
    if (u > 0 && u < L && v > 0 && v < W) {
      let glow = 0; [2.6, 6.7, 10.8].forEach((q) => { glow = Math.max(glow, 1 - ((u - q) ** 2) / 5 - ((v - W / 2) ** 2) / 7); }); const lvl = 2.45 + glow * 0.75 + b * 0.5 - Math.max(0, Math.abs(v / W - 0.5) - 0.38) * 3; col = (u < L / 2 ? HA : HB)[Math.max(1, Math.min(4, Math.round(lvl)))];
      const n = Math.abs(u - L / 2); const line = u < mU * 1.4 || u > L - mU * 1.4 || v < mV * 1.4 || v > W - mV * 1.4 || near(v, S_IN, mV) || near(v, W - S_IN, mV) || near(n, SHORT, mU) || near(n, L / 2 - LONG, mU) || (near(v, W / 2, mV) && n > SHORT); if (line) col = lvl > 2.5 ? LINE : LINE2;
      if (n < 0.16) col = mix(col, [6, 24, 22], 0.38); // 네트 그림자
    } else {
      const du = Math.max(-u, u - L, 0); const dv = Math.max(-v, v - W, 0);
      if (du < 0.62 && dv < 0.5) col = MAT[Math.max(1, Math.min(4, Math.round(2.5 + b * 0.5)))]; else {
        const plank = Math.floor((port ? x : y) / 6); const along = port ? y : x; const seam = (port ? x : y) % 6 === 0 || (along + plank * 29) % 58 === 0; const lvl = 2.3 + b * 0.55 + ((plank * 5) % 4 === 0 ? 0.35 : 0) - Math.min(1.1, Math.hypot(du, dv) / 4); col = WOOD[Math.max(0, Math.min(4, Math.round(lvl)))]; if (seam) col = mix(col, WOOD[0], 0.4); if (du < 0.62 + mU * 1.5 && dv < 0.5 + mV * 1.5) col = WOOD[0]; col = mix(col, [28, 26, 52], 0.34);
      }
    }
    const i = (y * cw + x) * 4; d.data[i] = col[0]; d.data[i + 1] = col[1]; d.data[i + 2] = col[2]; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c;
}

/** 네트. part: 'all'(세로 화면: 앞뒤 순서에 맞춰 한 번에), 'back'·'front'(가로 화면) */
export function drawNet(ctx, sc, part, wave) {
  const { s, dpr: D } = sc; const P = (y) => { const [X, Y] = sc.toScreen(0.5, y); return [Math.round(X * D), Math.round(Y * D)]; }; let [x0, y0] = P(-0.03); let [x1, y1] = P(1.03); if (x0 > x1 || y0 > y1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; } const H = NET_H * s; const ink = '#1b1626';
  const post = (x, y) => { ctx.fillStyle = ink; ctx.fillRect(x - 2 * s, y - H - 2 * s, 4 * s, H + 4 * s); ctx.fillStyle = '#e2e8f0'; ctx.fillRect(x - s, y - H - s, s, H + 2 * s); ctx.fillStyle = '#94a3b8'; ctx.fillRect(x, y - H - s, s, H + 2 * s); ctx.fillStyle = ink; ctx.fillRect(x - 4 * s, y + s, 8 * s, 3 * s); ctx.fillStyle = '#475569'; ctx.fillRect(x - 3 * s, y + s, 6 * s, s); };
  const jig = (k) => (wave > 0 ? Math.round(Math.sin(k * 0.9 + wave * 30) * 1.6 * wave) * s : 0);
  if (sc.orient === 'portrait') {
    ctx.fillStyle = 'rgba(8,20,24,0.2)'; ctx.fillRect(x0, y0 - H, x1 - x0, H - 9 * s); ctx.fillStyle = 'rgba(232,240,248,0.34)'; for (let x = x0 + 3 * s, k = 0; x < x1; x += 3 * s, k++) ctx.fillRect(x + jig(k), y0 - H, s, H - 9 * s); for (let y = y0 - H + 3 * s; y < y0 - 9 * s; y += 3 * s) ctx.fillRect(x0, y, x1 - x0, s);
    ctx.fillStyle = ink; ctx.fillRect(x0, y0 - H - 2 * s, x1 - x0, 5 * s); ctx.fillStyle = '#ffffff'; ctx.fillRect(x0, y0 - H - s, x1 - x0, 2 * s); ctx.fillStyle = '#cbd5e1'; ctx.fillRect(x0, y0 - H + s, x1 - x0, s); post(x0, y0); post(x1, y1); return;
  }
  if (part === 'back') { post(x0, y0); return; }
  ctx.fillStyle = 'rgba(8,20,24,0.28)'; ctx.fillRect(x0 - s, y0 - H, 3 * s, y1 - y0 + H - 9 * s); ctx.fillStyle = 'rgba(232,240,248,0.55)'; for (let y = y0 - H, k = 0; y < y1 - 9 * s; y += 3 * s, k++) ctx.fillRect(x0 - s + jig(k), y, 3 * s, s);
  ctx.fillStyle = ink; ctx.fillRect(x0 - 2 * s, y0 - H - s, 4 * s, y1 - y0 + 2 * s); ctx.fillStyle = '#ffffff'; ctx.fillRect(x0 - s, y0 - H, 2 * s, y1 - y0); post(x1, y1);
}

/** 심판 의자 (사람은 따로 그려 앉혀요): (x, y) = 의자 다리 앞 가운데, 앉는 높이 20칸 */
export function drawChair(ctx, x, y, s) {
  const R = (a, b, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x) + a * s, Math.round(y) + b * s, w * s, h * s); }; R(-10, -31, 20, 33, '#1b1626'); R(-9, -30, 18, 10, '#2563eb'); R(-9, -30, 18, 1, '#60a5fa'); R(-9, -20, 18, 3, '#1e40af'); R(-9, -17, 18, 18, '#14223a'); R(-9, -17, 2, 18, '#cbd5e1'); R(7, -17, 2, 18, '#94a3b8'); R(-7, -12, 14, 2, '#94a3b8'); R(-7, -5, 14, 2, '#94a3b8');
}

/* ───── 셔틀콕: 24방향 × 크기별로 한 번만 그려 둬요 ───── */
const sprites = new Map();
/** ang: 날아가는 쪽(코르크가 앞), k: 크기 배수(높이 뜰수록 커짐) */
export function shuttleSprite(ang, k) {
  const ai = ((Math.round((ang / (Math.PI * 2)) * 24) % 24) + 24) % 24; const ki = Math.max(4, Math.min(14, Math.round(k * 5))); const key = ai * 100 + ki; let c = sprites.get(key); if (c) return c; const z = ki / 5; const th = (ai / 24) * Math.PI * 2; const ux = Math.cos(th); const uy = Math.sin(th);
  const rc = 1.75 * z; const len = 6.4 * z; const n = Math.ceil((len + rc) * 2.3) + 5; const m = n / 2; c = document.createElement('canvas'); c.width = n; c.height = n; const g = c.getContext('2d'); const d = g.createImageData(n, n);
  const at = (x, y) => { const X = x + 0.5 - m; const Y = y + 0.5 - m; const p = X * ux + Y * uy - len * 0.35; const q = -X * uy + Y * ux; if (p * p + q * q <= rc * rc) return q < -rc * 0.25 ? [255, 255, 255] : q > rc * 0.5 ? [196, 186, 170] : [240, 234, 220]; if (p < 0 && p > -rc * 1.25 && Math.abs(q) < rc * 0.95) return [220, 60, 70]; const f = -p / len; if (f > 0.12 && f <= 1 && Math.abs(q) < rc * 0.75 + (len * 0.42 - rc * 0.2) * f) { const w = rc * 0.75 + (len * 0.42 - rc * 0.2) * f; const v = (q / w) * 2.5; return Math.abs(v - Math.round(v)) < 0.16 / Math.max(0.6, z * 0.6) ? [168, 186, 212] : q > w * 0.45 ? [214, 224, 240] : [255, 255, 255]; } return null; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = at(x, y); if (!v && (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1))) v = [27, 22, 38]; if (v) { const i = (y * n + x) * 4; d.data[i] = v[0]; d.data[i + 1] = v[1]; d.data[i + 2] = v[2]; d.data[i + 3] = 255; } }
  g.putImageData(d, 0, 0); sprites.set(key, c); return c;
}
