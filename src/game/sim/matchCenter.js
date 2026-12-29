/** 매치 센터(모의경기 첫 화면): 대진·이길 확률·감독할 팀·보기 방식·시작, 상대 살펴보기, 출전 명단 */
import { SIM_TEAM_KEYS, simTeamInfo } from '../constants.js';
import { getOVR } from '../stats.js';
import { escapeHtml } from '../utils.js';
import { countSimTeam, getSimLineup, simSlotTeam } from './roster.js';
import { teamAreas, scoutPlan, winChance, TAC_SHORT } from './assistant.js';
import { getTactic, setTactic, TACTIC_OPTIONS } from './tactics.js';
import { FORMATS } from './engine/bdMatch.js';
import { simStat, getCoachSide, setCoachSide, getViewMode, setViewMode, getEvent, setEvent, getFormat, setFormat, EVENTS, VIEW_MODES } from './match.js';

import { playSet, playNow, playPeople, playWho, PLAY_LEN, PLAY_LEVEL, PLAY_EVENT } from './playMatch.js';

const ROLE_KR = { Front: '전위', Rear: '후위', All: '올라운더', Single: '단식', 미정: '미정' };
const avg = (l) => (l.length ? Math.round(l.reduce((s, p) => s + getOVR(p), 0) / l.length) : 0);
const usedTeams = () => SIM_TEAM_KEYS.filter((k) => (window.allPlayersData || []).some((p) => p.simTeam === k));

