import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRally, LEVELS, flightPath, pathAt, shotOf, NET, NET_H, L, W } from './sim/engine/liveRally.js';
import { SHOTS } from './sim/rally.js';

const KEYS = ['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'ref', 'int', 'pst', 'dis', 'cmp', 'wrk']; const mk = (id, v, hand) => ({ id, name: id, pos: 'All', hand, ...Object.fromEntries(KEYS.map((k) => [k, v])) });
const make = (o = {}) => new LiveRally({ a: o.dbl ? [mk('a1', o.v ?? 65), mk('a2', o.v ?? 65, 'L')] : [mk('a1', o.v ?? 65)], b: o.dbl ? [mk('b1', o.w ?? 65), mk('b2', o.w ?? 65)] : [mk('b1', o.w ?? 65, 'L')], doubles: !!o.dbl, stat: (p, k) => p[k], seed: o.seed ?? 1, level: o.level || 'normal', target: o.target ?? 7, me: o.me });
const run = (m, each) => { let g = 0; while (!m.over && g++ < 120000) { each?.(m, g); m.step(1 / 60); } return m; };

test('셔틀은 겨눈 곳에 떨어지고 네트를 넘어요', () => {
  const T = { smash: [1.6, 2.55, 10.8], clear: [0.9, 2.5, 12.6], drop: [1.2, 2.5, 8.5], lift: [5.2, 0.5, 12.3], net: [5.9, 1.1, 7.6], drive: [3.5, 1.5, 11], block: [3.2, 0.8, 8], serveShort: [4.4, 1.08, 9], serveLong: [4.1, 1.08, 13], flick: [4.4, 1.08, 12.2] };
  Object.entries(T).forEach(([k, [x, z, to]]) => { const P = flightPath({ x, y: 3, z }, to, 4, k, 0.15, 0.6); const e = pathAt(P, P.T); assert.ok(Math.abs(e.x - to) < 0.35 && Math.abs(e.y - 4) < 0.3, `${k} ${e.x}`); assert.ok(P.zn > NET_H, `${k} 네트 ${P.zn}`); assert.equal(P.fault, null); assert.ok(P.T > 0.3 && P.T < 3, `${k} ${P.T}초`); });
  assert.ok(flightPath({ x: 1.6, y: 3, z: 2.5 }, 10.8, 3, 'smash', 0.13, 0.9).T < flightPath({ x: 0.9, y: 3, z: 2.5 }, 12.6, 3, 'clear', 1, 0.6).T);
});

test('네트에 걸리면 친 사람 쪽에 떨어져요', () => { ['drop', 'smash', 'net', 'serveShort'].forEach((k) => { const P = flightPath({ x: k === 'net' ? 6 : 2, y: 3, z: k === 'net' ? 0.9 : k === 'serveShort' ? 1 : 2.5 }, 9, 3, k, -0.08, 0.6); assert.equal(P.fault, 'net'); assert.ok(pathAt(P, P.T).x < NET, k); }); });

test('단추 하나가 셔틀 높이와 자리에 따라 알맞은 샷이 돼요', () => {
  assert.equal(shotOf('power', 2.5, 4.5), 'smash'); assert.equal(shotOf('power', 2, 1.2), 'kill'); assert.equal(shotOf('power', 1.2, 4), 'drive'); assert.equal(shotOf('far', 2.5, 5), 'clear'); assert.equal(shotOf('far', 0.4, 2), 'lift'); assert.equal(shotOf('short', 2.5, 5), 'drop'); assert.equal(shotOf('short', 0.8, 1.2), 'net'); assert.equal(shotOf('short', 0.8, 3.9, 'smash'), 'block');
  ['power', 'far', 'short'].forEach((b) => [0.3, 1, 1.6, 2, 2.6].forEach((z) => [0.5, 2, 4, 6].forEach((d) => assert.ok(SHOTS[shotOf(b, z, d, 'clear')]))));
});

test('컴퓨터끼리도 규칙대로 끝나요: 점수·서브권·서브 자리', () => {
  [false, true].forEach((dbl) => [1, 2, 3].forEach((seed) => {
    let sum = 0; const m = run(make({ dbl, seed, target: 7 })); assert.ok(m.over); const s = m.st.score; const hi = Math.max(s.A, s.B); const lo = Math.min(s.A, s.B); assert.ok((hi >= 7 && hi - lo >= 2) || hi === 11, `${s.A}:${s.B}`);
    m.events.forEach((e, i) => { if (e.type !== 'point') return; sum++; const next = m.events.slice(i + 1).find((x) => x.type === 'ready'); if (next) { assert.equal(next.side, e.winner); assert.equal(next.right, e.score[e.winner] % 2 === 0); } }); assert.equal(sum, s.A + s.B);
    m.ag.forEach((a) => { assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y)); assert.ok(a.side === 'A' ? a.x < NET : a.x > NET); });
  }));
});

test('때를 맞춰 누르면 이기고, 가만히 있으면 져요', () => {
  const play = (hand, seed) => { let key = null; return run(make({ seed, me: { side: 'A', id: 'a1' } }), (m) => { const c = m.cue; if (!hand) return; const g = m.gauge(); if (g != null && Math.abs(g - 0.5) < 0.05) m.press('short'); if (c && !c.set && !c.out && c.path !== key && m.t >= c.press) { key = c.path; m.press(c.z > 1.9 && c.d > 2.5 ? 'power' : 'far'); } }).winner; };
  let w = 0; let l = 0; for (let s = 1; s <= 8; s++) { if (play(true, s) === 'A') w++; if (play(false, s) === 'B') l++; } assert.ok(w >= 6, `맞춰 누름 ${w}/8`); assert.ok(l >= 7, `가만히 ${l}/8`);
});

test('완벽한 때일수록 겨눈 곳에 가까워요', () => { const m = make({ me: { side: 'A', id: 'a1' } }); const a = m.ctl; assert.ok(m.noise(a, 'smash', 0.95) < m.noise(a, 'smash', 0.6) && m.noise(a, 'smash', 0.6) < m.noise(a, 'smash', 0.3)); });

test('아무렇게나 눌러도 멈추지 않아요', () => {
  let r = 7; const R = () => { r = (r * 16807) % 2147483647; return r / 2147483647; }; ['easy', 'normal', 'hard'].forEach((level, i) => [false, true].forEach((dbl) => ['A', 'B'].forEach((side) => { const m = run(make({ level, dbl, seed: i + 3, me: { side, id: side === 'A' ? 'a1' : 'b1' } }), (x, g) => { if (g % 7) return; x.setInput(R() * 2 - 1, R() * 2 - 1); if (R() < 0.35) x.press(['power', 'far', 'short'][Math.floor(R() * 3)]); const f = x.frame(); assert.ok(f.ps.every((p) => p.x > -1.5 && p.x < L + 1.5 && p.y > -1.5 && p.y < W + 1.5) && Number.isFinite(f.b.z)); }); assert.ok(m.over, `${level} ${dbl} ${side}`); })));
  assert.ok(LEVELS.easy.foe < LEVELS.hard.foe);
});
