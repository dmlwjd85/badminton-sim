/**
 * 전술판 커버 범위
 *
 * 실제 배드민턴과 같이, 커버는 원형이 아니라 비대칭 타원이에요.
 * - 풋워크가 이동 반경을 정해요.
 * - 포핸드 쪽이 백핸드 쪽보다 조금 넓어요(뒤쪽 백핸드가 가장 어렵습니다).
 * - 앞으로 달려 나가기가 뒤로 물러나기보다 쉬워서, 앞 반지름이 뒤보다 길어요.
 * - 단식 홈(네트에서 3.3m, 가운데)에 풋워크·백핸드 95점 선수가 서면
 *   한쪽 단식 코트를 거의 다 덮어요(면적의 98% 이상). 낮으면 빈 곳이 생기고, 높으면 조금 넘쳐요.
 *
 * 아래 상수는 한곳에서만 바꾸면 전체(계산·그림·시험)에 반영돼요.
 */
// court.js와 같은 값. 이 파일은 그림 모듈을 불러오지 않아 시험이 가볍게 돌아가요.
export const COURT_L = 13.4;
export const COURT_W = 6.1;
export const SINGLES_IN = 0.46 / COURT_W;
export function depthX(side, d) {
  const off = Math.max(-1, Math.min(6.7, d)) / COURT_L;
  return side === 'A' ? 0.5 - off : 0.5 + off;
}

/** 단식 기본 홈 위치 (네트에서 m). 전술판 단식 배치와 같아요. */
export const COVER_HOME_DEPTH = 3.3;

/** 95점 기준, 앞으로(네트 쪽) 반지름 (m) */
export const COVER_FRONT_AT_95 = 4.43;
/** 뒤 반지름 = 앞 × 이 비율 (1보다 작음) */
export const COVER_BACK_RATIO = 0.86;
/** 95점 기준, 포핸드 쪽 반지름 (m) */
export const COVER_FOREHAND_AT_95 = 3.34;
/** 백핸드 쪽 반지름 = 포핸드 × 이 비율 × (백핸드/95). 능력치가 같으면 포핸드보다 짧아요. */
export const COVER_BACKHAND_RATIO = 0.88;
/** 모양 지수. 2면 순수한 타원, 커질수록 모서리가 조금 채워져요. 2.5는 타원 느낌을 유지하면서 단식 코트를 98% 덮고도 바깥으로 덜 넘치게 해요. */
export const COVER_EXPONENT = 2.5;
/** 타원 채우기 투명도. 겹치면 색이 쌓여 더 진해져요. */
export const COVER_ALPHA = 0.32;
/**
 * 색약도 구분되는 4색 (Wong 팔레트).
 * 우리 팀(A)은 따뜻한 주황·보라, 상대(B)는 차가운 파랑·청록.
 */
export const COVER_COLORS = {
  A: ['#E69F00', '#CC79A7'],
  B: ['#0072B2', '#009E73'],
};

const clampStat = (v) => Math.max(1, Math.min(99, Number(v) || 0));

/** 풋워크·백핸드 → 네 방향 반지름(m) */
export function coverageRadii(footwork, backhand) {
  const fw = clampStat(footwork) / 95;
  const bh = clampStat(backhand) / 95;
  const front = COVER_FRONT_AT_95 * fw;
  const back = COVER_FRONT_AT_95 * COVER_BACK_RATIO * fw;
  const fh = COVER_FOREHAND_AT_95 * fw;
  const bhs = COVER_FOREHAND_AT_95 * COVER_BACKHAND_RATIO * fw * bh;
  return { front, back, fh, bh: bhs };
}

/**
 * 코트 좌표(0~1)에서 한 점이 그 선수의 커버 안에 있는지.
 * side A는 네트가 +x, B는 네트가 -x. 오른손잡이 포핸드는 네트를 볼 때 오른쪽.
 */
export function pointInCoverage(playerX, playerY, side, hand, radii, px, py) {
  const towardNet = side === 'A' ? 1 : -1;
  const rightDir = side === 'A' ? 1 : -1;
  const handDir = hand === 'L' ? -rightDir : rightDir;
  const forward = ((px - playerX) * COURT_L) * towardNet;
  const towardFh = ((py - playerY) * COURT_W) * handDir;
  const rx = forward >= 0 ? radii.front : radii.back;
  const ry = towardFh >= 0 ? radii.fh : radii.bh;
  if (rx <= 0 || ry <= 0) return false;
  const n = COVER_EXPONENT;
  return Math.pow(Math.abs(forward / rx), n) + Math.pow(Math.abs(towardFh / ry), n) <= 1;
}

/** 단식 한쪽 코트(자기 편 반쪽, 단식 옆줄 안)를 얼마나 덮는지 0~1 */
export function singlesHalfCoverageRatio(radii, side = 'A', hand = 'R', samples = 120) {
  const y0 = SINGLES_IN;
  const y1 = 1 - SINGLES_IN;
  const x0 = side === 'A' ? 0 : 0.5;
  const x1 = side === 'A' ? 0.5 : 1;
  const px = depthX(side, COVER_HOME_DEPTH);
  const py = 0.5;
  let hit = 0;
  let tot = 0;
  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < samples; j++) {
      const x = x0 + ((i + 0.5) / samples) * (x1 - x0);
      const y = y0 + ((j + 0.5) / samples) * (y1 - y0);
      tot += 1;
      if (pointInCoverage(px, py, side, hand, radii, x, y)) hit += 1;
    }
  }
  return hit / tot;
}

/**
 * 타원 둘레 점(코트 좌표). 전술판에 그릴 때 써요.
 * t=0 은 네트 쪽, 시계 방향으로 포핸드 쪽.
 */
export function coveragePathPoints(playerX, playerY, side, hand, radii, steps = 72) {
  const towardNet = side === 'A' ? 1 : -1;
  const rightDir = side === 'A' ? 1 : -1;
  const handDir = hand === 'L' ? -rightDir : rightDir;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const rx = c >= 0 ? radii.front : radii.back;
    const ry = s >= 0 ? radii.fh : radii.bh;
    const e = 2 / COVER_EXPONENT;
    const dxM = rx * Math.sign(c) * Math.pow(Math.abs(c), e) * towardNet;
    const dyM = ry * Math.sign(s) * Math.pow(Math.abs(s), e) * handDir;
    pts.push({
      x: playerX + dxM / COURT_L,
      y: playerY + dyM / COURT_W,
    });
  }
  return pts;
}

/** 한 선수(전술판 말)의 색. 같은 팀 두 명은 서로 다른 색. */
export function coverageColorFor(side, indexInSide) {
  const pair = COVER_COLORS[side] || COVER_COLORS.A;
  return pair[(indexInSide || 0) % pair.length];
}

/** #RRGGBB + 투명도 → rgba() 문자열. 겹침이 쌓이도록 반투명으로 칠해요. */
export function colorWithAlpha(hex, alpha) {
  const h = String(hex || '#888888').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
