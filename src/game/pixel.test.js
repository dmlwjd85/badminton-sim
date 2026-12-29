import test from 'node:test';
import assert from 'node:assert/strict';
import { CW, CH, OX, drawAthlete, makePalette } from './sim/pixel/athleteDraw.js';
import { ANIM } from './sim/pixel/poses.js';
import { swingOf, JOYS, SADS } from './sim/pixel/posesRacket.js';
import { SHOTS } from './sim/rally.js';

const look = { style: 'spike', hair: '#262330', skin: 'tan' }; const kit = { shirt: '#ef4444', shorts: '#7f1d2d', num: 7 }; const pal = makePalette(look, kit);

test('모든 동작의 모든 장이 여덟 방향에서 그려지고, 칸 밖으로 잘리지 않아요', () => {
  Object.entries(ANIM).forEach(([name, A]) => {
    for (let i = 0; i < A.n; i++) for (let d = 0; d < 8; d++) {
      const t = A.loop ? i / A.n : i / (A.n - 1); const out = drawAthlete(A.pose(t), (d * Math.PI) / 4 + (A.spin ? A.spin(t) : 0), look, kit, pal); let n = 0; let edge = 0; let half = 0;
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const a = out[(y * CW + x) * 4 + 3]; if (!a) continue; n++; if (a !== 255) half++; if (x === 0 || y === 0 || x === CW - 1 || y === CH - 1) edge++; }
      assert.ok(n > 280, `${name} ${i}장 ${d}방향이 비어 보여요 (${n})`); assert.equal(edge, 0, `${name} ${i}장 ${d}방향이 잘렸어요`); assert.equal(half, 0, `${name}: 반투명 점`);
    }
  });
});

test('공을 차는 동작은 닿는 때가 정해져 있어요', () => { ['bOver', 'bSmash', 'bNet', 'bhDrive', 'bServe'].forEach((k) => assert.ok(ANIM[k].hit > 0.2 && ANIM[k].hit < 0.7, k)); });

test('샷마다 포핸드·백핸드, 오른손·왼손 스윙이 있어요', () => { Object.keys(SHOTS).forEach((t) => [false, true].forEach((bh) => ['', 'L'].forEach((l) => assert.ok(ANIM[swingOf(t, bh) + l], `${t} ${bh} ${l}`)))); });

test('몸 날리기·돌려 치기·묘기와 기쁨·아쉬움 몸짓이 모두 있어요', () => {
  const O = [{ dive: 'side' }, { dive: 'front' }, { round: true }, { trick: 'legs' }, { trick: 'behind' }, { spin: true }]; Object.keys(SHOTS).forEach((t) => O.forEach((o) => [false, true].forEach((bh) => assert.ok(ANIM[swingOf(t, bh, o)], `${t} ${JSON.stringify(o)}`))));
  [...JOYS, ...SADS].forEach((k) => assert.ok(ANIM[k] && ANIM[`${k}L`], k)); assert.ok(Object.keys(ANIM).filter((k) => /^b[A-Zh]/.test(k) && !k.endsWith('L')).length >= 55);
});

test('왼손잡이는 라켓이 반대쪽에 있어요', () => {
  const at = (name) => { const P = ANIM[name].pose(0); drawAthlete(P, Math.PI, look, kit, pal); return P.racketAt[0] - OX; }; // 등을 보인 모습
  assert.ok(at('bReady') > 3); assert.ok(at('bReadyL') < -3);
});
