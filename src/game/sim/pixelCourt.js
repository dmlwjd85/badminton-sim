/**
 * 배드민턴 경기 화면 (도트): LiveCourt의 셔틀·이동 계산 위에 도트 선수와 경기장을 그려요.
 *
 * - 다음에 칠 사람을 미리 알고(aim) 라켓을 뒤로 빼는 동작부터 시작해, 라켓이 닿는 장과 셔틀이 떠나는 때가 맞아요
 * - 셔틀은 라켓 머리에서 떠나 상대 라켓 머리로 가요. 높이 뜰수록 크게 보여요
 */
import { LiveCourt, COURT_L, COURT_W, getSimOrientation } from './court.js';
import { Athlete, ANIM, lookOf, crowdLook, kitOf, yawOf, hashOf, shadow, ring, arrow, icon, drawProp } from './pixel/athleteSprites.js';
import { CW, CH, OX, OY } from './pixel/athleteDraw.js';
import { swingOf, JOYS, SADS } from './pixel/posesRacket.js';
import { paintBdFloor, drawNet, drawChair, shuttleSprite } from './pixel/bdCourt.js';
import { paintBoard, drawCrowd, drawNames } from './pixel/gym.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const BODY = 46; const CHEST = 2.3; // CHEST(m)까지는 몸 크기에 맞춘 높이, 그 위로는 화면을 벗어나지 않게 눌러서

export class PixelCourt extends LiveCourt {
  constructor(o) { super(o); this.actors = new Map(); this.moods = new Map(); this.swoosh = []; this.hits = []; this.plan = null; this.server = null; this.crowdJoy = 0; this.crowdHype = 0; this.ref = null; this.bits = []; }

  /** 코트 둘레에 비워 둘 자리(px) */
  pad(port) { return { side: port ? 34 : 56, low: port ? 34 : 30, sag: port ? 44 : 0, k: port ? 1.22 : 1.12 }; }

  setKits(a, b) { super.setKits(a, b); this.actors = new Map(); this.floor = null; this.board = null; this.crowd = null; }

  resize() {
    if (!this.host) return; const w = this.host.clientWidth; const h = this.host.clientHeight; if (w < 40 || h < 40) return; const cv = this.canvas(); if (!cv) return;
    this.orient = getSimOrientation(); const port = this.orient === 'portrait'; const dpr = Math.min(3, window.devicePixelRatio || 1); const { side, low, sag, k } = this.pad(port, w, h);
    const fit = (top) => (port ? Math.min((w - side) / COURT_W, (h - top - low) / COURT_L) : Math.min((w - side) / COURT_L, (h - top - low) / COURT_W)); let ppm = fit(60); const s = Math.max(1, Math.round((ppm * dpr * (port ? 1.68 : 1.6)) / BODY)); const a = s / dpr; const top = Math.min(h * 0.24, (port ? 62 : 54) * a); ppm = fit(top);
    const cw = port ? Math.min(w - side - sag, ppm * COURT_W * k) : Math.min(w - side, ppm * COURT_L * k); const ch = port ? Math.min(h - top - low, ppm * COURT_L * k) : Math.min(h - top - low, ppm * COURT_W * k);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; this.W = w; this.H = h; this.dpr = dpr; this.s = s; this.a = a; this.pxPerM = ppm;
    this.rect = { x0: Math.round((w - Math.max(cw, ppm * COURT_W * (port ? 1 : 0))) / 2), y0: Math.round(top + Math.max(0, h - top - ch - low) * 0.5), w: Math.round(port ? Math.max(cw, ppm * COURT_W) : cw), h: Math.round(ch) }; this.floor = null; this.board = null;
  }

  actor(pl) {
    let A = this.actors.get(pl.p.id); if (A && A.side === pl.side) return A; const kit = this.kits[pl.side]; const nums = [...this.actors.values()].filter((x) => x.side === pl.side).length;
    A = new Athlete(pl.p, lookOf(pl.p), kitOf(kit.hex, { num: nums + 1, dark: kit.dark })); A.side = pl.side; A.h = hashOf(pl.p.id); A.left = pl.p.hand === 'L' ? 'L' : ''; this.actors.set(pl.p.id, A); return A;
  }

  /** 높이(m) → 화면에서 위로 몇 px */
  up(z) { const m = 27 * this.a; const v = Math.max(0, z); return v <= CHEST ? v * m : CHEST * m + (v - CHEST) * this.pxPerM * (this.orient === 'portrait' ? 0.5 : 0.62); }

