import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getStat } from './stats.js';
import {
  coverageRadii, pointInCoverage, singlesHalfCoverageRatio,
  coveragePathPoints, coverageColorFor, COVER_COLORS,
  COVER_HOME_DEPTH, depthX, SINGLES_IN,
} from './sim/coverage.js';

const homeX = depthX('A', COVER_HOME_DEPTH);
const homeY = 0.5;

test('옛 serve(dis) 값을 백핸드로 읽어 와요. 새 값이 있으면 그걸 우선해요', () => {
  assert.equal(getStat({ dis: 80 }, 'dis'), 80);
  assert.equal(getStat({ dis: 80 }, 'bh'), 80);
  assert.equal(getStat({ dis: 80 }, 'backhand'), 80);
  assert.equal(getStat({ bh: 90, dis: 80 }, 'dis'), 90);
  assert.equal(getStat({ backhand: 77, dis: 50 }, 'bh'), 77);
  // 값이 없으면 기본 55
  assert.equal(getStat({}, 'dis'), 55);
  assert.equal(getStat({ pac: 70 }, 'bh'), 55);
});

test('단식 95점 선수가 홈에 서면 한쪽 단식 코트를 98% 이상 덮어요', () => {
  const r = coverageRadii(95, 95);
  const ratio = singlesHalfCoverageRatio(r, 'A', 'R', 160);
  assert.ok(ratio >= 0.98, `cover ${ratio}`);
});

test('점수가 낮으면 커버율이 줄고, 95보다 높으면 조금 더 넓어요', () => {
  const high = singlesHalfCoverageRatio(coverageRadii(95, 95), 'A', 'R', 120);
  const mid = singlesHalfCoverageRatio(coverageRadii(70, 70), 'A', 'R', 120);
  const low = singlesHalfCoverageRatio(coverageRadii(50, 50), 'A', 'R', 120);
  const top = singlesHalfCoverageRatio(coverageRadii(99, 99), 'A', 'R', 120);
  assert.ok(mid < high - 0.08, `70 ${mid} vs 95 ${high}`);
  assert.ok(low < mid, `50 ${low} vs 70 ${mid}`);
  assert.ok(top >= high, `99 ${top} vs 95 ${high}`);
});

test('백핸드 쪽 반지름이 포핸드 쪽보다 짧고, 뒤가 앞보다 짧아요', () => {
  const r = coverageRadii(95, 95);
  assert.ok(r.bh < r.fh, `bh ${r.bh} fh ${r.fh}`);
  assert.ok(r.back < r.front, `back ${r.back} front ${r.front}`);
  // 같은 거리: 포핸드 옆은 들어가고, 더 짧은 백핸드 바깥점은 안 들어가요
  const midD = (r.bh + r.fh) / 2;
  const fhY = homeY + midD / 6.1; // COURT_W
  const bhY = homeY - midD / 6.1;
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, fhY), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, bhY), false);
  const midDepth = (r.back + r.front) / 2;
  const frontX = homeX + midDepth / 13.4; // toward net for A
  const backX = homeX - midDepth / 13.4;
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, frontX, homeY), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, backX, homeY), false);
});

test('백핸드만 낮으면 백핸드 쪽만 줄고, 풋워크가 같으면 포핸드 쪽은 유지돼요', () => {
  const full = coverageRadii(95, 95);
  const weakBh = coverageRadii(95, 60);
  assert.ok(weakBh.bh < full.bh);
  assert.equal(+weakBh.fh.toFixed(5), +full.fh.toFixed(5));
  assert.equal(+weakBh.front.toFixed(5), +full.front.toFixed(5));
});

test('95점 홈 위치에서 네트 가운데·끝선 가운데·단식 옆줄 가운데는 덮여요', () => {
  const r = coverageRadii(95, 95);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, 0.5, 0.5), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, 0, 0.5), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, 1 - SINGLES_IN), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, SINGLES_IN), true);
});

test('커버 경로가 닫힌 도형이고, 4명 색이 모두 달라요', () => {
  const r = coverageRadii(95, 95);
  const pts = coveragePathPoints(homeX, homeY, 'A', 'R', r, 48);
  assert.ok(pts.length >= 48);
  assert.ok(Math.abs(pts[0].x - pts[pts.length - 1].x) < 1e-9);
  assert.ok(Math.abs(pts[0].y - pts[pts.length - 1].y) < 1e-9);
  const cols = [
    coverageColorFor('A', 0), coverageColorFor('A', 1),
    coverageColorFor('B', 0), coverageColorFor('B', 1),
  ];
  assert.equal(new Set(cols).size, 4);
  assert.deepEqual([COVER_COLORS.A[0], COVER_COLORS.A[1], COVER_COLORS.B[0], COVER_COLORS.B[1]], cols);
});
