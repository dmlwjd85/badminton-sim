/**
 * 직접 뛰는 배드민턴: 셔틀의 실제 움직임(공기 저항)을 계산하는 실시간 엔진
 *
 * - 좌표(m): x 0(A팀 끝선) ~ 6.7(네트) ~ 13.4(B팀 끝선), y 0 ~ 6.1(폭), z 높이
 * - 셔틀은 처음엔 빠르다가 금세 느려지고 끝에서 툭 떨어져요 (속도 제곱에 비례하는 저항, 끝속도 약 7.9m/s)
 * - 치는 사람은 닿는 곳까지 달려가 스윙 시간을 두고 쳐요. 겨눈 곳에 '솜씨·타이밍·자세'만큼 오차가 섞여 네트에 걸리거나 아웃이 나요
 * - 사람은 한 명만 조작하고, 짝과 상대는 컴퓨터가 움직여요
 *
 * 화면에는 acts(누가 언제 어떤 동작)와 events(무슨 일이 있었는지)로 알려 줘요.
 */
import { SHOTS, serveInfo, applyPoint, gameWinner, strokeSide, backhandDir } from '../rally.js';
import { mulberry } from './bdMatch.js';

export const L = 13.4; export const W = 6.1; export const NET = 6.7; export const NET_H = 1.55;
const G = 9.8; const VT2 = 62; const DT = 1 / 120; const SIN = 0.46; const LEAD = 0.2; // 단추를 누르고 라켓이 닿기까지
const SHORT = 1.98; const LONG = 0.76;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v); const hyp = Math.hypot; const lerp = (a, b, k) => a + (b - a) * k;
const other = (s) => (s === 'A' ? 'B' : 'A'); const fwd = (s) => (s === 'A' ? 1 : -1);
const FAST = new Set(['smash', 'kill', 'drive', 'push']);

/** 난이도: scale 경기 빠르기, foe 상대 능력치, foeSp 상대 발, noise 상대 오차, react 상대가 알아채는 시간, smash 상대 스매시 세기, auto 셔틀 쪽으로 저절로 뛰어 주기, mag 닿게 끌어 주기, win 타이밍 여유, help 못 눌러도 약하게 넘겨 줌 */
export const LEVELS = {
  easy: { label: '쉬움', scale: 0.78, foe: 0.92, foeSp: 0.92, noise: 1.2, react: 0.32, smash: 0.8, atk: 0.75, auto: 1, mag: 0.85, win: 1.8, help: true },
  normal: { label: '보통', scale: 0.9, foe: 0.93, foeSp: 0.93, noise: 1.15, react: 0.29, smash: 0.9, atk: 0.9, auto: 0.72, mag: 0.6, win: 1.3 },
  hard: { label: '어려움', scale: 1, foe: 0.99, foeSp: 0.98, noise: 1, react: 0.26, smash: 1, atk: 1.1, auto: 0, mag: 0.45, win: 1 },
};

/** 샷마다 날리는 법. sp: 세기를 정하고 각도를 찾음, ang: 각도를 정하고 세기를 찾음, clr: 네트 위 여유(m), k: 어려움 */
const FLY = {
  smash: { sp: 36, clr: 0.13, k: 1.05 }, kill: { sp: 25, clr: 0.18, k: 0.9 }, drive: { sp: 23, clr: 0.17, k: 1 }, push: { sp: 15.5, clr: 0.2, k: 0.9 },
  drop: { ang: -0.08, clr: 0.17, k: 0.9 }, net: { ang: 0.72, clr: 0.13, k: 0.85 }, block: { ang: 0.36, clr: 0.18, k: 1 },
  clear: { ang: 0.5, clr: 1, k: 1 }, lift: { ang: 0.86, clr: 1, k: 0.9 }, serveShort: { ang: 0.16, clr: 0.13, k: 0.55 }, serveLong: { ang: 0.96, clr: 1, k: 0.6 }, flick: { ang: 0.66, clr: 1, k: 0.7 },
};

/* ───── 셔틀 날아가는 길 ───── */
function trace(z0, ang, sp) {
  const H = [0]; const Z = [z0]; let vh = sp * Math.cos(ang); let vz = sp * Math.sin(ang); let h = 0; let z = z0;
  for (let i = 0; i < 700; i++) { const k = (G * hyp(vh, vz)) / VT2; vh -= k * vh * DT; vz -= (G + k * vz) * DT; h += vh * DT; z += vz * DT; H.push(h); Z.push(Math.max(0, z)); if (z <= 0) break; } return { H, Z };
}
/** 떨어지는 거리와 네트(hn) 위 높이만 빠르게 */
function probe(z0, ang, sp, hn) {
  let vh = sp * Math.cos(ang); let vz = sp * Math.sin(ang); let h = 0; let z = z0; let zn = null; const dt = 1 / 90;
  for (let i = 0; i < 520; i++) { const k = (G * hyp(vh, vz)) / VT2; vh -= k * vh * dt; vz -= (G + k * vz) * dt; const h1 = h + vh * dt; const z1 = z + vz * dt; if (zn == null && h1 >= hn) zn = z + ((z1 - z) * (hn - h)) / (h1 - h || 1); h = h1; z = z1; if (z <= 0) break; } return { land: h, zn: zn ?? -1 };
}
function speedFor(ang, z0, D) { let a = 0.5; let b = 95; for (let i = 0; i < 15; i++) { const m = (a + b) / 2; if (probe(z0, ang, m, 99).land < D) a = m; else b = m; } return (a + b) / 2; }
function angleFor(sp, z0, D) { let a = -1.35; let b = 0.62; for (let i = 0; i < 13; i++) { const m = (a + b) / 2; if (probe(z0, m, sp, 99).land < D) a = m; else b = m; } return (a + b) / 2; }