  yawTo(x0, y0, x1, y1) { const [ax, ay] = this.toScreen(x0, y0); const [bx, by] = this.toScreen(x1, y1); return yawOf(bx - ax, by - ay); }

  netYaw(side) { return this.yawTo(side === 'A' ? 0.2 : 0.8, 0.5, 0.5, 0.5); }

  /** 스윙 걸기: at(ms)에 라켓이 닿게 */
  swing(id, o, at) {
    const pl = this.players.get(id); if (!pl) return null; const A = this.actor(pl); const depth = Math.abs(pl.tx - 0.5) * COURT_L; const nm = swingOf(o.type, o.bh, { jump: o.jump ?? depth > 2.6, dive: o.dive, round: o.round, trick: o.trick, spin: o.spin }) + A.left; const An = ANIM[nm]; const dur = An.dur * clamp(this.timeScale, 0.32, 1.15); const base = this.netYaw(pl.side); let yaw = base;
    if (o.x != null) yaw = base + clamp(wrap(this.yawTo(pl.tx, pl.ty, o.x, o.y) - base), -0.8, 0.8); A.play(nm, at / 1000 - dur * An.hit, { yaw, dur, pri: 3 }); return { A, nm, id, at, lead: dur * An.hit * 1000, hitF: Math.min(An.n - 1, Math.floor(An.hit * An.n)) };
  }

  /** 이번 셔틀이 도착할 때 칠 사람 (Director가 랠리를 미리 알고 있어서 알려 줌) */
  aim(o) { this.next = o; }

  /** 서브 준비: 셔틀을 든 모습으로 서 있기 */
  serveReady(id, type) { this.server = { id, type }; this.moods.clear(); this.plan = null; this.next = null; this.flight = null; }

  /** 경기 전 인사 */
  greet() { const t = this.clock() / 1000; this.players.forEach((pl) => { const A = this.actor(pl); A.play(`bBow${A.left}`, t, { pri: 1, dur: 1.2, yaw: this.netYaw(pl.side) }); }); }

  /** 점수가 난 뒤: 이긴 쪽은 기뻐하고(복식은 가까우면 라켓을 톡), 진 쪽은 아쉬워해요. star: 점수를 낸 선수, big: 크게 기뻐할 점수 */
  react(side, { star, big } = {}) {
    const t = this.clock(); const r = Math.floor(t / 97); const W = [...this.players.values()].filter((p) => p.side === side); const near = W.length === 2 && Math.hypot((W[0].x - W[1].x) * COURT_L, (W[0].y - W[1].y) * COURT_W) < 3.4 && !big;
    this.players.forEach((pl, id) => { const A = this.actor(pl); const win = pl.side === side; let how = win ? (big || id === star ? JOYS[(A.h + r) % JOYS.length] : ['bFist', 'bCheer', 'bTwirl', 'bJump'][(A.h + r) % 4]) : big && (A.h + r) % 4 === 1 ? 'stomp' : SADS[(A.h + r) % (big ? SADS.length : 4)]; if (win && near && r % 3) how = 'touch'; this.moods.set(id, { k: win ? 'joy' : 'sad', how, t0: t + (win ? 60 : 200), mate: near && W.find((q) => q !== pl) }); });
    if (big && star && this.players.get(star)?.side === side && r % 2) { const A = this.actor(this.players.get(star)); this.slide = { id: star, at: t + 90 }; A.h += 1; } this.crowdJoy = Math.max(this.crowdJoy, big ? 0.9 : 0.32);
  }

