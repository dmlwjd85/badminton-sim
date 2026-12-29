/** 모드 고르기 카드 안의 움직이는 그림 (배드민턴): 관전 = 네트 너머로 오가는 랠리(왼쪽 위는 '중계' 딱지 자리라 비워 둬요), 플레이 = 동그라미에 맞춰 스매시하는 내 선수 */
import { ANIM, Athlete, lookOf, kitOf, shadow, ring, arrow, drawProp } from './pixel/athleteSprites.js';
import { drawNet, shuttleSprite } from './pixel/bdCourt.js';
import { paintRoom, paintPad } from './play/modePick.js';

const RIGHT = Math.PI / 2; const LEFT = -Math.PI / 2; const ROOM = { wall: '#2b2a4c', floor: '#1b7a55', light: '#208a60', line: 'rgba(244,248,244,.75)' };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)); const lerp = (a, b, k) => a + (b - a) * clamp(k);
const cast = new Map(); // 다시 그려도 같은 선수를 계속 써요
function man(p, hex, num) { const key = `${p.id || p.name}|${hex}|${num}`; if (!cast.has(key)) { if (cast.size > 12) cast.clear(); cast.set(key, new Athlete(p, lookOf(p), kitOf(hex, { num }))); } return cast.get(key); }
const own = (p, n) => (p.hand === 'L' && ANIM[`${n}L`] ? `${n}L` : n); // 왼손잡이는 왼손 동작으로
/** 그 순간의 선수: acts = [[동작, 닿는 때]], 없으면 base를 이어서 */
function put(g, s, A, x, y, q, yaw, base, acts = []) {
  const a = acts.map(([n, hit]) => { const k = own(A.p, n); return [k, hit - ANIM[k].dur * ANIM[k].hit]; }).find(([n, at]) => q >= at && q < at + ANIM[n].dur); A.act = a ? { name: a[0], t0: a[1], dur: ANIM[a[0]].dur, yaw } : null; A.turn(yaw, true); const n = own(A.p, base); A.name = n; const B = ANIM[n]; A.phase = B.stride ? ((((x / B.stride) * (yaw === LEFT ? -1 : 1)) % 1) + 1) % 1 : (q / B.dur) % 1;
  drawProp(g, shadow(20, 7), x * s, y * s, s); A.draw(g, q, x * s, y * s, s);
}
/** 셔틀: (x, y) 바닥 자리, z 높이, (dx, dz) 날아가는 쪽 */
const bird = (g, s, x, y, z, dx, dz) => { drawProp(g, shadow(7, 3), x * s, y * s, s); drawProp(g, shuttleSprite(Math.atan2(-dz, dx), 0.8), x * s, (y - z) * s, s); };

/* 랠리: [치는 때, 누가, 동작, 앞으로 몇 칸, 높이, 다음 공이 뜨는 높이] */
const RALLY = [[0.4, 0, 'bLift', 11, 13, 19], [1.45, 1, 'bSmash', 7, 42, 0], [1.85, 0, 'bBlock', 12, 19, 13], [2.6, 1, 'bNet', 12, 20, 12], [3.35, 0, 'bLift', 11, 13, 20], [4.4, 1, 'bOver', 7, 42, 5]]; const LOOP = 5;

/** o: { a, b: 두 선수, me: 내 선수, A, B, mine: 팀 색 } */
export function badmintonScenes(o) {
  return {
    watch(g, s, W, H, t) {
      const q = t % LOOP; const y = H - 9; const xa = W * 0.37; const xb = W * 0.86; const nx = W * 0.615; paintRoom(g, s, W, H, { ...ROOM, boards: [o.A, '#17263f', o.B, '#17263f'] }); const sc = { s, dpr: 1, orient: 'landscape', toScreen: (u, v) => [nx * s, lerp(H - 24, H - 5, v) * s] }; drawNet(g, sc, 'back', 0);
      const at = ([, who, , f, z]) => [who ? xb - f : xa + f, z]; let i = RALLY.length - 1; RALLY.forEach((r, k) => { if (q >= r[0]) i = k; }); const from = RALLY[i]; const to = RALLY[(i + 1) % RALLY.length]; const t0 = q < RALLY[0][0] ? from[0] - LOOP : from[0]; const t1 = to[0] + (i === RALLY.length - 1 && q >= RALLY[0][0] ? LOOP : 0); const k = (q - t0) / (t1 - t0); const [x0, z0] = at(from); const [x1, z1] = at(to); const z = lerp(z0, z1, k) + 4 * from[5] * k * (1 - k);
      const acts = (who) => RALLY.filter((r) => r[1] === who).map((r) => [r[2], r[0]]); put(g, s, man(o.b, o.B, 2), xb, y, q, LEFT, 'bReady', acts(1)); put(g, s, man(o.a, o.A, 1), xa, y, q, RIGHT, 'bReady', acts(0)); drawNet(g, sc, 'front', 0); bird(g, s, lerp(x0, x1, k), y, z, x1 - x0, z1 - z0 + 4 * from[5] * (1 - 2 * k));
    },
    play(g, s, W, H, t) {
      const q = t % 3.6; const y = H - 9; const a = W * 0.33; const b = W * 0.48; const HIT = 1.25; paintRoom(g, s, W, H, { ...ROOM, boards: [o.mine, '#17263f'] }); const back = q > 2.6 && q < 3.4; const x = q < 2.6 ? lerp(a, b, q / 0.75) : lerp(b, a, (q - 2.6) / 0.8); const M = man(o.me, o.mine, 1); const near = clamp((HIT - q) / 0.95);
      const c = q > HIT - 0.12 && q < HIT + 0.2 ? '#4ade80' : '#fde047'; drawProp(g, ring(c, 26, 11), x * s, y * s, s); if (q > 0.3 && q < HIT) { g.beginPath(); g.ellipse(x * s, y * s, (13 + near * 24) * s, (5.5 + near * 10) * s, 0, 0, 7); g.lineWidth = 1.5 * s; g.strokeStyle = '#ffffff'; g.stroke(); }
      put(g, s, M, x, y, q, q > 1.75 && q < 2.6 ? 0 : back ? LEFT : RIGHT, q < 0.72 ? 'bRun' : back ? 'bRun' : q > 1.75 && q < 2.6 ? 'bFist' : 'bReady', [['bSmash', HIT]]); drawProp(g, arrow(), x * s, (y - 47 + Math.round(Math.sin(t * 5))) * s, s);
      if (q < HIT) { const k = clamp(q / HIT); bird(g, s, lerp(W * 0.86, b + 7, k), y, lerp(28, 42, k) + 4 * 9 * k * (1 - k), -30, 14 + 36 * (1 - 2 * k)); } else if (q < HIT + 0.42) { const k = (q - HIT) / 0.42; bird(g, s, lerp(b + 7, W + 12, k), y, lerp(42, 4, k), 60, -38); }
      paintPad(g, s, W, H, { kx: q < 0.72 ? 1 : back ? -1 : 0, hit: q > HIT - 0.1 && q < HIT + 0.25 ? 1 : 0 });
    },
  };
}