/** p에서 쳐서 (tx, ty)에 떨어지는 길. clr < 0 이면 네트에 걸려요 */
export function flightPath(p, tx, ty, type, clr, power = 0.6) {
  const F = FLY[type]; const dx = tx - p.x; const dy = ty - p.y; const D = Math.max(0.3, hyp(dx, dy)); const hn = D * Math.abs((NET - p.x) / (dx || 1e-6)); const need = NET_H + Math.max(0.02, clr); let ang; let sp; let q;
  if (F.sp) {
    sp = F.sp * (0.72 + power * 0.45); ang = angleFor(sp, p.z, D); q = probe(p.z, ang, sp, hn); let n = 0;
    while (q.zn < need && n++ < 26) { sp *= 0.92; ang = angleFor(sp, p.z, D); q = probe(p.z, ang, sp, hn); if (ang > 0.6) { ang += n * 0.02; sp = speedFor(ang, p.z, D); q = probe(p.z, ang, sp, hn); } }
  } else {
    ang = F.ang; sp = speedFor(ang, p.z, D); q = probe(p.z, ang, sp, hn); let n = 0; while (q.zn < need && n++ < 26) { ang = Math.min(1.42, ang + 0.05); sp = speedFor(ang, p.z, D); q = probe(p.z, ang, sp, hn); }
  }
  const out = { x0: p.x, y0: p.y, ux: dx / D, uy: dy / D, type, sp, land: { x: tx, y: ty }, zn: q.zn, fault: null };
  if (clr < 0) { // 네트에 걸림: 살짝 낮게 날아가 네트에서 떨어짐
    let n = 0; while (q.zn > NET_H + clr && n++ < 40) { if (F.sp) ang -= 0.02; else sp *= 0.96; q = probe(p.z, ang, sp, hn); } const t = trace(p.z, ang, sp); let i = 0; while (i < t.H.length - 1 && t.H[i] < hn - 0.05) i++; out.H = t.H.slice(0, i + 1); out.Z = t.Z.slice(0, i + 1); out.fault = 'net'; out.netI = i; let z = out.Z[i]; let v = 0.2; const h0 = Math.max(0, hn - 0.05); let back = 0;
    while (z > 0 && out.H.length < 900) { v += G * DT * 0.8; z -= v * DT; back = Math.min(0.34, back + 0.5 * DT); out.H.push(h0 - back); out.Z.push(Math.max(0, z)); } out.land = { x: p.x + out.ux * (h0 - back), y: p.y + out.uy * (h0 - back) };
  } else { const t = trace(p.z, ang, sp); out.H = t.H; out.Z = t.Z; }
  out.n = out.H.length; out.T = (out.n - 1) * DT; return out;
}
/** t초 뒤 셔틀 자리 */
export function pathAt(P, t) { const f = clamp(t / DT, 0, P.n - 1); const i = Math.min(P.n - 2, Math.floor(f)); const k = f - i; const h = lerp(P.H[i], P.H[i + 1], k); return { x: P.x0 + P.ux * h, y: P.y0 + P.uy * h, z: lerp(P.Z[i], P.Z[i + 1], k) }; }

/** 높이에 따라 편하게 닿는 거리와 뻗어서 닿는 거리 */
const reachOf = (z, fast) => (z > 1.9 ? [0.55, 1] : fast ? [0.85, 1.35] : z > 1 ? [0.95, 1.4] : [1.2, 1.75]); const DIVE = 2.5; // 빠른 셔틀은 뻗을 틈이 적어요

/** 단추 + 셔틀 높이·네트까지 거리 → 실제 샷 */
export function shotOf(btn, z, d, inc) {
  if (btn === 'power') return z >= 1.9 && d > 2.5 ? 'smash' : z >= 1.8 && d <= 2.5 ? 'kill' : d < 2.4 && z >= 1.4 ? 'push' : 'drive';
  if (btn === 'far') return z >= 1.9 ? 'clear' : 'lift';
  return z >= 1.9 && d > 2.2 ? 'drop' : FAST.has(inc) && d > 1.6 ? 'block' : d < 3.2 ? 'net' : 'block';
}

export class LiveRally {
  /** opts: { a:[p..], b:[p..], doubles, mixed, genders, stat(p,k), tac:{A,B}, seed, level, target, me:{side,id} } */
  constructor(o) {
    this.o = o; this.rng = mulberry(o.seed ?? 1); this.level = LEVELS[o.level] ? o.level : 'normal'; this.lv = LEVELS[this.level]; this.dbl = !!o.doubles; this.t = 0; this.events = []; this.acts = []; this.actN = 0; this.over = false;
    this.tac = o.tac || { A: {}, B: {} }; this.ag = new Map(); ['A', 'B'].forEach((s) => (s === 'A' ? o.a : o.b).forEach((p, i) => { const d = this.dbl ? (i ? 2.4 : 4.6) : 4; this.ag.set(p.id, { id: p.id, p, side: s, hand: p.hand === 'L' ? 'L' : 'R', x: NET - fwd(s) * d, y: W * (this.dbl ? (i ? 0.62 : 0.38) : 0.5), vx: 0, vy: 0, tx: 0, ty: 0, urg: 1, stam: 100, rec: 0, re: 0, hit: null, plan: null }); }));
    this.st = { score: { A: 0, B: 0 }, serving: this.rng() < 0.5 ? 'A' : 'B', doubles: this.dbl, players: { A: o.a, B: o.b }, right: { A: o.a[0].id, B: o.b[0].id } }; this.target = o.target || 11; this.cap = this.target + 4; this.human = !!o.me;
    this.me = { side: o.me ? o.me.side : null, id: o.me ? o.me.id : null, in: { x: 0, y: 0, m: 0 }, buf: null, idle: 9 }; this.mine = { shot: 0, perfect: 0, good: 0, smash: 0, win: 0, winBy: {}, err: 0, save: 0, serve: 0, ace: 0, deep: 0, pts: 0, whiff: 0 };
    this.st0 = { A: { win: 0, err: 0 }, B: { win: 0, err: 0 }, rallies: 0, longest: 0 }; this.form = { A: 'ss', B: 'ss' }; this.setup();
  }

  /* ───── 도움 함수 ───── */
  get ctl() { return this.ag.get(this.me.id); }

  isMe(a) { return this.human && a.id === this.me.id; }

  team(s) { return [...this.ag.values()].filter((a) => a.side === s); }

  mate(a) { return this.team(a.side).find((q) => q !== a) || null; }

  dep(a) { return Math.abs(a.x - NET); }

  foe(s) { return this.human && s !== this.me.side; }

  eff(a, k) { return clamp(this.o.stat(a.p, k) * (0.9 + 0.1 * (a.stam / 100)) * (this.foe(a.side) ? this.lv.foe : 1), 15, 99); }

  speedOf(a) { return (1.75 + (this.eff(a, 'pac') / 99) * 2) * (this.foe(a.side) ? this.lv.foeSp : 1) * (this.isMe(a) ? 1.06 : 1); }

  gauss() { return (this.rng() + this.rng() + this.rng() + this.rng() - 2) * 1.73; } // 표준편차 1

