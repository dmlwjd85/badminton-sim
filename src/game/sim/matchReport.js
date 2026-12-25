/** 경기 후 분석 화면: 결과·MVP·기록·떨어진 곳·흐름·결정적 순간·평점·배운 전술·다음 연습 */
import { NOTES, HIGHLIGHTS } from './rally.js';
import { escapeHtml } from '../utils.js';
import { statBars, momentumSvg, stepSvg, rateBadge } from './charts.js';
import { landingMap, shotMix } from './bdCharts.js';

const e = escapeHtml;
export const isBot = (id) => String(id).startsWith('__sim_bot');
export const playerRows = (S) => Object.values(S.players).filter((p) => p.n > 0).sort((a, b) => b.rate - a.rate || b.win - a.win);
export const mvpOf = (S) => { const r = playerRows(S); return r.find((x) => !x.bot) || r[0]; };

export function practiceTips(S, side) {
  const me = S[side]; const he = S[side === 'A' ? 'B' : 'A']; const out = []; const n = me.shots; const total = Object.values(n).reduce((a, b) => a + b, 0) || 1;
  if (me.err > me.win * 0.55) out.push({ s: me.err / (me.win + 1), t: `실수로 준 점수 ${me.err}점`, d: '둘이 클리어로 20번 이어 치기. 세기보다 네트를 넘기는 것부터!' });
  if (me.bh > 5 && me.bhErr / me.bh > 0.1) out.push({ s: 0.7, t: `백핸드 ${me.bh}번 가운데 실수 ${me.bhErr}번`, d: '벽에서 2m 떨어져 백핸드로 가볍게 30번. 엄지로 라켓을 받치고 손목으로 톡!' });
  if (he.smashW >= 4) out.push({ s: 0.8, t: `스매시로 ${he.smashW}점을 내줬어요`, d: '친구가 위에서 던져 주는 셔틀을 네트 앞에 살짝 떨어뜨리는 블록 연습 20번.' });
  if (me.smash >= 5 && me.smashW / me.smash < 0.2) out.push({ s: 0.5, t: `스매시 ${me.smash}번 가운데 득점 ${me.smashW}번`, d: '세게보다 정확하게: 옆줄 근처에 놓은 수건을 노려 스매시 15번.' });
  if ((n.serveShort || 0) + (n.serveLong || 0) + (n.flick || 0) > 3 && S.hl.filter((h) => h.key === 'serveFault' && h.side === side).length >= 2) out.push({ s: 0.65, t: '서브 실수가 나왔어요', d: '짧은 서브: 네트 위 20cm 사이로 30번. 셔틀을 허리보다 낮게 들고 밀어요.' });
  if ((n.lift || 0) / total > 0.24) out.push({ s: 0.35, t: '셔틀을 높이 올려 주는 일이 많았어요', d: '네트 앞에서 낮게 넘기는 헤어핀·푸시 연습으로 스매시를 덜 맞게 해요.' });
  if (!out.length) out.push({ s: 0, t: '고르게 잘했어요', d: '오늘 가장 많이 득점한 샷을 한 번 더 연습해서 우리 팀 필살기로 만들어요.' });
  return out.sort((a, b) => b.s - a.s).slice(0, 3);
}

