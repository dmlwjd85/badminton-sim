/**
 * 직접 뛰는 배드민턴 화면: PixelCourt에 실시간 엔진(engine/liveRally.js)의 순간을 그리고 조작 도움 표시를 더했어요.
 *
 * - 우리 편은 늘 아래(가로 화면은 왼쪽). B팀이면 코트를 뒤집어 보여 줘요(flip)
 * - 발밑의 노란 동그라미 = 칠 자리, 줄어드는 동그라미 = 누를 때 (겹치는 순간이 완벽!)
 * - 시계는 엔진 시계를 써서, 멈추면 동작·글씨도 함께 멈춰요
 */
import { COURT_L, COURT_W, getSimOrientation } from './court.js';
import { PixelCourt, BODY } from './pixelCourt.js';
import { ring, drawProp } from './pixel/athleteSprites.js';
import { fontStack } from '../utils.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class PlayCourt extends PixelCourt {
  constructor(o) { super(o); this.bubbles = []; this.pops = []; this.actN = 0; this.now = 0; this.ui = {}; }

  clock() { return this.now; }

  /** 휴대폰은 조이스틱·단추 자리를 비우고 코트를 앉혀요 */
  resize() { const w = this.host?.clientWidth || 0; const h = this.host?.clientHeight || 0; this.auto = h > w * 0.95 ? 'portrait' : 'landscape'; super.resize(); }

  get orient() { return this.auto || getSimOrientation(); }

  set orient(v) { /* 화면 크기에 맞춰 저절로 정해요 */ }

  pad(port, w, h) { if (port) return { side: 64, low: Math.max(150, Math.min(176, h * 0.26)), sag: 0, k: 1.5 }; const roomy = w > 900 && h > 480; return { side: roomy ? 90 : Math.max(56, w * 0.3), low: roomy ? 84 : 20, sag: 0, k: 1.14 }; }

  /** 조이스틱(화면 방향) → 코트 방향(m) */
  courtVec(x, y) { const k = this.flip ? -1 : 1; return this.orient === 'portrait' ? [-y * k, x * k] : [x * k, y * k]; }

  reset(E) { this.E = E; this.actN = 0; this.players.clear(); this.actors = new Map(); this.moods.clear(); this.flight = null; this.plan = null; this.swings = new Map(); this.path = null; this.bubbles = []; this.pops = []; this.marks = []; this.dots = []; this.hits = []; this.swoosh = []; this.fx = null; this.slide = null; this.crowdJoy = 0; this.now = E.t * 1000; this.setRosters(E.o.a, E.o.b); this.highlight = new Set([E.me.id]); }

  /** 엔진의 지금을 화면에. dt: 엔진 시간(초) */
  sync(dt) {
    const E = this.E; const now = (this.now = E.t * 1000); this.tick = (this.tick || 0) + 1; if (this.tick % 20 === 0 && this.host && (Math.abs(this.host.clientHeight - this.H) > 1 || Math.abs(this.host.clientWidth - this.W) > 1)) this.resize(); if (!this.rect) return;
    const F = E.frame(); this.frame = F; F.ps.forEach((q) => { const pl = this.players.get(q.id); if (!pl) return; pl.x = q.x / COURT_L; pl.y = q.y / COURT_W; pl.tx = pl.x; pl.ty = pl.y; pl.st = q.st; });
    this.ball.x = F.b.x / COURT_L; this.ball.y = F.b.y / COURT_W; this.ball.z = F.b.z; const held = !!F.b.held; this.server = held ? { id: F.b.held, type: this.serveType || (E.dbl ? 'serveShort' : 'serveLong') } : null;
    // 엔진이 알려 준 동작
    E.acts.forEach((a) => {
      if (a.n <= this.actN) return; this.actN = a.n; const pl = this.players.get(a.id); if (!pl) return; const A = this.actor(pl);
      if (a.kind === 'swing') { this.moods.delete(a.id); if (/serve|flick/.test(a.type)) { this.serveType = a.type; this.server = { id: a.id, type: a.type }; } const S = this.swing(a.id, a, a.at * 1000); if (S) { this.swings.set(a.id, S); this.next = S; } } else if (!(a.soft && A.acting(now / 1000))) A.play(`${a.anim}${A.left}`, now / 1000, { pri: a.pri || 0, yaw: this.netYaw(pl.side) });
    });
    // 셔틀 길이 바뀌면: 누가 언제 쳤는지 이어 붙이기
    const P = E.path; if (held || !P) { this.flight = null; this.path = null; if (held) this.next = this.next && this.next.id === F.b.held ? this.next : null; } else if (!P.done) {
      if (this.path !== P && !(P.by == null)) { this.path = P; this.serveType = null; const S = this.swings.get(P.by); this.flight = { fx: P.x0 / COURT_L, fy: P.y0 / COURT_W, fz: P.Z[0], from: S && Math.abs(S.at - P.t0 * 1000) < 260 ? S : null, to: null, t0: P.t0 * 1000, dur: P.T * 1000, type: P.type, fast: /smash|kill|drive|push/.test(P.type) }; this.next = null; }
      const f = this.flight; if (f && this.next && this.next.at > f.t0 && !f.to) { f.to = this.next; f.hitEnd = this.next.at - f.t0; this.next = null; } if (f && f.to && now > f.to.at + 90) f.to = null; // 헛스윙이면 셔틀은 그대로 지나감
    } else this.flight = null;
    this.marks = this.marks.filter((m) => now - m.t0 < 1500); this.common(dt, now); this.crowdHype = Math.max(this.crowdHype, E.shots.length > 8 ? 0.7 : 0);
  }

  /** 공통 자세 위에: 높이 뜬 셔틀을 기다릴 때는 왼손을 들고 겨누기 */
  poseOf(name, pl, A) {
    const E = this.E; const P = E.path; if (E.phase === 'rally' && P && P.to === pl.side && E.recv === pl.p.id && A.sp < 1.1 && !A.act) { const a = E.ag.get(pl.p.id); const c = a && (a.hit?.c || a.plan || (E.cue && a.id === E.me.id ? E.cue : null)); if (c && c.z > 1.9 && c.d > 2.2) return 'bAim'; }
    if (E.phase === 'ready' && A.sp < 0.7 && !this.moods.has(pl.p.id)) { if (pl.st < 62 && !A.act && Math.random() < 0.006) A.play(`bWipe${A.left}`, this.now / 1000, { pri: 0 }); return pl.st < 50 ? 'bTired' : ['bIdle', 'bHop', 'bTwirl', 'bStretch', 'bCheck'][A.h % 5]; } return name;
  }

  bubble(id, text, ms = 900, color = '#ffffff') { this.bubbles = this.bubbles.filter((b) => b.id !== id); this.bubbles.push({ id, text, ms, color, t: performance.now() }); }

  pop(id, text, color = '#fde047', big) { const q = this.list && this.list.find((z) => z.pl.p.id === id); if (q) { this.pops = this.pops.filter((p) => p.id !== id); this.pops.push({ id, x: q.sx, y: q.sy - (BODY + 12) * this.a, text, color, big, t: performance.now() }); } }

  /** 높이 안내선은 낮을 때도 보이게 */
  drawShuttleDots(ctx, now) { const { s, dpr: D, a } = this; if (this.shx != null && this.flight && this.shz > 0.8 && this.shz <= 2.6) { ctx.fillStyle = 'rgba(255,255,255,0.26)'; for (let y = this.shy + 9 * a; y < this.shg - 3 * a; y += 5 * a) ctx.fillRect(Math.round(this.shgx * D), Math.round(y * D), s, 2 * s); } super.drawShuttleDots(ctx, now); }

  /** 발밑: 칠 자리와 누를 때, 겨눈 곳 */
  drawGround(ctx, now) {
    const E = this.E; const c = E.cue; const { s, a, dpr: D } = this; if (this.quiet) return; const at = (x, y) => this.toScreen(x / COURT_L, y / COURT_W); const X = (x, y, col, n = 5) => { ctx.fillStyle = col; for (let i = -n; i <= n; i++) { ctx.fillRect(Math.round(x * D) + i * s, Math.round(y * D) + Math.round(i * 0.62) * s, 2 * s, 2 * s); ctx.fillRect(Math.round(x * D) + i * s, Math.round(y * D) - Math.round(i * 0.62) * s, 2 * s, 2 * s); } };
    if (c && E.phase === 'rally') {
      if (c.out && E.level !== 'hard') { const [x, y] = at(E.path.land.x, E.path.land.y); X(x, y, Math.floor(now / 130) % 2 ? '#f87171' : '#fecaca', 6); } else {
        const me = E.ctl; const st = c.set ? { x: me.x, y: me.y } : E.stance(me, c); const [x, y] = at(st.x, st.y); const left = c.press - E.t; const w = E.lv.win; const hit = Math.abs(left) <= 0.075 * w; const col = c.set ? '#4ade80' : hit ? '#4ade80' : left < 0 ? '#f87171' : '#fde047'; drawProp(ctx, ring(col, 30, 14), x * D, y * D, s); if (hit && !c.set) drawProp(ctx, ring('#ffffff', 34, 16), x * D, y * D, s);
        if (!c.set && left > 0) { const r = clamp(left / 0.9, 0, 1); const W = 30 + Math.round((r * 44) / 2) * 2; drawProp(ctx, ring(hit ? '#4ade80' : '#ffffff', W, Math.round(W * 0.47)), x * D, y * D, s); }
      }
    }
    const h = E.ctl && E.ctl.hit; if (h && h.c && E.phase === 'rally') { const T = this.aimAt(h); if (T) { const [x, y] = at(T.x, T.y); drawProp(ctx, ring('#fb923c', 22 + (Math.floor(now / 90) % 2) * 4, 10 + (Math.floor(now / 90) % 2) * 2), x * D, y * D, s); } }
    if (this.zones && E.phase === 'serve' && E.server.id === E.me.id && E.me.in.m > 0.3) { const y = E.zoneY(E.me.in.y); const d = E.dbl ? 2.5 : 2.4; const [sx, sy] = at(6.7 + (E.server.side === 'A' ? 1 : -1) * d, y); drawProp(ctx, ring('#fb923c', 22, 10), sx * D, sy * D, s); }
  }

  /** 스윙 중 겨눈 곳: 조이스틱을 밀면 바로 따라 움직여요 */
  aimAt(h) { const E = this.E; if (E.me.in.m < 0.3 && h.to) return h.to; const keep = E.rng; E.rng = () => 0.5; const T = E.aimFor(E.ctl, h.type); E.rng = keep; return T; }

  /** 선수 위: 서브 막대·말풍선·떠오르는 글 */
  drawOver(ctx) {
    const E = this.E; const { a } = this; const real = performance.now(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const g = E.gauge();
    if (g != null && !E.server.hit && !this.quiet) { const q = this.list.find((z) => z.pl.p.id === E.me.id); if (q) { const w = 62 * a; const h = 8 * a; const x = clamp(q.sx, w / 2 + 6, this.W - w / 2 - 6) - w / 2; const y = q.sy - (BODY + 20) * a; const R = (x0, x1, c) => { ctx.fillStyle = c; ctx.fillRect(x + w * x0, y, w * (x1 - x0), h); }; ctx.fillStyle = '#0b1220'; ctx.fillRect(x - 2 * a, y - 2 * a, w + 4 * a, h + 4 * a); R(0, 1, '#b91c1c'); R(0.2, 0.8, '#eab308'); R(0.38, 0.62, '#22c55e'); ctx.fillStyle = '#0b1220'; ctx.fillRect(x + w * g - 2.5 * a, y - 3 * a, 5 * a, h + 6 * a); ctx.fillStyle = '#fff'; ctx.fillRect(x + w * g - 1.2 * a, y - 2 * a, 2.4 * a, h + 4 * a); } }
    const tag = (x, y, text, bg, ink) => { ctx.font = `800 12.5px ${fontStack('body')}`; const w = ctx.measureText(text).width + 14; const X = Math.round(clamp(x, w / 2 + 3, this.W - w / 2 - 3)); const Y = Math.round(Math.max(14, y)); ctx.fillStyle = '#0b1220'; ctx.fillRect(X - w / 2 - 1.5, Y - 11, w + 3, 21); ctx.fillStyle = bg; ctx.fillRect(X - w / 2, Y - 9.5, w, 18); ctx.fillStyle = '#0b1220'; ctx.fillRect(X - 4, Y + 8, 8, 4); ctx.fillStyle = bg; ctx.fillRect(X - 2.5, Y + 7.5, 5, 4); ctx.fillStyle = ink; ctx.fillText(text, X, Y + 0.5); };
    this.bubbles = this.bubbles.filter((b) => real - b.t < b.ms); this.bubbles.forEach((b) => { const q = this.list.find((z) => z.pl.p.id === b.id); if (q) tag(q.sx, q.sy - (BODY + 11) * a, b.text, b.color, '#111827'); });
    this.pops = this.pops.filter((p) => real - p.t < 900); this.pops.forEach((p) => { const q = this.list.find((z) => z.pl.p.id === p.id); if (q) { p.x = q.sx; p.y = q.sy - (BODY + 12) * a; } const k = (real - p.t) / 900; const e = 1 - (1 - Math.min(1, k * 3)) ** 3; const fs = Math.round((p.big ? 23 : 17) * clamp(a, 1, 1.6)); ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1; ctx.font = `900 ${fs}px ${fontStack('body')}`; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1220'; const x = clamp(p.x, 54, this.W - 54); const y = Math.max(20, p.y - e * 18); ctx.strokeText(p.text, x, y); ctx.fillStyle = p.color; ctx.fillText(p.text, x, y); ctx.globalAlpha = 1; });
  }
}