  act(id, o) { this.acts.push({ n: ++this.actN, t: this.t, id, ...o }); if (this.acts.length > 200) this.acts.splice(0, 100); }

  /** 일어난 일. 샷 종류(o.type)는 shot 으로 */
  emit(type, o = {}) { const e = { ...o, shot: o.type, type, t: this.t }; this.events.push(e); return e; }

  /* ───── 점수 사이 ───── */
  /** 서브 자리로: 점수가 짝수면 오른쪽, 홀수면 왼쪽에서 대각선으로 */
  setup() {
    const I = serveInfo(this.st); this.info = I; this.phase = 'ready'; this.pt = 0; this.path = null; this.recv = null; this.shots = []; this.rally = { smashOn: 0 }; const half = (s, right) => (right === (s === 'A') ? 1 : -1); // 네트를 보는 선수의 오른쪽 = A는 y가 큰 쪽
    this.ag.forEach((a) => { a.hit = null; a.plan = null; a.leave = false; a.rec = 0; a.lock = false; const mineS = a.side === I.S; const h = half(a.side, I.right); let d; let y; if (a.id === I.server.id) { d = this.dbl ? 2.3 : 2.6; y = W / 2 + h * 0.62; } else if (a.id === I.receiver.id) { d = this.dbl ? 2.75 : 4.1; y = W / 2 + h * (this.dbl ? 1.25 : 1.05); } else if (mineS) { d = 4.7; y = W / 2; } else { d = 4.7; y = W / 2 - h * 1.35; } a.sx = NET - fwd(a.side) * d; a.sy = y; });
    this.form = { A: this.dbl ? (I.S === 'A' ? 'fb' : 'ss') : 'one', B: this.dbl ? (I.S === 'B' ? 'fb' : 'ss') : 'one' }; this.server = this.ag.get(I.server.id); this.zone = { side: other(I.S), sgn: half(other(I.S), I.right) };
    this.emit('ready', { server: I.server.id, side: I.S, right: I.right, score: { ...this.st.score } });
  }

  /** 서브 막대: 0~1을 오가고, 가운데(초록)일수록 좋은 서브 */
  gauge() { if (this.phase !== 'serve' || !this.isMe(this.server)) return null; const k = (this.pt * 0.8) % 2; return k < 1 ? k : 2 - k; }

  serve(type, q, aim) {
    const a = this.server; if (this.phase !== 'serve' || a.hit) return false; const lead = type === 'serveLong' ? 0.42 : 0.36; a.hit = { at: this.t + lead, type, q, serve: true, aim }; this.act(a.id, { kind: 'swing', type, bh: false, at: this.t + lead, ...this.norm(this.zoneY(aim), type) }); return true;
  }

  zoneY(aim) { const z = this.zone; const lo = 0.5; const hi = W / 2 - (this.dbl ? 0.45 : SIN + 0.4); return W / 2 + z.sgn * (aim == null ? lerp(lo, hi, 0.2 + this.rng() * 0.5) : lerp(lo, hi, clamp(aim * z.sgn * 0.5 + 0.5, 0, 1))); }

  norm(y, type) { const s = this.server.side; const d = SHOTS[type].depth[1]; return { x: (NET + fwd(s) * d) / L, y: y / W }; }

  /* ───── 한 걸음 ───── */
  setInput(x, y) { const m = Math.min(1, hyp(x, y)); this.me.in = m > 0.12 ? { x: x / hyp(x, y), y: y / hyp(x, y), m } : { x: 0, y: 0, m: 0 }; if (m > 0.12) this.me.idle = 0; }

  step(real) {
    if (this.over) return; const dt = real * this.lv.scale; this.t += dt; this.pt += dt; this.me.idle += real;
    if (this.phase === 'ready') { const far = Math.max(...[...this.ag.values()].map((a) => hyp(a.x - a.sx, a.y - a.sy))); if ((this.pt > 0.9 && far < 0.3) || this.pt > 2.6) { this.phase = 'serve'; this.pt = 0; this.auto = 0.55 + this.rng() * 0.5; this.emit('serveReady', { server: this.server.id, side: this.server.side }); } } else if (this.phase === 'serve') this.serveStep(); else if (this.phase === 'point' && this.pt > this.pause) { if (this.winner) { this.over = true; this.emit('end', { winner: this.winner, score: { ...this.st.score } }); return; } this.setup(); }
    if (this.phase === 'rally') this.rallyStep(dt);
    this.ag.forEach((a) => { this.steer(a); this.move(a, dt); a.stam = clamp(a.stam + (this.phase === 'rally' ? -hyp(a.vx, a.vy) * dt * 0.16 * (1.3 - this.o.stat(a.p, 'phy') / 130) : dt * 2.2), 30, 100); });
    this.ag.forEach((a) => { if (a.hit && this.t >= a.hit.at) this.strike(a); });
  }

  serveStep() {
    const a = this.server; if (a.hit) return; const mine = this.isMe(a); if (mine && this.pt < 14) { const B = this.me.buf; if (B) { this.me.buf = null; this.press(B.btn); } return; } if (this.pt < this.auto) return;
    const s = this.tac[a.side]?.serve || 'mix'; const short = this.dbl ? (s === 'short' ? 0.92 : s === 'mix' ? 0.76 : 0.5) : s === 'short' ? 0.55 : s === 'mix' ? 0.3 : 0.12; this.serve(this.rng() < short ? 'serveShort' : this.dbl ? 'flick' : 'serveLong', 0.62 + this.rng() * 0.25, null);
  }

  rallyStep(dt) {
    const P = this.path; if (!P) return; const now = this.t; const to = P.to;
    this.ag.forEach((a) => { if (a.rec > 0) a.rec -= dt; if (a.re > 0) a.re -= dt; });
    // 네트에 걸리는 순간
    if (P.fault && !P.told && now >= P.t0 + P.netI * DT) { P.told = true; this.emit('net', { id: P.by, side: other(to) }); }
    // 컴퓨터 선수: 알아챈 뒤 칠 곳을 정하고, 때가 되면 스윙
    const r = this.recv && this.ag.get(this.recv);
    if (r && !this.isMe(r) && !r.hit && r.re <= 0) {
      if (!r.plan || now > (r.planT || 0)) { r.plan = this.plan(r, { lead: 0.1 }); r.planT = now + 0.12; if (r.plan && P.out && !P.fault && r.judge == null) { const m = P.outBy; r.judge = this.rng() < (m > 0.55 ? 0.96 : m > 0.2 ? 0.45 + this.eff(r, 'pst') / 260 : 0.14); } }
      if (r.judge) r.leave = true; if (r.plan && !r.leave && r.plan.t - now <= 0.36) this.aiSwing(r);
    }
    this.cueStep();
    if (now >= P.t0 + P.T) this.land();
  }

