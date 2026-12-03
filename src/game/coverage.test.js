import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getStat } from './stats.js';
import {
  coverageRadii, pointInCoverage, singlesHalfCoverageRatio,
  coveragePathPoints, coverageColorFor, COVER_COLORS,
  COVER_HOME_DEPTH, depthX, SINGLES_IN, COURT_L,
  defaultFacing, readFacing, readStepFacing, isOnOwnSide, isOnOwnCourt,
  LONG_PRESS_MS, MOVE_SLOP_PX, gestureAfterMove, isDoubleTap,
  facingFromCourtPoints, lerpAngle,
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
  assert.equal(+((r.back / r.front).toFixed(5)), 0.5);
  // 같은 거리: 포핸드 옆은 들어가고, 더 짧은 백핸드 바깥점은 안 들어가요
  const midD = (r.bh + r.fh) / 2;
  const fhY = homeY + midD / 6.1; // COURT_W
  const bhY = homeY - midD / 6.1;
  const noClip = { clipAtNet: false };
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, fhY, noClip), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, bhY, noClip), false);
  const midDepth = (r.back + r.front) / 2;
  const frontX = homeX + midDepth / 13.4; // toward net for A (기하만 볼 때는 네트 너머도 허용)
  const backX = homeX - midDepth / 13.4;
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, frontX, homeY, noClip), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, backX, homeY, noClip), false);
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

test('네트에서 자르면 상대 코트 점은 커버에 들어가지 않아요. 자기 코트 98%는 유지돼요', () => {
  const r = coverageRadii(95, 95);
  const pastNet = 0.5 + 0.4 / COURT_L; // 네트 너머 0.4m (예전엔 타원 안)
  assert.equal(isOnOwnSide('A', pastNet), false);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, pastNet, 0.5, { clipAtNet: false }), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, pastNet, 0.5), false);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, 0.5, 0.5), true); // 네트 선은 포함
  const ratio = singlesHalfCoverageRatio(r, 'A', 'R', 160);
  assert.ok(ratio >= 0.98, `clipped own-half cover ${ratio}`);
  // B팀도 자기 반쪽만
  const bx = depthX('B', COVER_HOME_DEPTH);
  const pastNetB = 0.5 - 0.4 / COURT_L;
  assert.equal(pointInCoverage(bx, 0.5, 'B', 'R', r, pastNetB, 0.5, { clipAtNet: false }), true);
  assert.equal(pointInCoverage(bx, 0.5, 'B', 'R', r, pastNetB, 0.5), false);
});

test('방향을 돌리면 타원의 앞·포핸드 쪽도 같이 돌아가요', () => {
  const r = coverageRadii(95, 95);
  // 오른쪽으로 90도(+y): 앞은 위쪽 y. 기하만 볼 때는 코트 자르기를 끄고,
  // 코트 안 점으로는 잘린 뒤에도 앞쪽이 맞는지 봐요.
  const face = Math.PI / 2;
  const mid = (r.back + r.front) / 2;
  const frontY = homeY + mid / 6.1;
  const backY = homeY - mid / 6.1;
  const noClip = { facing: face, clipAtNet: false };
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, frontY, noClip), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, backY, noClip), false);
  const insideFrontY = homeY + 2.4 / 6.1;
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, insideFrontY, { facing: face }), true);
});

test('저장된 방향이 없으면 네트 쪽, 있으면 그 값을 써요 (옛 장면과 호환)', () => {
  assert.equal(defaultFacing('A'), 0);
  assert.equal(defaultFacing('B'), Math.PI);
  assert.equal(readFacing({ side: 'A' }), 0);
  assert.equal(readFacing({ side: 'B' }), Math.PI);
  assert.equal(readFacing({ side: 'A', facing: 1.2 }), 1.2);
  assert.equal(readStepFacing({ x: 0.2, y: 0.5 }, 'A'), 0);
  assert.equal(readStepFacing({ x: 0.2, y: 0.5, facing: 0.7 }, 'A'), 0.7);
  assert.equal(readFacing({ side: 'A', facing: 0 }), 0);
});

test('길게 누르기 0.5초·움직임 허용치, 두 번 누르기 판별', () => {
  assert.equal(LONG_PRESS_MS, 500);
  assert.equal(gestureAfterMove(200, 4), 'pending');
  assert.equal(gestureAfterMove(200, MOVE_SLOP_PX + 1), 'move');
  assert.equal(gestureAfterMove(500, 4), 'rotate');
  assert.equal(gestureAfterMove(600, MOVE_SLOP_PX + 1), 'move');
  const a = { id: 'a1', t: 1000, px: 10, py: 10 };
  assert.equal(isDoubleTap(a, { id: 'a1', t: 1250, px: 12, py: 11 }), true);
  assert.equal(isDoubleTap(a, { id: 'a1', t: 1500, px: 12, py: 11 }), false);
  assert.equal(isDoubleTap(a, { id: 'b1', t: 1100, px: 10, py: 10 }), false);
});

test('코트 두 점으로 바라보는 각도를 구해요', () => {
  assert.ok(Math.abs(facingFromCourtPoints(0.25, 0.5, 0.5, 0.5) - 0) < 1e-9);
  assert.ok(Math.abs(facingFromCourtPoints(0.75, 0.5, 0.5, 0.5) - Math.PI) < 1e-9);
  const mid = lerpAngle(0, Math.PI, 0.5);
  assert.ok(Math.abs(Math.abs(mid) - Math.PI / 2) < 1e-9);
});

test('복식 옆줄·뒷줄 밖으로는 나가지 않아요. 자기 단식 코트 98%는 유지돼요', () => {
  const r = coverageRadii(95, 95);
  const noClip = { clipAtNet: false };
  // 복식 옆줄 밖
  assert.equal(isOnOwnCourt('A', homeX, 1.02), false);
  assert.equal(isOnOwnCourt('A', homeX, -0.05), false);
  assert.equal(isOnOwnCourt('A', -0.02, 0.5), false);
  assert.equal(isOnOwnCourt('A', 0, 0.5), true);
  assert.equal(isOnOwnCourt('A', 0.5, 0), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, 1.02, noClip), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, 1.02), false);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, -0.02, 0.5, noClip), true);
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, -0.02, 0.5), false);
  // 돌려도 코트 밖은 잘려요
  const face = Math.PI / 2;
  assert.equal(pointInCoverage(homeX, homeY, 'A', 'R', r, homeX, 1.02, { facing: face }), false);
  const ratio = singlesHalfCoverageRatio(r, 'A', 'R', 160);
  assert.ok(ratio >= 0.98, `own singles half still ${ratio}`);
});