window.goTeamBuilder = () => { window.switchAppTab('home', 'tabWorkspace'); setTimeout(() => document.getElementById('teamBuilderPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); };
/** 첫 칸: 'play' 직접 뛰기 / 'coach' 감독하기 */
const getMode = () => { try { return localStorage.getItem('sbd_mc_mode') === 'coach' ? 'coach' : 'play'; } catch (err) { return 'play'; } };
window.setMcMode = (v) => { try { localStorage.setItem('sbd_mc_mode', v); } catch (err) { /* 무시 */ } window.renderSimMatchTab(); };
window.setPlayOpt = (k, v) => { playSet.set({ [k]: v }); window.renderSimMatchTab(); };
window.setCoach = (v) => { setCoachSide(v); window.renderSimMatchTab(); };
window.setSimView = (v) => { setViewMode(v); window.renderSimMatchTab(); };
window.applyScout = () => { const s = getCoachSide() === 'B' ? 'B' : 'A'; const { plan } = scoutOf(s); const key = simSlotTeam(s); Object.entries(plan).forEach(([k, v]) => setTactic(key, k, v)); window.renderSimMatchTab(); };
window.setSimTactic = (slot, k, v) => { setTactic(simSlotTeam(slot), k, v); window.renderSimMatchTab(); };
window.setSimEvent = (v) => { setEvent(v); window.renderSimMatchTab(); };
window.setSimFormat = (v) => { setFormat(v); window.renderSimMatchTab(); };

let cur = { A: [], B: [] };
/** 고른 종목에 나가는 선수들 (겹치면 한 번만) */
function playersOf(slot) {
  const L = getSimLineup(slot); const ev = getEvent();
  const l = ev === 'doubles' ? L.doubles1 : ev === 'singles' ? [L.single] : ev === 'mixed' ? L.mixed || L.doubles1 : [...L.doubles1, L.single, ...L.doubles2];
  return [...new Map(l.filter(Boolean).map((p) => [p.id, p])).values()];
}
const bhAvg = (l) => l.reduce((t, p) => t + simStat(p, 'dis'), 0) / Math.max(1, l.length);
function scoutOf(s) { const o = s === 'A' ? 'B' : 'A'; return scoutPlan(teamAreas(cur[s], simStat), teamAreas(cur[o], simStat), { event: getEvent(), dis: bhAvg(cur[o]) }); }

function teamCard(slot, used) {
  const key = simSlotTeam(slot); const t = simTeamInfo(key); const n = countSimTeam(slot); const real = n ? playersOf(slot) : [];
  const pick = used.length > 2 ? `<select onchange="window.setSimMatchup('${slot === 'A' ? 'home' : 'away'}', this.value)" aria-label="${slot === 'A' ? '홈' : '원정'} 팀 고르기">${used.map((k) => `<option value="${k}" ${k === key ? 'selected' : ''}>${simTeamInfo(k).name}</option>`).join('')}</select>` : `<b class="mc-name">${t.name}</b>`;
  return `<div class="mc-team" style="--c:${t.hex}"><span class="mc-ovr">${avg(real) || '–'}</span>${pick}<small>${n ? `${n}명${n < 2 ? ' · 보조 선수 포함' : ''}` : '선수 없음'}</small></div>`;
}

function lineup(slot) {
  const t = simTeamInfo(simSlotTeam(slot)); const ev = getEvent();
  if (!countSimTeam(slot)) return `<div class="fm-panel p-3 min-w-0"><h3 class="fm-section-title">${t.name} 출전</h3><p class="text-xs text-slate-400">분류표에서 이 팀에 선수를 넣어 주세요.</p></div>`;
  const L = getSimLineup(slot); const row = (p) => (p ? `<div class="mc-pl mc-pl-bd"><small>${ROLE_KR[p.pos] || ''}</small><b>${escapeHtml(p.name)}${p.hand === 'L' ? ' <em>왼손</em>' : ''}</b><span>${getOVR(p)}</span></div>` : '');
  const g = (label, l) => `<p class="md-sub">${label}</p>${l.map(row).join('')}`;
  const body = ev === 'doubles' ? g('복식', L.doubles1) : ev === 'singles' ? g('단식', [L.single]) : ev === 'mixed' ? g(L.mixed ? '혼합복식' : '복식 (혼복 인원 부족)', L.mixed || L.doubles1) : g('1경기 복식', L.doubles1) + g('2경기 단식', [L.single]) + g('3경기 복식', L.doubles2);
  return `<div class="fm-panel p-3 min-w-0" style="border-top:3px solid ${t.hex}!important"><h3 class="fm-section-title">${t.name} 출전</h3>${body}${ev === 'team' && L.bench.length ? `<p class="md-hint">응원: ${L.bench.map((p) => escapeHtml(p.name)).join(', ')}</p>` : ''}</div>`;
}

window.renderSimMatchTab = () => {
  const box = document.getElementById('mcBody'); if (!box) return;
  const used = usedTeams(); const m = window.simMatchup;
  if (!used.includes(m.home)) m.home = used.find((k) => k !== m.away) || 'A';
  if (!used.includes(m.away) || m.away === m.home) m.away = used.find((k) => k !== m.home) || (m.home === 'B' ? 'A' : 'B');
  cur = { A: playersOf('A'), B: playersOf('B') }; const event = getEvent(); const format = getFormat();
  const ready = countSimTeam('A') > 0 && countSimTeam('B') > 0;
  const kA = simTeamInfo(simSlotTeam('A')); const kB = simTeamInfo(simSlotTeam('B'));
  const w = winChance(avg(cur.A), avg(cur.B), event); const coach = getCoachSide(); const view = getViewMode();
  const cs = coach === 'B' ? 'B' : 'A'; const ck = simTeamInfo(simSlotTeam(cs)); const tac = getTactic(simSlotTeam(cs));
  const aA = teamAreas(cur.A, simStat); const aB = teamAreas(cur.B, simStat);
  const { plan, why } = scoutOf(cs); const same = Object.keys(plan).every((k) => tac[k] === plan[k]);
  const seg = (fn, opts, on) => `<div class="md-seg">${opts.map(([k, l]) => `<button type="button" onclick="${fn}('${k}')" class="${k === on ? 'is-on' : ''}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
  const mode = getMode(); const ps = playNow(); const pseg = (k, opts, on) => `<div class="md-seg">${opts.map(([v, l]) => `<button type="button" onclick="window.setPlayOpt('${k}','${v}')" class="${v === on ? 'is-on' : ''}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`; const ppl = playPeople(ps.side); const who = playWho(ps.side);
  const playOpts = `<div class="mc-opt"><span>내 팀</span>${pseg('side', [['A', kA.name], ['B', kB.name]], ps.side)}</div><div class="mc-opt"><span>종목</span>${pseg('event', Object.entries(PLAY_EVENT), ps.event)}</div>
${ppl.length ? `<div class="mc-opt"><span>내 선수</span><select class="mc-who" onchange="window.setPlayOpt('who', this.value)" aria-label="조작할 선수">${ppl.map((p) => `<option value="${escapeHtml(p.id)}" ${who && who.id === p.id ? 'selected' : ''}>${escapeHtml(p.name)} · ${ROLE_KR[p.pos] || '미정'}${p.hand === 'L' ? ' · 왼손' : ''} · ${getOVR(p)}</option>`).join('')}</select></div>` : ''}
<div class="mc-opt"><span>난이도</span>${pseg('level', PLAY_LEVEL, ps.level)}</div><div class="mc-opt"><span>점수</span>${pseg('len', Object.entries(PLAY_LEN).map(([k, v]) => [k, v[0]]), ps.len)}</div>`;
  const hero = `<section class="mc-hero"><div class="mc-vs">${teamCard('A', used)}<div class="mc-mid"><b>VS</b></div>${teamCard('B', used)}</div>
${ready ? `<div class="mc-win" aria-label="이길 확률"><i style="width:${w.a}%;background:${kA.hex}"></i><i style="width:${w.b}%;background:${kB.hex}"></i></div><div class="mc-winl"><span>${kA.short} 승 <b>${w.a}%</b></span><span>${kB.short} 승 <b>${w.b}%</b></span></div>` : `<p class="text-xs text-amber-300 text-center">두 팀에 선수가 있어야 시작할 수 있어요.</p>${window.playerState?.isGM ? '<button type="button" class="md-btn md-btn-mint" onclick="window.goTeamBuilder()"><i class="fa-solid fa-scale-balanced mr-1"></i>팀 짜러 가기</button>' : ''}`}
<div class="mc-mode" role="radiogroup" aria-label="어떻게 할까요">${[['play', '직접 뛰기', '조이스틱으로 조작'], ['coach', '감독하기', '작전 짜고 중계 보기']].map(([k, l, d]) => `<button type="button" role="radio" aria-checked="${mode === k}" class="${mode === k ? 'is-on' : ''}" onclick="window.setMcMode('${k}')">${l}<small>${d}</small></button>`).join('')}</div>
${mode === 'play' ? `<div class="mc-play">${playOpts}</div>` : `<div class="mc-opt"><span>종목</span>${seg('window.setSimEvent', Object.entries(EVENTS), event)}</div>
<div class="mc-opt"><span>내가 감독할 팀</span>${seg('window.setCoach', [['A', kA.short], ['B', kB.short], ['both', '둘 다'], ['none', '구경만']], coach)}</div>
<div class="mc-opt"><span>보는 방식</span>${seg('window.setSimView', VIEW_MODES.filter((x) => x.k !== 'skip').map((x) => [x.k, x.label]), view)}</div>
`}
<button type="button" id="btnSimStart" class="mc-start ${mode === 'play' ? 'is-play' : ''}" onclick="${mode === 'play' ? 'window.startPlay()' : 'window.runSimMatch()'}" ${ready ? '' : 'disabled'}><i class="fa-solid ${mode === 'play' ? 'fa-gamepad' : 'fa-play'}"></i> ${mode === 'play' ? '직접 뛰기 시작' : '경기 시작'}</button></section>`;
  const areas = ready ? `<div class="mc-areas"><div class="mc-ah"><b>${kA.short}</b><b>${kB.short}</b></div>${aA.map((a, i) => { const b = aB[i]; return `<div class="mc-ar"><b class="${a.v >= b.v ? 'up' : ''}">${a.v}</b><i class="l"><em style="width:${Math.max(4, (a.v - 30) * 1.45)}%;background:${kA.hex}"></em></i><span>${a.label}</span><i><em style="width:${Math.max(4, (b.v - 30) * 1.45)}%;background:${kB.hex}"></em></i><b class="${b.v >= a.v ? 'up' : ''}">${b.v}</b></div>`; }).join('')}</div>` : '';
  const scout = ready ? `<section class="fm-panel p-3"><h3 class="fm-section-title">상대 살펴보기</h3>${areas}
<div class="mc-plan"><p class="mc-plan-h">🧑‍🏫 ${ck.name} 추천 작전 <span>${Object.entries(plan).map(([k, v]) => `${TACTIC_OPTIONS[k].label} ${TAC_SHORT[k][v]}`).join(' · ')}</span></p><ul>${why.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul><button type="button" class="md-btn ${same ? '' : 'md-btn-mint'}" onclick="window.applyScout()" ${same ? 'disabled' : ''}>${same ? '<i class="fa-solid fa-check mr-1"></i>이 작전으로 정했어요' : '이 작전으로 하기'}</button></div>
<div class="mc-tac">${Object.keys(TAC_SHORT).map((k) => `<div class="mc-opt"><span>${TACTIC_OPTIONS[k].label}</span><div class="md-seg">${Object.entries(TAC_SHORT[k]).map(([v, l]) => `<button type="button" class="${tac[k] === v ? 'is-on' : ''}" onclick="window.setSimTactic('${cs}','${k}','${v}')">${l}</button>`).join('')}</div></div>`).join('')}</div></section>` : '';
  box.innerHTML = `${hero}<div class="mc-grid"><div class="min-w-0 space-y-3">${scout}</div><div class="min-w-0 space-y-3"><div class="grid grid-cols-2 gap-2">${lineup('A')}${lineup('B')}</div>
<div class="fm-panel p-3"><div class="mc-opt"><span>점수 규칙</span>${seg('window.setSimFormat', Object.entries(FORMATS).map(([k, f]) => [k, f.label]), format)}</div><p class="md-hint">2027년부터 한 게임은 15점이에요. 14-14면 2점을 앞서야 이기고, 21점이 되면 끝나요.</p></div>
<button type="button" class="md-btn w-full" onclick="window.switchAppTab('match','tabTactics')"><i class="fa-solid fa-chalkboard mr-1"></i>전술판 열기</button></div></div>`;
  window.renderSimTeamBoards?.();
};