  /* ───── 어디서 칠까 ───── */
  /** 셔틀 길에서 칠 만한 때와 곳. 높고 앞일수록 좋고, 겨우 닿는 곳은 덜 좋아요 */
  plan(a, { lead = LEAD, dive = true, only } = {}) {
    const P = this.path; if (!P || P.fault) return null; const sp = this.speedOf(a); const re = Math.max(0, a.re) + Math.max(0, a.rec) * 0.6; let best = null; let low = null; const now = this.t; const i0 = Math.max(0, Math.ceil((now + lead - P.t0) / DT)); const A = a.side === 'A'; const fast = P.type === 'smash' || P.type === 'kill';
    for (let i = i0; i < P.n; i += 2) {
      const z = P.Z[i]; if (z > 2.85) continue; if (z < 0.12) break; const h = P.H[i]; const x = P.x0 + P.ux * h; if (A ? x > NET - 0.12 : x < NET + 0.12) continue; const y = P.y0 + P.uy * h; const tt = P.t0 + i * DT - now; const g = hyp(x - a.x, y - a.y); const [r0, r1] = reachOf(z, fast); const d = Math.abs(x - NET);
      const n0 = re + Math.max(0, g - r0) / sp; const n1 = re + Math.max(0, g - r1) / sp; if (only && !only(z, d)) continue;
      if (tt < n1) { if (dive && z < 1 && z > 0.14 && tt >= re + Math.max(0, g - DIVE) / sp && (!low || z > low.z)) low = { t: now + tt, x, y, z, d, g, late: 1, dive: g > r1 + 0.12, v: -1 }; continue; }
      const late = tt < n0 ? (n0 - tt) / (n0 - n1 || 1) : 0; let v = z >= 1.9 ? (d < 2.4 ? 3.5 : 2.9 - Math.max(0, d - 4.6) * 0.3) : z >= 1.3 ? (d < 2.2 ? 2.2 : 1.6) : z >= 0.7 ? 1.1 : 0.55; v -= tt * 0.34 + late * 0.85 + (z > 2.6 ? 0.5 : 0); if (P.type.startsWith('serve') && d < SHORT - 0.4) v -= 0.6;
      if (!best || v > best.v) best = { t: now + tt, x, y, z, d, g, late, dive: false, v };
    }
    return best || low;
  }

  /** c를 치기 좋은 발 자리 */
  stance(a, c) { const f = fwd(a.side); if (c.z > 1.9) { const rh = (a.hand === 'L' ? -1 : 1) * f; return { x: c.x - f * 0.26, y: c.y - rh * 0.2 }; } const [r0] = reachOf(c.z); const g = hyp(c.x - a.x, c.y - a.y); const w = r0 * 0.82; if (g <= w) return { x: a.x, y: a.y }; return { x: c.x + ((a.x - c.x) / g) * w, y: c.y + ((a.y - c.y) / g) * w }; }

  /** 포핸드인지 백핸드인지. 머리 위 셔틀은 시간이 있으면 돌아서 포핸드로 (round) */
  stroke(a, c) { const S = strokeSide(a.side, a.hand, a.y / W, c.y / W); if (S === 'fh' || Math.abs(c.y - a.y) < 0.3) return { bh: false }; if (c.z > 1.9) { const quick = c.late < 0.35 && this.eff(a, 'pac') + this.eff(a, 'dis') * 0.2 > 62; return quick ? { bh: false, round: true } : { bh: true }; } return { bh: true }; }

  /* ───── 사람: 칠 자리와 누를 때 ───── */
  cueStep() {
    const a = this.ctl; if (!a) return; const P = this.path; if (P.to !== a.side || P.fault || a.hit || a.lock) { if (!a.hit) this.cue = null; return; }
    if (this.recv !== a.id) { this.cue = null; return; }
    if (!this.cue || this.t > this.cue.next) { const c = this.plan(a, { lead: 0.02 }); const o = this.cue; if (o && o.t > this.t + LEAD * 0.4 && c && !c.dive && o.path === P && !o.dive) { const g = hyp(o.x - a.x, o.y - a.y); const ok = o.t - this.t >= Math.max(0, g - reachOf(o.z)[1]) / this.speedOf(a) - 0.05; if (ok && c.v < o.v + 0.5) { o.next = this.t + 0.06; return; } } this.cue = c ? { ...c, press: c.t - LEAD, next: this.t + 0.06, path: P, out: P.out && P.outBy > 0.1 } : { x: P.land.x, y: P.land.y, z: 0.2, d: Math.abs(P.land.x - NET), t: P.t0 + P.T, press: P.t0 + P.T - LEAD, far: true, next: this.t + 0.06, path: P, out: P.out && P.outBy > 0.1, v: -9 }; }
    const B = this.me.buf; if (B && this.cue && !this.cue.far && this.cue.press - this.t <= 0.3) { this.me.buf = null; this.swing(B.btn, true); }
    if (this.lv.help && this.cue && !this.cue.far && !this.cue.out && !this.cue.dive && this.t > this.cue.press + 0.12) this.helpSwing(a);
  }

  /** 쉬움: 단추를 놓쳤을 때 라켓만 갖다 대기 */
  helpSwing(a) { const c = this.plan(a, { lead: 0.1, dive: false }); if (!c) return; const type = c.z >= 1.9 ? 'clear' : c.d < 2.6 ? 'net' : 'lift'; a.hit = { at: c.t, type, c, ...this.stroke(a, c), k: 'auto', q: 0.4 }; this.cue = { ...this.cue, x: c.x, y: c.y, z: c.z, d: c.d, set: true }; this.swingAct(a); this.emit('timing', { id: a.id, k: 'auto', type }); }

  /** 지금 누르면 나갈 샷 이름 */
  names() { const c = this.cue; const inc = this.path ? this.path.type : null; if (this.phase === 'serve' && this.isMe(this.server)) return { power: null, far: this.dbl ? 'flick' : 'serveLong', short: 'serveShort' }; if (!c) return null; const f = (b) => shotOf(b, c.z, c.d, inc); return { power: f('power'), far: f('far'), short: f('short') }; }