  fly(o) {
    const now = performance.now(); let wait = 0; let from = null; const pl = o.fromId ? this.players.get(o.fromId) : null;
    if (pl) {
      const S = this.plan && this.plan.id === o.fromId && Math.abs(this.plan.at - now) < 260 ? this.plan : null;
      if (S && S.A.act && S.A.act.name === S.nm) { S.A.act.t0 += (now - S.at) / 1000; from = S; } else { from = this.swing(o.fromId, { type: o.type || 'drive', bh: o.backhand, x: o.x, y: o.y }, now); if (from) { wait = from.lead; from.A.act.t0 += wait / 1000; } }
      this.server = o.type && /serve|flick/.test(o.type) ? { id: o.fromId, type: o.type, until: now + wait } : null;
    } else if (o.fz != null && this.flight == null) this.netHit = now;
    const p = super.fly({ ...o, fromId: undefined, ...(pl ? { fz: o.fz ?? 2.2 } : {}) }); const f = this.flight; if (pl && f) { f.fx = pl.x; f.fy = pl.y; const d = Math.hypot((pl.x - o.x) * COURT_L, (pl.y - o.y) * COURT_W); f.dur = Math.max(170, (d / (o.speed || 10)) * 1000) * this.timeScale; }
    if (!f) return p; f.t0 = now + wait; f.cut = 0.8; f.from = from; f.type = o.type; f.fast = (o.speed || 0) > 18; f.hitAt = now + wait; this.ball.x = f.fx; this.ball.y = f.fy; this.plan = null;
    if (this.next) { const n = this.next; this.next = null; f.to = this.swing(n.id, n, f.t0 + f.dur + (n.gap || 0) + 22); this.plan = f.to; }
    return p;
  }

  /** 라켓 머리가 셔틀에 닿는 화면 자리 */
  contact(S) { const pl = this.players.get(S.id); if (!pl) return null; const [x, y] = this.toScreen(pl.x, pl.y); const c = S.A.cell(S.nm, S.hitF); const r = c.racket || [OX, OY - 40]; return { x: x + (r[0] - OX) * this.a, y: y + (r[1] - OY) * this.a }; }

  update(dt, now) {
    this.tick = (this.tick || 0) + 1; if (this.tick % 20 === 0 && this.host && (Math.abs(this.host.clientHeight - this.H) > 1 || Math.abs(this.host.clientWidth - this.W) > 1)) this.resize();
    if (this.host) this.host.dataset.low = this.orient === 'portrait' && (this.shg ?? 0) > this.H * 0.55 ? '1' : '';
    super.update(dt, now); this.trail = []; this.common(dt, now);
  }

