/** 모의 리그에 넣는 배드민턴 쪽 연결: 단체전(복식·단식·복식, 2승 먼저) 결과 요약·소식 문장 */
import { quickMatch } from './sim/match.js';
import { mvpOf } from './sim/matchReport.js';
import { josa } from './sim/josa.js';
import { simTeamInfo } from './constants.js';

export const SPORT = {
  pts: { w: 1, d: 0 }, draw: false, keys: ['g', 'k', 'd'], gfLabel: '득실',
  cats: [{ k: 'g', label: '득점', unit: '점', icon: '🏸' }, { k: 'k', label: '스매시', unit: '개', icon: '🔥' }, { k: 'd', label: '수비', unit: '개', icon: '🛡️' }, { k: 'r', label: '평균 평점', unit: '', icon: '⭐' }],
  rule: '한 경기는 단체전(복식·단식·복식, 2승 먼저)이에요. 이긴 수가 같으면 이긴 경기 수 차이로 순위를 정해요.',
};
export function summarize(M, home, away) {
  const S = M.stats; const key = { A: home, B: away }; const players = {};
  Object.values(S.players).forEach((p) => { if (!p.bot && p.n > 0) players[p.id] = { n: p.name, t: key[p.side], g: p.win, k: p.smash, d: p.def, r: p.rate }; });
  const m = mvpOf(S); const last = M.results[M.results.length - 1];
  return { h: M.wins.A, a: M.wins.B, players, motm: m && !m.bot ? { id: m.id, n: m.name, r: m.rate } : null, longest: S.longest, close: M.results.some((r) => Math.abs(r.score.A - r.score.B) === 2 && Math.max(r.score.A, r.score.B) >= 15), last: last && last.score };
}
export const quickResult = (home, away) => summarize(quickMatch(home, away), home, away);

export function story(sum, m) {
  const H = simTeamInfo(m.h).short; const A = simTeamInfo(m.a).short; const d = sum.h - sum.a; const w = d > 0 ? H : A; const l = d > 0 ? A : H; const out = [];
  out.push({ i: '📰', t: josa(`${w}이(가) ${l}을(를) ${Math.max(sum.h, sum.a)}:${Math.min(sum.h, sum.a)}로 ${Math.abs(d) === 1 ? '힘겹게 이겼어요' : '이겼어요'}.`) + (sum.motm ? ` 오늘의 선수는 ${sum.motm.n}(${sum.motm.r.toFixed(1)}).` : '') });
  const top = Object.values(sum.players).sort((x, y) => y.g - x.g)[0]; if (top && top.g >= 12) out.push({ i: '🔥', t: `${top.n}, 혼자 ${top.g}점을 따냈어요!` });
  if (sum.longest >= 24) out.push({ i: '🔁', t: `${sum.longest}번이나 주고받은 마라톤 랠리가 나왔어요.` });
  return out;
}