  /** 단추를 누름: 'power' 세게 · 'far' 멀리 · 'short' 짧게 */
  press(btn) {
    const a = this.ctl; if (!a || this.over) return null; this.me.idle = 0;
    if (this.phase === 'serve' && this.isMe(this.server)) { if (a.hit) return null; if (btn === 'power') return 'noserve'; const g = Math.abs(this.gauge() - 0.5) * 2; const q = g < 0.24 ? 0.98 : g < 0.6 ? 0.74 : 0.4; const type = btn === 'far' ? (this.dbl ? 'flick' : 'serveLong') : 'serveShort'; this.mine.serve++; const I = this.me.in; this.serve(type, q, I.m > 0.3 ? I.y : null); this.emit('timing', { id: a.id, k: g < 0.24 ? 'perfect' : g < 0.6 ? 'good' : 'off', serve: true }); return 'serve'; }
    if (this.phase === 'ready' && this.isMe(this.server)) return null;
    if (this.phase === 'rally' && a.hit && a.hit.k === 'auto' && a.hit.at - this.t > 0.03) return this.takeOver(a, btn);
    if (this.phase !== 'rally' || a.hit || a.lock) return null; const P = this.path; if (this.lv.help && this.cue && this.cue.out) return 'out'; if (P.to !== a.side) { this.me.buf = null; return null; }
    if (this.recv !== a.id) { const c = this.plan(a, { lead: 0.12, dive: false }); const m = this.mate(a); if (!c || c.late > 0.4 || (m && m.hit)) return null; this.recv = a.id; if (m) m.plan = null; this.cue = { ...c, press: c.t - LEAD, next: 0, path: P }; }
    return this.swing(btn, false);
  }

  swing(btn, buffered) {
    const a = this.ctl; const P = this.path; let c = this.cue; const now = this.t; if (!c) return null; const w = this.lv.win; const early = c.press - now;
    if (early > 0.62 && !buffered) { this.me.buf = { btn, t: now }; return 'buffer'; }
    let err = early; if (early < -0.03 || c.far) { c = this.plan(a, { lead: 0.12 }); if (!c) { this.whiff(a); return 'whiff'; } }
    const k = buffered ? 'early' : Math.abs(err) <= 0.075 * w ? 'perfect' : Math.abs(err) <= 0.19 * w ? 'good' : err > 0 ? 'early' : 'late'; const type = shotOf(btn, c.z, c.d, P.type); const st = this.stroke(a, c); err = Math.abs(err);
    a.hit = { at: c.t, type, c, ...st, dive: c.dive, k, q: clamp(0.56 + (k === 'perfect' ? 0.34 : k === 'good' ? 0.18 : k === 'late' ? -0.06 : -0.08) - c.late * 0.24 - (c.dive ? 0.28 : 0) - (st.bh && c.z > 1.9 ? 0.14 : 0), 0.05, 1) }; this.cue = { ...this.cue, x: c.x, y: c.y, z: c.z, d: c.d, set: true }; this.swingAct(a); this.emit('timing', { id: a.id, k, type }); return type;
  }

  /** 저절로 갖다 대려는 순간에라도 누르면 내 샷으로 */
  takeOver(a, btn) { const h = a.hit; const type = shotOf(btn, h.c.z, h.c.d, this.path.type); a.hit = { ...h, type, k: 'late', q: clamp(0.54 - h.c.late * 0.24, 0.05, 1) }; this.swingAct(a); this.emit('timing', { id: a.id, k: 'late', type }); return type; }

  whiff(a) { this.act(a.id, { kind: 'pose', anim: 'bWhiff', pri: 3 }); a.lock = true; this.mine.whiff++; this.rally.whiff = a.id; this.emit('whiff', { id: a.id, side: a.side }); }

  swingAct(a) {
    const h = a.hit; const f = fwd(a.side); const dx = (h.c.x - a.x) * f; const side = Math.abs(h.c.y - a.y); const dive = h.dive ? (dx > side ? 'front' : 'side') : null; const sk = this.eff(a, 'dri'); const trick = !dive && !h.bh && h.c.z < 1 && h.k === 'perfect' && /lift|block|net/.test(h.type) && this.rng() < 0.12 + (sk > 75 ? 0.1 : 0) ? (this.rng() < 0.5 ? 'legs' : 'behind') : null;
    h.trick = trick; const spin = h.type === 'net' && (sk > 72 || h.k === 'perfect'); const T = this.aimFor(a, h.type); h.to = T; this.act(a.id, { kind: 'swing', type: h.type, bh: h.bh, at: h.at, x: T.x / L, y: T.y / W, jump: h.c.z > 2.3 && h.c.d > 2.4, dive, round: h.round, trick, spin }); if (dive) this.emit('dive', { id: a.id, side: a.side });
  }

  /* ───── 겨누기 ───── */
  aimFor(a, type) {
    const S = SHOTS[type]; const f = fwd(a.side); const D = this.team(other(a.side)); const [d0, d1] = S.depth; const edge = (this.dbl ? 0 : SIN) + 0.5; let y; let k = 0.45 + this.rng() * 0.3;
    const gap = () => { // 상대가 비운 쪽
      const cs = [edge, W / 2, W - edge]; return cs.map((v) => ({ v, g: Math.min(...D.map((q) => hyp((Math.abs(q.x - NET) - (d0 + d1) / 2) * 0.35, q.y - v))) })).sort((p, q) => q.g - p.g)[0].v; };
    if (this.isMe(a)) { const I = this.me.in; const lat = I.m > 0.3 ? I.y : 0; y = Math.abs(lat) > 0.22 ? W / 2 + lat * 1.25 * (W / 2 - edge) : this.level === 'hard' ? W / 2 : lerp(W / 2, gap(), 0.7); if (I.m > 0.3) k = clamp(0.55 + I.x * f * 0.45, 0.05, 1); } else {
      const t = this.tac[a.side]?.target || 'middle'; const r = this.rng(); const deep = d0 > 4; if (r < 0.5 && t === 'backhand') { const q = D.slice().sort((p, z) => (deep ? this.dep(z) - this.dep(p) : this.dep(p) - this.dep(z)))[0]; y = q.y + backhandDir(q.side, q.hand) * (0.9 + this.rng() * 0.8); } else if (r < 0.5 && t === 'middle') y = W / 2 + (this.rng() - 0.5) * 0.9; else if (r < 0.5 && t === 'body') y = D[Math.floor(this.rng() * D.length)].y; else if (r < 0.8) y = lerp(W / 2, gap(), 0.75 + this.rng() * 0.25); else y = edge + this.rng() * (W - 2 * edge); k = 0.2 + this.rng() * 0.65;
    }
    return { d: lerp(d0, d1, k), x: NET + f * lerp(d0, d1, k), y: clamp(y, edge, W - edge) };
  }

