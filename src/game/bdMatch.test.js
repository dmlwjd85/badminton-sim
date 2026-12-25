import test from 'node:test';
import assert from 'node:assert/strict';
import { BadmintonMatch, FORMATS, buildRubbers } from './sim/engine/bdMatch.js';
import { assistantAdvice, scoutPlan, teamAreas, winChance } from './sim/assistant.js';

const KEYS = ['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'ref', 'int', 'pst', 'dis', 'cmp', 'wrk'];
const mk = (id, v, o = {}) => { const p = { id, name: id, pos: 'All', hand: 'R' }; KEYS.forEach((k) => { p[k] = v; }); return { ...p, ...o }; };
const line = (s, v, o) => { const a = [0, 1, 2, 3].map((i) => mk(s + i, v, o)); return { doubles1: [{ ...a[0], pos: 'Rear' }, { ...a[1], pos: 'Front' }], single: a[2], doubles2: [{ ...a[1], pos: 'Rear' }, { ...a[3], pos: 'Front' }] }; };
const T = { style: 'balanced', target: 'middle', serve: 'mix' };
const make = (ev, a, b, seed, fmt = '1x15', oa = {}, ob = {}) => new BadmintonMatch({ rubbers: buildRubbers(ev, line('a', a), line('b', b, ob)), fmt: FORMATS[fmt], A: { tactic: { ...T, ...oa }, human: true }, B: { tactic: T }, stat: (p, k) => p[k], genderOf: () => 'M', seed });

test('같은 씨앗이면 같은 경기, 단체전은 2승 먼저', () => {
  const x = make('team', 65, 65, 9).runToEnd(); const y = make('team', 65, 65, 9).runToEnd();
  assert.deepEqual(x.results, y.results);
  for (let i = 1; i <= 12; i++) { const M = make('team', 65, 64, i).runToEnd(); assert.equal(Math.max(M.wins.A, M.wins.B), 2); assert.ok(M.results.length >= 2 && M.results.length <= 3); }
});

test('점수 규칙과 기록이 맞는다', () => {
  for (const fmt of Object.keys(FORMATS)) for (let i = 1; i <= 6; i++) {
    const M = make('doubles', 66, 64, i, fmt).runToEnd(); const F = FORMATS[fmt]; const S = M.stats;
    M.gameLog.forEach((g) => { const hi = Math.max(g.score.A, g.score.B); const lo = Math.min(g.score.A, g.score.B); assert.ok(hi >= F.target && hi <= F.cap); assert.ok(hi - lo >= 2 || hi === F.cap); if (hi > F.target && hi < F.cap) assert.equal(hi - lo, 2); });
    assert.equal(S.A.pts + S.B.pts, S.rallies); assert.equal(S.A.win + S.B.err, S.A.pts); assert.equal(S.B.win + S.A.err, S.B.pts); assert.equal(S.land.length, S.rallies);
    Object.values(S.players).forEach((p) => assert.ok(p.rate >= 4.5 && p.rate <= 10)); assert.ok(S.A.smashW <= S.A.smash);
  }
});

test('next()만으로는 점수·기록이 바뀌지 않는다 (화면이 결과를 미리 보이지 않게)', () => {
  const M = make('doubles', 65, 65, 4); M.commit(M.next()); const a = JSON.stringify([M.st.score, M.stats.A, M.stam]); const r = M.next(); assert.equal(JSON.stringify([M.st.score, M.stats.A, M.stam]), a); M.commit(r); assert.equal(M.st.score.A + M.st.score.B, 1);
});

test('능력치가 높으면 더 자주 이기고, 약한 백핸드를 노리면 도움이 된다', () => {
  let w = 0; let bh = 0; let mid = 0; const N = 160;
  for (let i = 1; i <= N; i++) { if (make('doubles', 70, 62, i).runToEnd().winner === 'A') w++; if (make('doubles', 64, 65, i, '1x15', { target: 'backhand' }, { dis: 42 }).runToEnd().winner === 'A') bh++; if (make('doubles', 64, 65, i, '1x15', { target: 'corners' }, { dis: 42 }).runToEnd().winner === 'A') mid++; }
  assert.ok(w > N * 0.8, `${w}`); assert.ok(bh > mid - 8, `백핸드 ${bh} 구석 ${mid}`);
});

test('감독: 외치기는 쉬는 시간이 있고, 작전과 조언이 반영된다', () => {
  const M = make('doubles', 60, 66, 2); for (let i = 0; i < 12 && !M.over; i++) M.commit(M.next());
  const r = M.shout('A', 'cheer'); assert.ok(r.ok && r.why); assert.ok(M.shout('A', 'calm').wait > 0); M.setTactic('A', 'style', 'rally'); assert.equal(M.teams.A.tac.style, 'rally');
  assistantAdvice(M, 'A').forEach((x) => { assert.ok(x.title && x.why); }); assert.equal(M.teamTalk('A', 'encourage').length, 2);
  const s = (p, k) => p[k]; const L = [mk('x', 70)]; const O = [mk('y', 60, { dis: 45 })]; const { plan, why } = scoutPlan(teamAreas(L, s), teamAreas(O, s), { event: 'singles', dis: 45 }); assert.equal(plan.target, 'backhand'); assert.equal(plan.style, 'attack'); assert.equal(why.length, 3);
  const w = winChance(65, 65); assert.equal(w.a + w.b, 100);
});