export function reportHtml({ M, kits, league, canLeague }) {
  const S = M.stats; const { A, B } = S; const K = kits; const w = M.winner; const mvp = mvpOf(S); const multi = M.results.length > 1 || M.rubbers.length > 1;
  const one = M.results[0]; const single = !multi && M.fmt.games === 1; const big = multi ? M.wins : single ? one.score : one.games;
  const rows = playerRows(S);
  const res = M.results.map((r) => `<div class="md-pr"><span>${e(r.label)}</span><span class="${r.winner === 'A' ? 'is-w' : ''}">${r.a.map(e).join('·')}</span><span class="${r.winner === 'B' ? 'is-w' : ''}">${r.b.map(e).join('·')}</span><b>${M.fmt.games > 1 ? `${r.games.A}:${r.games.B}` : `${r.score.A}:${r.score.B}`}</b></div>`).join('');
  const flow = S.flow.slice(0, 5).map((f) => { const n = f.pts.length || 1; const s = { A: [], B: [] }; const c = { A: 0, B: 0 }; f.pts.forEach((p, i) => { c[p]++; s[p].push({ x: (i + 1) / n, v: c[p] }); }); return `<p class="md-sub">${e(f.label)}</p>${stepSvg(s, { kits, h: 112, xl: ['시작', '', '끝'] })}`; }).join('');
  const grp = (blunder) => { const g = {}; S.hl.filter((h) => h.blunder === blunder).forEach((h) => { const x = g[h.key] || (g[h.key] = { A: 0, B: 0, n: new Set() }); x[h.side]++; if (h.name) x.n.add(h.name); });
    return Object.entries(g).sort((a, b) => b[1].A + b[1].B - a[1].A - a[1].B).slice(0, 7).map(([k, x]) => `<div class="md-hl"><span>${HIGHLIGHTS[k].icon}</span><div><b>${HIGHLIGHTS[k].name}</b><small>${e([...x.n].slice(0, 3).join(', '))}</small></div><em>${x.A ? `<i style="background:${K.A.hex}"></i>${x.A}` : ''} ${x.B ? `<i style="background:${K.B.hex}"></i>${x.B}` : ''}</em></div>`).join('') || '<p class="md-hint">이번에는 없었어요.</p>'; };
  const table = (s) => `<div class="md-card"><h5><i style="background:${K[s].hex}"></i>${e(K[s].name)}</h5><div class="md-table md-table-bd"><div class="md-tr md-th"><span>선수</span><span>득점</span><span>실수</span><span>스매시</span><span>수비</span><span>평점</span></div>${rows.filter((r) => r.side === s).map((r) => `<div class="md-tr"${r.bot ? ' style="opacity:.6"' : ''}><span class="nm">${e(r.name)}${r.id === mvp?.id ? ' <em>MVP</em>' : ''}</span><span>${r.win || '·'}</span><span>${r.err || '·'}</span><span>${r.smash || '·'}</span><span>${r.def || '·'}</span><span>${rateBadge(r.rate)}</span></div>`).join('')}</div></div>`;
  const tip = (s) => `<div class="md-card"><h5><i style="background:${K[s].hex}"></i>${e(K[s].name)}의 다음 연습</h5>${practiceTips(S, s).map((t) => `<div class="md-tip"><b>${e(t.t)}</b><p>${e(t.d)}</p></div>`).join('')}</div>`;
  const learned = Object.entries(S.notes).filter(([k]) => NOTES[k]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `<div class="md-tip"><b>📘 ${v}번</b><p>${e(NOTES[k])}</p></div>`).join('');
  const srv = (x) => (x.srvN ? Math.round((x.srv / x.srvN) * 100) : 0); const land = S.land.map((q) => ({ ...q, name: S.players[q.id]?.name }));
  return `<div class="md-rep"><div class="md-rep-hero"><p class="md-rep-res">경기 끝 · ${e(K[w].name)} 승리</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${e(K.A.name)}</span><b>${big.A}<s>:</s>${big.B}</b><span><i style="background:${K.B.hex}"></i>${e(K.B.name)}</span></div>
${multi || !single ? `<div class="md-plays md-res4">${res}</div>` : `<p class="md-hint">${one.a.map(e).join('·')} 대 ${one.b.map(e).join('·')}</p>`}
${mvp ? `<div class="md-motm"><span>🏅 오늘의 선수</span><b>${e(mvp.name)}</b><small>${[mvp.win && `득점 ${mvp.win}`, mvp.smash && `스매시 ${mvp.smash}`, mvp.def && `수비 ${mvp.def}`].filter(Boolean).join(' · ')}</small>${rateBadge(mvp.rate)}</div>` : ''}${league ? `<p class="md-hint">${e(league)}</p>` : ''}
<div class="md-rep-btns"><button type="button" class="md-btn md-btn-main" data-act="close">${canLeague ? '리그로 돌아가기' : '끝내기'}</button><button type="button" class="md-btn" data-act="again">${canLeague ? '중계 보기' : '한 번 더'}</button></div></div>
<div class="md-rep-grid"><div class="md-card"><h5>경기 기록</h5>${statBars([{ label: '공격으로 딴 점수', a: A.win, b: B.win }, { label: '실수로 준 점수', a: A.err, b: B.err }, { label: '스매시 득점', a: A.smashW, b: B.smashW }, { label: '네트 앞 득점', a: A.net, b: B.net }, { label: '스매시 받아 낸 수', a: A.def, b: B.def }, { label: '내 서브 때 딴 비율', a: srv(A), b: srv(B), fmt: (v) => `${v}%` }, { label: '가장 긴 연속 득점', a: A.best, b: B.best }], K)}<p class="md-hint">가장 긴 랠리는 ${S.longest}번 주고받았어요.</p></div>
<div class="md-card"><h5>점수 흐름</h5>${momentumSvg(S.mom, { kits, total: S.mom.length, big: true, split: null, h: 84 })}<p class="md-hint">위로 솟으면 ${e(K.A.short)}, 아래로 내려가면 ${e(K.B.short)}이 몰아붙인 때예요.</p>${flow}</div>
<div class="md-card"><h5>셔틀이 떨어진 곳</h5>${landingMap(land, K)}<p class="md-hint">몰려 있는 곳이 잘 통한 자리예요. ×가 많은 곳은 조심!</p></div>
<div class="md-card"><h5>많이 친 샷</h5><p class="md-sub"><i style="background:${K.A.hex}"></i>${e(K.A.name)}</p>${shotMix(A.shots, K.A.hex)}<p class="md-sub"><i style="background:${K.B.hex}"></i>${e(K.B.name)}</p>${shotMix(B.shots, K.B.hex)}</div>
<div class="md-card"><h5>🏅 결정적 순간</h5>${grp(false)}</div><div class="md-card"><h5>😅 실수 모음</h5>${grp(true)}</div>
${table('A')}${table('B')}${tip('A')}${tip('B')}<div class="md-card md-card-wide"><h5>오늘 경기에서 나온 전술</h5>${learned}</div></div><p class="md-hint md-rep-foot">모의경기 결과는 선수 능력치와 진짜 경기 기록에 들어가지 않아요.</p></div>`;
}