  /** 솜씨·타이밍·자세에 따른 오차 */
  noise(a, type, q) { const S = SHOTS[type]; const sk = S.stat.reduce((s, k) => s + this.eff(a, k), 0) / S.stat.length / 99; const foe = this.foe(a.side); return (0.16 + (1 - sk) * 0.75) * (0.55 + 2.2 * (1 - q) ** 1.7) * FLY[type].k * (foe ? this.lv.noise : this.isMe(a) ? 0.85 : 1); }

  /* ───── 치기 ───── */
  strike(a) {
    const h = a.hit; a.hit = null; if (h.serve) { this.launch(a, { x: a.x + fwd(a.side) * 0.4, y: a.y, z: 1.08 }, h.type, h.q, { d: lerp(...SHOTS[h.type].depth, 0.35 + this.rng() * 0.3), y: this.zoneY(h.aim) }, h); this.phase = 'rally'; return; }
    const P = this.path; if (!P || P.to !== a.side) return; const p = pathAt(P, this.t - P.t0); const g = hyp(p.x - a.x, p.y - a.y); if (g > (h.dive ? DIVE : reachOf(p.z)[1]) + 0.45) { this.whiffAI(a); return; }
    if (!this.isMe(a) && this.rng() < clamp((0.44 - h.q) * 1.15, 0, 0.42)) { this.whiffAI(a); return; } const to = this.isMe(a) ? this.aimFor(a, h.type) : h.to; this.launch(a, p, h.type, h.q, to, h); a.rec = h.dive ? 0.8 : 0.28;
  }

  whiffAI(a) { a.lock = true; if (this.isMe(a)) { this.mine.whiff++; this.rally.whiff = a.id; } this.emit('whiff', { id: a.id, side: a.side }); }

  launch(a, p, type, q, to, h) {
    const f = fwd(a.side); const n = this.noise(a, type, q); const foe = this.foe(a.side); let ty = to.y + this.gauss() * n * 0.72; let d = to.d + this.gauss() * n; const S = SHOTS[type]; const clr = FLY[type].clr + this.gauss() * n * (this.isMe(a) ? 0.26 : 0.22) + (q > 0.85 ? 0.02 : 0);
    if (h.serve) { const lim = this.dbl ? L / 2 - LONG : L / 2; d = Math.min(d, lim + 0.25); if (type === 'serveShort') d = Math.max(1.78, d); } else { if (type === 'clear' || type === 'lift') d -= Math.max(0, 0.62 - q) * 4.2; if (type === 'kill' || type === 'push') { const dn = Math.abs(p.x - NET); const sl = (p.z - 1.7) / Math.max(0.3, dn); if (sl > 0) d = Math.max(d, Math.min(4.8, (1.7 / sl) * 0.5)); } d = Math.max(0.25, d); } ty = clamp(ty, -0.7, W + 0.7);
    const sho = this.eff(a, S.stat[0]) / 99; const power = clamp(0.25 + sho * 0.5 + q * 0.25, 0.1, 1) * (foe && (type === 'smash' || type === 'kill') ? this.lv.smash : 1); const P = flightPath(p, NET + f * d, ty, type, clr < 0.015 ? Math.min(-0.03, clr - 0.03) : clr, power);
    P.t0 = this.t; P.by = a.id; P.to = other(a.side); P.q = q; P.serve = !!h.serve; const [lx, ly] = [P.land.x, P.land.y]; const m = this.outBy(P, lx, ly); P.outBy = m; P.out = !P.fault && m > 0.03; this.path = P; const z = p.z; this.lastBy = a.id;
    const sh = { id: a.id, side: a.side, type, q, z, d: Math.abs(p.x - NET), k: h.k, dive: h.dive, bh: h.bh, serve: !!h.serve, sp: P.sp }; this.shots.push(sh); if (type === 'smash') this.rally.smashOn++; a.stam = Math.max(30, a.stam - (type === 'smash' ? 1.4 : 0.5)); if (this.isMe(a)) { this.mine.shot++; if (h.k === 'perfect') this.mine.perfect++; if (h.k === 'good') this.mine.good++; if (type === 'smash') this.mine.smash++; if ((type === 'clear' || type === 'lift') && d > 5.6 && !P.out && !P.fault) this.mine.deep++; if (h.dive || (this.shots.length > 1 && /smash|kill/.test(this.shots[this.shots.length - 2].type))) this.mine.save++; }
    this.emit('hit', { ...sh, to: P.to, out: P.out, fault: P.fault, land: P.land, T: P.T }); this.afterHit(a, type);
  }

  /** 떨어지는 곳이 선 밖으로 얼마나 나가나 (m, 0 이하면 안) */
  outBy(P, x, y) {
    const d = (x - NET) * (P.to === 'B' ? 1 : -1); if (P.serve) { const z = this.zone; const s = (y - W / 2) * z.sgn; return Math.max(SHORT - 0.04 - d, d - (this.dbl ? L / 2 - LONG : L / 2) - 0.04, -s - 0.04, s - (W / 2 - (this.dbl ? 0 : SIN)) - 0.04); }
    return Math.max(d - L / 2, (this.dbl ? 0 : SIN) - y, y - (W - (this.dbl ? 0 : SIN)), -d);
  }

  /** 친 뒤: 진형을 바꾸고, 받을 사람을 정함 */
  afterHit(a, type) {
    const S = SHOTS[type]; const mine = a.side; const to = other(mine); if (this.dbl && !this.path.serve) this.setForm(mine, S.dir === 'up' ? 'ss' : 'fb', a);
    this.ag.forEach((q) => { q.plan = null; q.leave = false; q.judge = null; q.lock = false; if (q.side === to) { const ref = this.eff(q, 'ref'); q.re = (this.foe(to) ? this.lv.react : 0.27) * (1.3 - ref / 220) * (0.85 + this.rng() * 0.35); if (this.isMe(q)) q.re = 0; } }); this.me.buf = null; this.cue = null; this.recv = this.assign(to); if (this.dbl && this.path.serve) { this.form[mine] = 'fb'; }
    this.ag.forEach((q) => { if (q.side === to && !q.hit) this.act(q.id, { kind: 'pose', anim: 'bSplit', soft: true }); });
  }