  /** 선수 자세·셔틀의 화면 자리·라켓 자국 (직접 뛰는 코트와 함께 씀) */
  common(dt, now) {
    const t = now / 1000; const b = this.ball; const f = this.flight; this.crowdJoy = Math.max(0, this.crowdJoy - dt / 4); this.crowdHype = Math.max(0, this.crowdHype - dt / 1.6); const ts = Math.max(0.2, this.timeScale);
    this.list = [...this.players.values()].map((pl) => {
      const A = this.actor(pl); const L = A.left; const [sx, sy] = this.toScreen(pl.x, pl.y); const dx = A.px == null ? 0 : sx - A.px; const dy = A.px == null ? 0 : sy - A.py; const far = Math.hypot(dx, dy); const jump = far > 60; A.px = sx; A.py = sy; const v = jump ? 0 : far / this.pxPerM / Math.max(0.004, dt); A.sp = (A.sp ?? 0) + (v * ts - (A.sp ?? 0)) * 0.35; const ny = this.netYaw(pl.side); const move = far > 0.02 ? yawOf(dx, dy) : ny; const rel = wrap(move - ny); const m = this.moods.get(pl.p.id); let name; let yaw = ny; let back = 1;
      if (m && now >= m.t0 && A.sp < 1.6) { name = m.how || (m.k === 'joy' ? 'bCheer' : 'bSad'); if (m.k === 'joy') yaw = 0; if (name === 'touch') { const q = m.mate; yaw = this.yawTo(pl.x, pl.y, q.x, q.y); if (!m.done) { m.done = true; A.play(`bTouch${L}`, t, { pri: 1, yaw }); } name = 'bIdle'; } else if (name === 'stomp') { if (!m.done) { m.done = true; A.play(`bStomp${L}`, t, { pri: 1 }); } name = 'bHips'; } } else if (A.sp > 0.7) { if (Math.abs(rel) > 2.1) name = 'bBack'; else if (Math.abs(rel) > 0.85 && A.sp < 3.6) { name = 'bSide'; back = rel > 0 ? 1 : -1; } else { name = 'bRun'; yaw = move; } } else name = this.server || !f ? (this.zones && this.server?.id !== pl.p.id ? 'bGuard' : 'bReady') : f && f.fast ? 'bGuard' : 'bReady';
      if (this.poseOf) name = this.poseOf(name, pl, A, now) || name; const serving = this.server && this.server.id === pl.p.id && !A.act; if (serving && A.sp < 0.7) { A.hold = `${swingOf(this.server.type, false)}${L}`; } else A.hold = null;
      if (A.h != null && pl.st != null && pl.st < 55 && Math.random() < dt * 0.7) this.bits.push({ x: sx + 7 * this.a, y: sy - 38 * this.a, t: now }); if (!A.acting(t)) A.turn(yaw); A.base(`${name}${L}`, jump ? 0 : (far / this.a) * back, dt / ts ** 0.5); return { A, pl, sx, sy, own: this.highlight.has(pl.p.id), kit: this.kits[pl.side], name: pl.p.name, st: pl.st };
    });
    // 셔틀의 화면 자리: 라켓 머리에서 떠나 라켓 머리로
    const [gx, gy] = this.toScreen(b.x, b.y); let x = gx; let y = gy - this.up(b.z); let ground = gy; let groundX = gx;
    if (f && f.from) { const k = clamp((now - f.t0) / f.dur, 0, 1); if (!f.c0) { const c = this.contact(f.from); const [bx, by] = this.toScreen(f.fx, f.fy); f.c0 = c ? { x: c.x - bx, y: c.y - (by - this.up(f.fz)) } : { x: 0, y: 0 }; } const w = (1 - Math.min(1, k / 0.45)) ** 2; x += f.c0.x * w; y += f.c0.y * w; if (k <= 0) { const c = this.contact(f.from); if (c) { x = c.x; y = c.y; } } }
    if (f && f.to) { const k = clamp((now - f.t0) / (f.hitEnd ?? f.dur), 0, 1); const c = this.contact(f.to); const w = clamp((k - 0.5) / 0.5, 0, 1); const e = w * w * (3 - 2 * w); if (c) { x += (c.x - x) * e; y += (c.y - y) * e; } } else if (!f && this.plan && now < this.plan.at + 160) { const c = this.contact(this.plan); if (c) { x = c.x; y = c.y; } } else if (!f && this.server) { const q = this.list.find((z) => z.pl.p.id === this.server.id); if (q) { const w = this.netYaw(q.pl.side); x = q.sx + Math.sin(w) * 12 * this.a; y = q.sy + Math.cos(w) * 5 * this.a - 25 * this.a; ground = q.sy + 1; groundX = x; } }
    const mx = x - (this.shx ?? x); const my = y - (this.shy ?? y); const mv = Math.hypot(mx, my); if (mv > 0.5) { const an = Math.atan2(my, mx); this.ang = this.ang == null ? an : this.ang + wrap(an - this.ang) * (mv > 5 ? 0.8 : 0.35); } this.shx = x; this.shy = y; this.shg = ground; this.shz = b.z; this.shgx = groundX;
    if (f && now >= f.t0 && mv < 140) this.dots = [...(this.dots || []), { x, y, t: now, fast: f.fast }]; this.dots = (this.dots || []).filter((p) => now - p.t < 330);
    if (f && f.from && !f.hitDone && now >= f.t0) { f.hitDone = true; this.hits.push({ x, y, t: now, big: f.fast }); if (f.type === 'smash' || f.type === 'kill') this.shake = now; } this.hits = this.hits.filter((h) => now - h.t < 220);
    if (f && f.netFall) this.netHit = now;
    if (this.slide && now >= this.slide.at) { const q = this.list.find((z) => z.pl.p.id === this.slide.id); if (q && now < this.slide.at + 400) q.A.play(`bKneeSlide${q.A.left}`, t, { pri: 2, yaw: 0 }); this.slide = null; }
    // 라켓이 지나간 자리
    this.list.forEach((q) => { const act = q.A.act; if (!q.A.acting(t) || !act) return; const k = (t - act.t0) / act.dur; const h = ANIM[act.name].hit || 0; if (Math.abs(k - h) > 0.17) return; const c = q.A.frame(t); if (c.racket) this.swoosh.push({ id: q.pl.p.id, x: q.sx + (c.racket[0] - OX) * this.a, y: q.sy + (c.racket[1] - OY) * this.a, t: now, big: act.name.startsWith('bSmash') }); }); this.swoosh = this.swoosh.filter((p) => now - p.t < 150);
  }