  assign(s) {
    const T = this.team(s); if (T.length < 2) return T[0].id; if (this.path.serve) return this.info.receiver.id; const P = this.path; const cost = T.map((a) => { const c = this.plan(a, { lead: 0.05 }); let v = c ? -c.v + (c.dive ? 2.5 : 0) + c.late : 9; if (this.form[s] === 'ss') { const m = this.mate(a); const mineSide = Math.abs(P.land.y - a.y) < Math.abs(P.land.y - m.y); if (!mineSide) v += 0.9; } else { const front = this.dep(a) < this.dep(this.mate(a)); const deep = Math.abs(P.land.x - NET) > 3.6; if (front === deep) v += 0.8; } return { a, v }; }).sort((p, q) => p.v - q.v); const [b, o] = cost; if (this.human && b.v < 9 && o.v < 9 && o.v - b.v < 0.35 && this.isMe(o.a)) return o.a.id; return b.a.id;
  }

  setForm(s, f, hitter) {
    if (this.form[s] === f && f === 'ss') return; this.form[s] = f; const T = this.team(s); if (f !== 'fb' || T.length < 2) return; let front = T.slice().sort((p, q) => this.dep(p) - this.dep(q))[0]; const g = this.o.genders; if (this.o.mixed && g) { const w = T.find((a) => g[a.id] === 'F'); if (w && T.some((a) => g[a.id] !== 'F')) front = w; } if (this.human && s === this.me.side) { const m = this.ctl; front = this.dep(m) < 3.3 ? m : this.mate(m); } this.front = { ...this.front, [s]: front.id }; void hitter;
  }

  /** 셔틀을 안 칠 때 서 있을 자리 */
  home(a) {
    const f = fwd(a.side); const P = this.path; if (!this.dbl) return { x: NET - f * 3.95, y: W / 2 + (P ? (P.land.y - W / 2) * 0.12 : 0) }; const F = this.form[a.side]; const m = this.mate(a);
    if (F === 'ss') { const left = a.y === m.y ? a.id < m.id : a.y < m.y; return { x: NET - f * 4.05, y: W * (left ? 0.27 : 0.73) }; } const front = this.front && this.front[a.side] ? this.front[a.side] === a.id : this.dep(a) < this.dep(m); const ty = P ? P.land.y : W / 2; return front ? { x: NET - f * 2.15, y: clamp(lerp(W / 2, ty, 0.3), 1.7, W - 1.7) } : { x: NET - f * 5, y: lerp(W / 2, ty, 0.12) };
  }

  /* ───── 움직임 ───── */
  steer(a) {
    const me = this.isMe(a); a.urg = 1; if (this.phase === 'ready' || this.phase === 'serve') { a.tx = a.sx; a.ty = a.sy; a.urg = 0.72; if (me && a !== this.server && this.me.in.m && this.phase === 'serve') { const I = this.me.in; a.tx = clamp(a.x + I.x * 0.9, a.sx - 0.7, a.sx + 0.7); a.ty = clamp(a.y + I.y * 0.9, a.sy - 0.6, a.sy + 0.6); a.urg = 0.8; } return; }
    if (this.phase === 'point') { a.tx = a.x; a.ty = a.y; a.urg = 0.4; return; }
    if (a.hit) { const c = a.hit.c; if (c) { const s = this.stance(a, c); a.tx = s.x; a.ty = s.y; a.urg = a.hit.dive ? 1.6 : 1.3; } else { a.tx = a.x; a.ty = a.y; } return; }
    if (me) {
      const I = this.me.in; const mineBall = this.path && this.path.to === a.side && this.recv === a.id && !a.lock; const c = this.cue; const s = mineBall && c ? this.stance(a, c) : null;
      if (I.m) { a.tx = a.x + I.x * 1.4; a.ty = a.y + I.y * 1.4; a.urg = clamp(I.m * 1.08, 0.4, 1); if (s && !(c && c.out)) { const g = hyp(s.x - a.x, s.y - a.y); const k = this.lv.mag * clamp(1.6 - g * 0.55, 0, 0.8); a.tx = lerp(a.tx, s.x + (s.x - a.x), k); a.ty = lerp(a.ty, s.y + (s.y - a.y), k); } this.clampHalf(a); return; }
      if (s) { if (c.out && this.level !== 'hard') { a.tx = a.x; a.ty = a.y; return; } if (this.lv.auto) { a.tx = s.x; a.ty = s.y; a.urg = this.lv.auto; } else { a.tx = a.x; a.ty = a.y; } return; } const h = this.home(a); a.tx = h.x; a.ty = h.y; a.urg = 0.8; return;
    }
    if (this.path && this.recv === a.id && this.path.to === a.side) { if (a.re > 0 || a.leave) { a.tx = a.x; a.ty = a.y; a.urg = 0.3; return; } const c = a.plan; if (c) { const s = this.stance(a, c); a.tx = s.x; a.ty = s.y; } else { a.tx = this.path.land.x; a.ty = this.path.land.y; } this.clampHalf(a); return; }
    const h = this.home(a); a.tx = h.x; a.ty = h.y; a.urg = hyp(h.x - a.x, h.y - a.y) > 1 ? 0.9 : 0.6;
  }

  clampHalf(a) { a.tx = a.side === 'A' ? clamp(a.tx, -0.8, NET - 0.35) : clamp(a.tx, NET + 0.35, L + 0.8); a.ty = clamp(a.ty, -0.5, W + 0.5); }

  move(a, dt) {
    if (a.lock && this.phase === 'rally') { a.vx *= 0.9; a.vy *= 0.9; } const dx = a.tx - a.x; const dy = a.ty - a.y; const g = hyp(dx, dy); const v = Math.min(this.speedOf(a) * a.urg * (a.rec > 0 ? 0.35 : 1), g * 8); const wx = g > 0.01 ? (dx / g) * v : 0; const wy = g > 0.01 ? (dy / g) * v : 0; const ax = wx - a.vx; const ay = wy - a.vy; const l = hyp(ax, ay); const m = 17 * dt; const k = l > m ? m / l : 1; a.vx += ax * k; a.vy += ay * k; a.x += a.vx * dt; a.y += a.vy * dt; if (a.side === 'A' ? a.x > NET - 0.3 : a.x < NET + 0.3) { a.x = a.side === 'A' ? NET - 0.3 : NET + 0.3; a.vx = 0; }
  }

  /* ───── 컴퓨터가 고르는 샷 ───── */
  aiSwing(a) {
    const c = a.plan; const P = this.path; const st = this.stroke(a, c); const tac = this.tac[a.side] || {}; const sty = tac.style || 'balanced'; const foe = this.foe(a.side); const atk = (sty === 'attack' ? 1.6 : sty === 'rally' ? 0.6 : 1) * (foe ? this.lv.atk : 1); const safe = sty === 'rally' ? 1.6 : sty === 'attack' ? 0.7 : 1; const s = (k) => this.eff(a, k) / 70; const D = this.dbl; const w = []; const { z, d, late } = c;
    if (c.dive || z < 0.35) w.push(['lift', 2], ['block', 1.4], ['net', d < 2.4 ? 1.6 : 0]); else if (z >= 1.9 && d > 2.4) w.push(['smash', 3 * s('sho') * atk * (d > 5.7 ? 0.45 : 1) * (1 - late * 0.6) * (D ? 1.3 : 0.9) * (st.bh ? 0.2 : 1)], ['drop', 2 * s('dri') * (D ? 0.8 : 1.2)], ['clear', 1.5 * s('pas') * safe * (D ? 0.5 : 1.25) * (d > 5 ? 1.5 : 1)]); else if (d <= 2.4 && z >= 1.8) w.push(['kill', 4 * s('int') * atk], ['push', 1.4], ['net', 0.5]); else if (d <= 2.8) w.push(['net', 2.3 * s('dri')], ['push', z > 1.25 ? 1.5 * s('wrk') : 0], ['lift', 1.9 * safe]); else if (FAST.has(P.type)) w.push(['block', 2.8 * s('def')], ['lift', 2 * safe], ['drive', z > 0.85 ? 1.5 * s('wrk') * atk : 0.1]); else w.push(['drive', z > 1 ? 2.3 * s('wrk') : 0.2], ['lift', 1.7 * safe], ['block', 1.2]);
    let r = this.rng() * w.reduce((x, [, v]) => x + v, 0); let type = w[0][0]; for (const [k, v] of w) { r -= v; if (r <= 0) { type = k; break; } }
    a.hit = { at: c.t, type, c, ...st, dive: c.dive, k: null, q: clamp(0.56 + this.rng() * 0.3 - late * 0.3 - (c.dive ? 0.26 : 0) - (st.bh ? 0.1 : 0) - (P.type === 'smash' || P.type === 'kill' ? 0.34 - this.eff(a, 'def') / 420 : FAST.has(P.type) ? 0.08 : 0), 0.05, 0.95) }; this.swingAct(a);
  }

  /* ───── 떨어짐 ───── */
  land() {
    const P = this.path; const by = this.ag.get(P.by); const s = by.side; const inn = !P.fault && P.outBy <= 0.03; const win = inn ? s : other(s); const [x, y] = [P.land.x, P.land.y]; const last = this.shots[this.shots.length - 1]; const why = P.fault ? 'net' : inn ? 'in' : 'out'; const prev = this.shots[this.shots.length - 2]; const forced = !inn && prev && prev.side !== s && (last.q < 0.42 || last.dive) ? prev : null; this.st0.rallies++; this.st0.longest = Math.max(this.st0.longest, this.shots.length); if (inn) this.st0[s].win++; else if (forced) this.st0[prev.side].win++; else this.st0[s].err++;
    if (forced && this.human && forced.id === this.me.id) { this.mine.win++; this.mine.winBy[forced.type] = (this.mine.winBy[forced.type] || 0) + 1; } const mine = this.isMe(by); if (mine) { if (inn) { this.mine.win++; this.mine.winBy[last.type] = (this.mine.winBy[last.type] || 0) + 1; if (last.serve) this.mine.ace++; } else this.mine.err++; } if (this.human && win === this.me.side) this.mine.pts++;
    const before = { ...this.st.score }; applyPoint(this.st, win); const gw = gameWinner(this.st.score, this.target, this.cap); this.winner = gw; this.phase = 'point'; this.pt = 0; this.recv = null; this.cue = null; this.ag.forEach((a) => { a.hit = null; });
    const tag = this.tagOf(forced ? 'in' : why, forced || last, win); this.pause = gw ? 2.4 : tag ? 2 : 1.45; this.emit('point', { winner: win, why, by: P.by, type: last.type, x, y, inn, score: { ...this.st.score }, before, n: this.shots.length, tag, forced: forced && { id: forced.id, type: forced.type }, game: gw, close: inn && P.outBy > -0.16 && !P.serve }); this.path = { ...P, done: true };
  }

  /** 결정적 순간 이름 (rally.js 의 HIGHLIGHTS 이름표) */
  tagOf(why, last, win) {
    const S = this.shots; const i = S.lastIndexOf(last); const prev2 = S[i - 2]; const n = S.length;
    if (why === 'in') { if (last.serve) return { key: last.type === 'flick' ? 'flickAmbush' : 'ace', id: last.id }; if (n >= 15) return { key: 'marathon', id: last.id }; if (last.type === 'kill' && prev2 && prev2.side === win && prev2.type === 'smash' && prev2.id !== last.id) return { key: 'combo', id: last.id }; if (S.filter((x) => x.side === win && x.type === 'smash').length >= 3) return { key: 'barrage', id: last.id }; if (S.some((x) => x.side === win && x.dive)) return { key: 'counter', id: last.id }; if (last.type === 'smash') return { key: 'smashBomb', id: last.id }; if (last.type === 'kill') return { key: 'netKill', id: last.id }; if (last.type === 'drop') return { key: 'trickDrop', id: last.id }; if (last.type === 'net' && last.q > 0.7) return { key: 'magicNet', id: last.id }; if ((last.type === 'drive' || last.type === 'push') && last.q > 0.6) return { key: 'laser', id: last.id }; return null; }
    if (last.serve) return { key: 'serveFault', id: last.id, bad: true }; return null;
  }

  /** 화면용 한 순간 */
  frame() {
    const P = this.path; let b; if (this.phase === 'ready' || this.phase === 'serve' || !P) { const a = this.server; b = { x: a.x, y: a.y, z: 1, held: a.id }; } else b = { ...pathAt(P, this.t - P.t0), held: null };
    return { t: this.t, phase: this.phase, b, ps: [...this.ag.values()].map((a) => ({ id: a.id, p: a.p, side: a.side, x: a.x, y: a.y, vx: a.vx, vy: a.vy, st: a.stam })) };
  }
}