  draw(now) {
    const cv = this.canvas(); if (!cv || !this.rect || !this.kits || !this.a) return; const ctx = cv.getContext('2d'); const { s, dpr: D, a } = this; const t = now / 1000; const key = `${this.flip}|${this.kits.A.hex}|${this.kits.B.hex}`;
    if (!this.floor || this.floorKey !== key) { this.floor = paintBdFloor(this, a); this.floorKey = key; } if (!this.board) this.board = paintBoard(this.kits, Math.ceil(this.W / a)); const list = this.list || [];
    const sk = this.shake && now - this.shake < 170 && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.round(Math.sin((now - this.shake) / 13) * 2 * (1 - (now - this.shake) / 170)) * s : 0;
    ctx.setTransform(1, 0, 0, 1, 0, sk); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, -9, cv.width, cv.height + 18); ctx.drawImage(this.floor, 0, 0, this.floor.width * s, this.floor.height * s); drawCrowd(this, ctx);
    ctx.setTransform(D, 0, 0, D, 0, sk); this.drawZone(ctx, now); ctx.setTransform(1, 0, 0, 1, 0, sk); this.drawMarks(ctx, now); this.drawGround?.(ctx, now);
    list.forEach((q) => { const lift = q.A.act && q.A.act.name.startsWith('bSmash') && q.A.acting(t) ? 4 : 0; drawProp(ctx, shadow(22 - lift, 9 - lift / 2), q.sx * D, q.sy * D, s); drawProp(ctx, q.own ? ring('#fde047', 28, 13) : ring(q.kit.hex), q.sx * D, q.sy * D, s); });
    const zc = clamp(this.shz || 0, 0, 8); const w = Math.max(4, Math.round(9 - zc)); drawProp(ctx, shadow(w, Math.max(2, Math.round(w / 2.2))), this.shgx * D, this.shg * D, s);
    ctx.setTransform(D, 0, 0, D, 0, sk); drawNames(this, ctx, false); ctx.setTransform(1, 0, 0, 1, 0, sk); ctx.imageSmoothingEnabled = false;
    const port = this.orient === 'portrait'; const [nx0, ny0] = this.toScreen(0.5, 0); const [nx1, ny1] = this.toScreen(0.5, 1); const wave = this.netHit && now - this.netHit < 700 ? 1 - (now - this.netHit) / 700 : 0;
    const items = list.map((q) => ({ y: q.sy, f: () => { if (q.A.hold && !q.A.acting(t)) { const c = q.A.cell(q.A.hold, 0); ctx.drawImage(c.c, c.x, c.y, CW, CH, Math.round(q.sx * D) - OX * s, Math.round(q.sy * D) - OY * s, CW * s, CH * s); } else q.A.draw(ctx, t, q.sx * D, q.sy * D, s); } }));
    if (port) items.push({ y: ny0 + 0.5, f: () => drawNet(ctx, this, 'all', wave) }); else { items.push({ y: Math.min(ny0, ny1) - 9, f: () => drawNet(ctx, this, 'back', wave) }, { y: Math.min(ny0, ny1) - 8, f: () => drawNet(ctx, this, 'front', wave) }); }
    this.addReferee(items, ctx, port, Math.max(nx0, nx1), ny0); items.push({ y: this.shg + 0.6, f: () => this.drawShuttleDots(ctx, now) }); items.sort((p, q) => p.y - q.y).forEach((i) => i.f());
    this.hits.forEach((h) => { const q = (now - h.t) / 220; const r = (h.big ? 13 : 8) * (0.4 + q * 0.8); ctx.fillStyle = h.big ? '#fdba74' : '#fef9c3'; const n = q < 0.5 ? 2 : 1; for (let i = 0; i < 8; i++) { const an = (i / 8) * Math.PI * 2 + 0.3; ctx.fillRect(Math.round((h.x + Math.cos(an) * r * a) * D), Math.round((h.y + Math.sin(an) * r * a) * D), n * s, n * s); } });
    const h = list.find((q) => q.own); if (h && !this.moods.size) drawProp(ctx, arrow(), h.sx * D, (h.sy - (BODY + 8) * a) * D + Math.round(Math.sin(now / 160)) * s, s, 0.5, 1);
    this.bits = this.bits.filter((b) => now - b.t < 800 && now >= b.t); this.bits.forEach((b) => drawProp(ctx, icon('sweat'), b.x * D, (b.y + ((now - b.t) / 800) * 9 * a) * D, s));
    ctx.setTransform(D, 0, 0, D, 0, 0); drawNames(this, ctx, true); this.drawOver?.(ctx, now); this.drawFx(ctx, now);
  }

  drawShuttleDots(ctx, now) {
    const { s, dpr: D, a } = this; (this.dots || []).forEach((p) => { const q = 1 - (now - p.t) / 330; const n = Math.max(1, Math.round((p.fast ? 4 : 2.4) * q)); ctx.globalAlpha = 0.8 * q; ctx.fillStyle = p.fast ? '#fb923c' : '#fef08a'; ctx.fillRect(Math.round(p.x * D - (n * s) / 2), Math.round(p.y * D - (n * s) / 2), n * s, n * s); }); ctx.globalAlpha = 1;
    for (let i = 1; i < this.swoosh.length; i++) { const p = this.swoosh[i - 1]; const q = this.swoosh[i]; if (p.id !== q.id) continue; const d = Math.hypot(q.x - p.x, q.y - p.y) / a; if (d > 46) continue; const k = 1 - (now - q.t) / 150; ctx.fillStyle = q.big ? '#fff7ed' : '#e0f2fe'; ctx.globalAlpha = 0.75 * k; const n = Math.max(1, Math.round((q.big ? 4 : 3) * k)); for (let j = 0; j <= d; j += 1.5) ctx.fillRect(Math.round((p.x + ((q.x - p.x) * j) / (d || 1)) * D), Math.round((p.y + ((q.y - p.y) * j) / (d || 1)) * D), n * s, n * s); } ctx.globalAlpha = 1;
    if (this.shx == null) return; if (this.shz > 2.6 && this.flight) { ctx.fillStyle = 'rgba(255,255,255,0.3)'; for (let y = this.shy + 10 * a; y < this.shg - 3 * a; y += 5 * a) ctx.fillRect(Math.round(this.shgx * D), Math.round(y * D), s, 2 * s); }
    const c = shuttleSprite(this.ang ?? -1.57, 1 + clamp(this.shz, 0, 8) * 0.18); drawProp(ctx, c, this.shx * D, this.shy * D, s);
  }

  /** 떨어진 자리: 안이면 동그라미, 밖이면 X */
  drawMarks(ctx, now) {
    const { s, dpr: D } = this; this.marks.forEach((m) => { const [x, y] = this.toScreen(m.x, m.y); const k = (now - m.t0) / 2200; if (k > 0.75 && Math.floor(now / 90) % 2) return; const dot = (dx, dy, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x * D) + dx * s, Math.round(y * D) + dy * s, 2 * s, 2 * s); }; if (m.kind === 'out') for (let i = -4; i <= 4; i++) { dot(i, Math.round(i * 0.7), '#f87171'); dot(i, -Math.round(i * 0.7), '#f87171'); } else { const r = 7 + Math.max(0, 6 - k * 30); for (let i = 0; i < 26; i++) { const an = (i / 26) * Math.PI * 2; dot(Math.round(Math.cos(an) * r), Math.round(Math.sin(an) * r * 0.55), m.kind === 'win' ? '#fde047' : '#4ade80'); } } });
  }

  /** 서브가 들어가야 할 칸 */
  drawZone(ctx, now) {
    if (!this.zones) return; const z = this.zones; const sIn = 0.46 / COURT_W; const sh = 1.98 / COURT_L; const lg = 0.76 / COURT_L; const A = z.side === 'A'; const n0 = A ? 0.5 - sh : 0.5 + sh; const f0 = A ? (z.singles ? 0 : lg) : (z.singles ? 1 : 1 - lg); const low = [z.singles ? sIn : 0, 0.5]; const high = [0.5, z.singles ? 1 - sIn : 1]; const v = z.right === A ? high : low;
    const [x0, y0] = this.toScreen(n0, v[0]); const [x1, y1] = this.toScreen(f0, v[1]); ctx.fillStyle = `rgba(253,224,71,${0.2 + 0.07 * Math.sin(now / 140)})`; ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  }

  /** 네트 옆 높은 의자에 앉은 심판 */
  addReferee(items, ctx, port, nx, ny) {
    const { s, a, dpr: D } = this; if (!port || this.W - nx < 25 * a) return; if (!this.ref) { this.ref = new Athlete({ id: 'referee' }, { ...crowdLook(3), shoe: 'white' }, kitOf('#334155', {})); this.ref.dir = 6; } const x = Math.min(this.W - 13 * a, nx + 22 * a); const y = ny + 6 * a; this.ref.base('sit', 0, 0.016); items.push({ y: y + 1, f: () => { drawChair(ctx, x * D, y * D, s); this.ref.draw(ctx, -1, x * D, (y - 17 * a) * D, s); } });
  }
}
