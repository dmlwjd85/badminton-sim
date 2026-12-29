/**
 * 배드민턴 모의경기 진행: 매치 엔진(engine/bdMatch.js)이 계산한 랠리를 코트(court.js)에 샷마다 보여 줘요.
 *
 * - 보기 방식: 전체 / 주요 장면(중요한 랠리만 제 속도) / 빠르게 / 결과만
 * - 감독: 작전·외치기는 다음 랠리부터, 인터벌(8점·11점)에는 선수들과 이야기할 수 있어요
 */
import confetti from 'canvas-confetti';
import { depthX, getSimOrientation, setSimOrientation } from './court.js';
import { PixelCourt } from './pixelCourt.js';
import { SHOTS, NOTES, HIGHLIGHTS } from './rally.js';
import { BadmintonMatch, buildRubbers, FORMATS } from './engine/bdMatch.js';
import { getTactic, setTactic, TACTIC_OPTIONS } from './tactics.js';
import { simSlotTeam, countSimTeam, getSimLineup, genderOf } from './roster.js';
import { openMatchday, isWide } from './matchdayShell.js';
import { assistantAdvice, SHOUTS, TAC_SHORT, TAC_WHY } from './assistant.js';
import { reportHtml } from './matchReport.js';
import { statBars, momentumSvg, rateBadge, stamBar } from './charts.js';
import { landingMap, shotMix } from './bdCharts.js';
import { simTeamInfo } from '../constants.js';
import { getStat, getBonusStats } from '../stats.js';
import { escapeHtml, sleep } from '../utils.js';
import { josa } from './josa.js';
import { BONUS_SMASH_P, MANGA_PER_MATCH_CAP, pickBdMangaScene, preloadMangaCutIns, shouldBonusSmashCutIn, showMangaCutIn } from './mangaCutIn.js';

export const VIEW_MODES = [{ k: 'full', label: '전체' }, { k: 'key', label: '주요 장면' }, { k: 'fast', label: '빠르게' }, { k: 'skip', label: '결과' }];
export const EVENTS = { team: '단체전', doubles: '복식', mixed: '혼합복식', singles: '단식' };
const UP = new Set(['serveLong', 'flick', 'clear', 'lift']);
const BIG = new Set(['combo', 'barrage', 'ironWall', 'marathon', 'counter', 'lineSnipe']);
const e = escapeHtml;

export const simStat = (p, k) => Math.min(99, getStat(p, k) + (getBonusStats(p).flat[k] || 0));
const kitOf = (key) => { const t = simTeamInfo(key); return { key, name: t.name, short: t.short, hex: t.hex }; };
const load = (k, ok, d) => { try { const v = localStorage.getItem(k); return ok(v) ? v : d; } catch (err) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch (err) { /* 무시 */ } };
export const getViewMode = () => load('sbd_sim_view', (v) => ['full', 'key', 'fast'].includes(v), 'key');
export const setViewMode = (v) => save('sbd_sim_view', v);
export const getCoachSide = () => load('sbd_sim_coach', (v) => ['A', 'B', 'both', 'none'].includes(v), 'A');
export const setCoachSide = (v) => save('sbd_sim_coach', v);
export const getEvent = () => load('sbd_sim_event', (v) => !!EVENTS[v], 'team');
export const setEvent = (v) => save('sbd_sim_event', v);
export const getFormat = () => load('sbd_sim_format', (v) => !!FORMATS[v], '1x15');
export const setFormat = (v) => save('sbd_sim_format', v);

/** 매치 센터의 '결정적 순간 이름표' */
export function paintHighlightGuide() {
  const box = document.getElementById('simHlGuide'); if (!box || box.dataset.done) return; box.dataset.done = '1';
  const group = (kind, title) => `<h5 class="md-h">${title}</h5><div class="hl-guide">${Object.values(HIGHLIGHTS).filter((h) => h.kind === kind).map((h) => `<div><span>${h.icon}</span><p><b>${h.name}</b>${h.desc}</p></div>`).join('')}</div>`;
  box.innerHTML = group('attack', '공격') + group('defense', '수비') + group('rally', '랠리') + group('blunder', '실수 (능력치가 낮을수록 잘 나와요)');
}
window.paintHighlightGuide = paintHighlightGuide;

export function buildMatch({ human = {}, seed, event = getEvent(), format = getFormat() } = {}) {
  const side = (s) => ({ tactic: getTactic(simSlotTeam(s)), human: !!human[s] });
  return new BadmintonMatch({ rubbers: buildRubbers(event, getSimLineup('A'), getSimLineup('B')), fmt: FORMATS[format], A: side('A'), B: side('B'), stat: simStat, genderOf, seed: seed ?? Math.floor(Math.random() * 1e9) });
}
/** 화면 없이 결과만 (리그) */
export function quickMatch(homeKey, awayKey) {
  const keep = { ...window.simMatchup }; window.simMatchup = { home: homeKey, away: awayKey };
  try { return buildMatch({ event: 'team', format: '1x15' }).runToEnd(); } finally { window.simMatchup = keep; }
}

let running = null;
export const matchRunning = () => !!running;
/** opts.league: { label, onEnd(M), doneNote } */
window.runSimMatch = async (opts = {}) => {
  if (running || window.__play) return; // 직접 뛰는 중이면 겹쳐 열지 않아요
  if (window.playerState.isGuest) { window.customAlert('둘러보기는 경기를 돌릴 수 없어요. 내 이름으로 들어와 주세요.'); return; }
  if (countSimTeam('A') < 1 || countSimTeam('B') < 1) { window.customAlert(window.playerState.isGM ? '두 팀에 각각 한 명 이상 넣어 주세요. 분류표에서 옮기거나 팀 짜기를 쓰면 돼요.' : '아직 팀이 정해지지 않았어요. 감독님이 나눠 주면 경기를 볼 수 있어요.'); return; }
  running = new Director(opts); running.start();
};

class Stop extends Error {}

class Director {
  constructor(opts) {
    this.opts = opts; this.coach = getCoachSide(); this.mode = getViewMode(); this.order = this.coach === 'B' ? 'B' : 'A';
    this.human = { A: this.coach === 'A' || this.coach === 'both', B: this.coach === 'B' || this.coach === 'both' };
    this.kits = { A: kitOf(simSlotTeam('A')), B: kitOf(simSlotTeam('B')) }; this.boot();
  }

  boot() { this.M = buildMatch({ human: this.human, ...(this.opts.league ? { event: 'team', format: '1x15' } : {}) }); this.seen = new Set(); this.mangaLeft = MANGA_PER_MATCH_CAP; this.talk = null; this.label = ''; this.phase = 'play'; this.skip = false; this.saved = false; this.pending = null; }

  get canOrder() { return this.coach !== 'none'; }

  start() {
    preloadMangaCutIns();
    const tabs = [{ k: 'feed', label: '중계', icon: 'fa-comment-dots' }, { k: 'stats', label: '통계', icon: 'fa-chart-simple' }, { k: 'rate', label: '평점', icon: 'fa-star' }, ...(this.canOrder ? [{ k: 'orders', label: '작전', icon: 'fa-chess-board', pause: true }] : [])];
    this.md = openMatchday({
      kits: this.kits, canvasId: 'simPitchCanvas', speeds: VIEW_MODES, speed: this.mode, tabs, renderTab: (k) => this.renderTab(k),
      shouts: this.canOrder ? Object.entries(SHOUTS).map(([k, v]) => ({ k, ...v })) : null, onShout: (k) => this.shout(k), onSpeed: (k) => this.setMode(k),
      onAction: (a, d) => this.action(a, d), onExit: () => this.askExit(), onOrient: () => { setSimOrientation(getSimOrientation() === 'portrait' ? 'landscape' : 'portrait'); this.court.resize(); },
      onResize: () => this.court.resize(), onPanel: () => { if (isWide() && this.court) this.court.resize(); },
    });
    const c = new PixelCourt({ canvasId: 'simPitchCanvas', panelId: null }); this.court = c; c.host = this.md.pitch; c.setKits(this.kits.A.key, this.kits.B.key);
    c.onSay = (t, b, tone) => this.md.caption(t, { hot: 'big', good: 'def', bad: 'warn' }[tone] || ''); c.onNote = () => {};
    c.resize(); if (isWide() && this.canOrder) this.md.openTab('orders');
    this.md.feed({ icon: '🏟', cls: 'info', text: `${this.kits.A.name} 대 ${this.kits.B.name}${this.opts.league?.label ? ` · ${this.opts.league.label}` : ''} · ${this.M.rubbers.length > 1 ? '단체전 (2승 먼저)' : this.M.rubbers[0].label} · ${this.M.fmt.label}` });
    ['A', 'B'].forEach((s) => { const t = this.M.teams[s].tac; this.md.feed({ icon: '🧠', side: s, cls: 'order', text: `${this.kits[s].short} 작전 — ${TACTIC_OPTIONS.style.opts[t.style]} · ${TACTIC_OPTIONS.target.opts[t.target]} · 서브 ${TACTIC_OPTIONS.serve.opts[t.serve]}` }); });
    this.wake(); window.__simMatch = this; this.play();
  }

  async wake() { try { this.lock = await navigator.wakeLock?.request('screen'); } catch (err) { /* 지원 안 함 */ } }

  setMode(k) { if (k === 'skip') { this.finishNow(); return; } this.mode = k; setViewMode(k); if (this.md.paused) this.md.pause(false); }

  /** 멈춤·그만두기·결과만 확인하는 문 */
  async gate() { while (!this.dead && !this.skip && (this.md.paused || this.phase === 'interval')) await sleep(60); if (this.dead || this.skip) throw new Stop(); }

  async wait(ms) { await this.court.wait(ms); await this.gate(); }

  /** 랠리 무게: 2 꼭 보여 줄 장면, 1 보통, 0 빨리 */
  speedOf(rec) {
    if (this.mode === 'full') return 1; if (this.mode === 'fast') return 0.2;
    const hl = rec.hls.some((h) => h.final && !h.blunder) || rec.hls.some((h) => !h.final); const late = Math.max(rec.score.A, rec.score.B) >= this.M.fmt.target - 1; const first = rec.before.A + rec.before.B === 0;
    return hl || late || first || rec.r.shots.length >= 11 ? 0.95 : 0.3;
  }

  async play() {
    const M = this.M;
    try {
      while (!M.over) {
        await this.gate(); const rec = M.next(); this.pending = rec;
        if (rec.type === 'game') { M.commit(rec); this.pending = null; await this.showGame(rec); } else { await this.showRally(rec); const ev = M.commit(rec); this.pending = null; await this.afterRally(rec, ev); }
      }
      this.finish();
    } catch (err) {
      if (!(err instanceof Stop)) { console.error('모의경기 화면 오류', err); this.skip = true; }
      if (this.skip && !this.dead) { if (this.pending) M.commit(this.pending); this.pending = null; M.runToEnd(); this.finish(); }
    }
  }

  board() { const M = this.M; const sc = M.st ? M.st.score : this.lastScore || { A: 0, B: 0 }; this.md.setScore(sc.A, sc.B); this.md.setClock(`${this.label}${M.fmt.games > 1 ? ` · 게임 ${M.games.A}-${M.games.B}` : ''}${M.rubbers.length > 1 ? ` · 단체 ${M.wins.A}-${M.wins.B}` : ''}`); }

  live() {
    const M = this.M; const S = M.stats; this.md.setMomentum(momentumSvg(S.mom.slice(-60), { kits: this.kits, total: Math.max(30, Math.min(60, S.mom.length)), split: null, h: 30 }));
    this.court.players.forEach((pl, id) => { pl.st = M.stam[id]; });
    const tab = this.md.tab; if (tab === 'stats' || tab === 'rate') this.md.refresh(); if (tab === 'orders' && isWide()) this.md.refresh();
    if (this.canOrder) this.md.badge('orders', assistantAdvice(M, this.order).some((x) => x.w >= 7) ? '!' : '');
  }

  async showGame(rec) {
    const c = this.court; const M = this.M; this.label = rec.label; c.timeScale = this.mode === 'fast' ? 0.25 : 1; c.setRosters(rec.pa, rec.pb); c.flip = rec.gi === 1; c.zones = null; c.start(); c.greet(); this.board(); this.live();
    this.md.feed({ icon: '▶', cls: 'info', text: `${rec.label} — ${rec.pa.map((p) => p.name).join('·')} 대 ${rec.pb.map((p) => p.name).join('·')}`, note: this.fresh(rec.rubber.mixed ? 'mixed' : rec.rubber.kind === 'D' ? 'serve_short_d' : 'serve_long_s') });
    c.showFx(rec.label, '#fde047', `${rec.pa.map((p) => p.name).join('·')} 대 ${rec.pb.map((p) => p.name).join('·')}`, true); this.md.caption(`${rec.label} 시작! ${this.kits[M.st.serving].short} 서브부터 해요.`, 'big');
    await this.wait(1700);
  }

  /** 처음 나온 전술 노트만 */
  fresh(k) { if (!NOTES[k] || this.seen.has(k)) return null; this.seen.add(k); return `📘 ${NOTES[k]}`; }

  async showRally(rec) {
    const c = this.court; const { r, hls } = rec; const st = this.M.st; const sp = this.speedOf(rec); const quick = sp < 0.5; c.timeScale = sp; this.quick = quick;
    const finals = hls.filter((h) => h.final); const first = r.shots[0];
    c.zones = { side: rec.S, right: rec.right, singles: !rec.doubles };
    Object.entries(first.pos).forEach(([id, v]) => { const pl = c.players.get(id); if (pl) c.place(id, pl.side, v.d, v.y); });
    c.ball = { x: depthX(rec.S, first.pos[rec.server.id].d), y: first.pos[rec.server.id].y, z: 1.0, holder: null }; c.serveReady(rec.server.id, first.type);
    if (!quick) this.md.caption(`${rec.server.name} 서브 · ${this.kits[rec.S].short} ${rec.before[rec.S]}점(${rec.right ? '짝수' : '홀수'}) → ${rec.right ? '오른쪽' : '왼쪽'} 코트`);
    await this.wait(560); c.zones = null; this.notes = [];
    for (let i = 0; i < r.shots.length; i++) {
      await this.gate(); if (this.mode === 'fast') c.timeScale = 0.2;
      const sh = r.shots[i]; const nx = r.shots[i + 1]; if (nx) { const o = nx.side === 'A' ? 'B' : 'A'; c.aim({ id: nx.hitter.id, type: nx.type, bh: nx.stroke === 'bh', x: depthX(o, nx.d), y: nx.y, gap: 80 * c.timeScale, ...this.flair(sh, nx, hls.filter((h) => h.at === i && !h.final).map((h) => h.key), rec.doubles) }); }
      await this.shot(sh, i === r.shots.length - 1, r.reason, finals.length > 0);
      for (const h of hls.filter((x) => !x.final && x.at === i)) await this.highlight(h, false);
    }
    { const w = r.shots[r.shots.length - 1]; c.react(r.winner, { star: r.reason === 'winner' ? w.hitter.id : null, big: finals.some((h) => !h.blunder) }); }
    for (const h of finals.slice(0, quick ? 1 : 2)) await this.highlight(h, true);
    // 가끔 스매시 득점에도 만화 한 컷
    const last = r.shots[r.shots.length - 1]; const had = hls.some((h) => !h.blunder && pickBdMangaScene(h.key, 'M'));
    if (this.mode !== 'fast' && !quick && shouldBonusSmashCutIn({ reason: r.reason, lastType: last.type, alreadyManga: had, remaining: this.mangaLeft }) && Math.random() < BONUS_SMASH_P) await this.manga('smashBomb', last.hitter);
    void st;
  }

  /** 받는 장면의 멋: 멀면 몸을 날리고, 놀라운 수비는 등 뒤·다리 사이로, 좋은 헤어핀은 돌려서 */
  flair(sh, nx, keys, doubles) {
    const low = /lift|block|net|drive/.test(nx.type); const far = sh.D >= (doubles ? 2.6 : 3.3); const front = nx.pos && Math.abs((nx.pos[nx.hitter.id]?.d ?? 3) - sh.d) > 1.6;
    return { dive: low && (keys.includes('diveSave') || (far && nx.q < 0.6)) ? (front && sh.d < 2.4 ? 'front' : 'side') : null, trick: low && keys.includes('superReceive') && nx.stroke !== 'bh' && Math.random() < 0.4 ? (Math.random() < 0.5 ? 'legs' : 'behind') : null, spin: nx.type === 'net' && nx.q > 0.55, round: nx.type === 'smash' && nx.stroke === 'fh' && Math.random() < 0.18 };
  }

  async manga(key, player) { const id = pickBdMangaScene(key, player ? genderOf(player) : 'M'); if (!id || this.mangaLeft <= 0) return false; this.mangaLeft -= 1; await showMangaCutIn(id, { timeScale: 1 }); await this.gate(); return true; }

  async shot(shot, isLast, reason, quietEnd) {
    const c = this.court; const S = SHOTS[shot.type]; const opp = shot.side === 'A' ? 'B' : 'A'; const lx = depthX(opp, shot.d); c.highlight = new Set([shot.hitter.id]);
    Object.entries(shot.pos).forEach(([id, v]) => { if (id === shot.hitter.id) return; const pl = c.players.get(id); if (pl) c.place(id, pl.side, v.d, v.y); });
    if (shot.receiver && !shot.err) { const R = c.players.get(shot.receiver.id); const k = shot.winner ? 0.6 : 1; if (R) c.moveTo(shot.receiver.id, R.x + (lx - R.x) * k, R.y + (shot.y - R.y) * k); }
    const serve = shot.type.startsWith('serve') || shot.type === 'flick';
    if (!this.quick) this.md.caption(`${shot.hitter.name} ${serve ? '' : shot.stroke === 'bh' ? '백핸드 ' : '포핸드 '}${S.name}${shot.winner ? '!' : ''}`, shot.type === 'smash' || shot.type === 'kill' ? 'shot' : '');
    shot.notes.forEach((k) => { const n = this.fresh(k); if (n) { this.notes.push(n); if (this.mode === 'full') this.md.toast(e(n), 'note'); } });
    const fz = S.fz ?? (shot.type === 'lift' ? 0.7 : shot.type === 'clear' ? 2.6 : serve ? 1.0 : 1.5); let tz = S.tz ?? (UP.has(shot.type) ? 2.5 : 0.9); if (shot.winner || shot.err === 'out') tz = 0;
    const bh = shot.stroke === 'bh'; const ox = opp === 'A' ? 0.5 - shot.d / 13.4 : 0.5 + shot.d / 13.4;
    if (shot.err === 'net') {
      await c.fly({ type: shot.type, backhand: bh, fromId: shot.hitter.id, x: 0.5 + (shot.side === 'A' ? -0.01 : 0.01), y: shot.y, z: 1.2, arc: 0.2, speed: S.speed * 0.8, fz });
      await c.fly({ x: depthX(shot.side, 0.3), y: shot.y, z: 0, arc: 0, speed: 3, fz: 1.2 }); c.mark(depthX(shot.side, 0.3), shot.y, 'out');
    } else { await c.fly({ type: shot.type, backhand: bh, fromId: shot.hitter.id, x: shot.err === 'out' ? ox : lx, y: shot.y, z: tz, arc: S.arc, speed: S.speed, decel: S.decel, fz }); if (shot.err === 'out') c.mark(ox, shot.y, 'out'); else if (shot.winner) c.mark(lx, shot.y, 'win'); }
    if (isLast && !quietEnd && !this.quick) { if (reason === 'error') c.showFx(shot.err === 'net' ? 'NET' : 'OUT', '#f87171', `${shot.hitter.name}`); else c.showFx(shot.type === 'smash' ? 'SMASH!' : shot.type === 'kill' ? 'KILL!' : 'POINT!', '#fde047', `${shot.hitter.name} ${S.name}`); }
    await this.wait(80);
  }

  async highlight(h, final) {
    const H = HIGHLIGHTS[h.key]; const big = final && !h.blunder && BIG.has(h.key);
    if (this.quick && !big && this.mode === 'fast') return;
    this.court.showFx(H.en, H.color, `${H.icon} ${H.name}${h.player ? ` · ${h.player.name}` : ''}`, true); this.md.caption(`${H.icon} ${H.name}${h.blunder ? '…' : '!'}${h.player ? ` ${h.player.name}` : ''}`, h.blunder ? 'warn' : 'big');
    if (big) { try { confetti({ particleCount: 60, spread: 70, origin: { y: 0.45 }, zIndex: 9999, disableForReducedMotion: true, colors: [H.color, '#ffffff', '#fde047'] }); } catch (err) { /* 무시 */ } }
    if (!h.blunder && this.mode !== 'fast' && !this.quick && pickBdMangaScene(h.key, 'M') && this.mangaLeft > 0) { await sleep(350); if (await this.manga(h.key, h.player)) return; }
    await this.wait(final ? 1100 : 0);
  }

  async afterRally(rec, ev) {
    const M = this.M; const { r, hls } = rec; const K = this.kits; const W = r.winner; this.lastScore = rec.score; this.md.setScore(rec.score.A, rec.score.B); this.board(); if (rec.gameOver) this.md.setScore(rec.score.A, rec.score.B); this.live();
    const last = r.shots[r.shots.length - 1]; const seq = r.shots.map((s) => `${s.hitter.name} ${SHOTS[s.type].name}`); const flow = seq.length > 3 ? `${seq.length}번 주고받다 ${seq[seq.length - 1]}` : seq.join(' → ');
    const how = r.reason === 'winner' ? '득점!' : last.err === 'net' ? '— 네트에 걸림' : '— 아웃'; const tag = hls.map((h) => `${HIGHLIGHTS[h.key].icon}${HIGHLIGHTS[h.key].name}`).join(' ');
    this.md.feed({ time: `${rec.score.A}-${rec.score.B}`, icon: r.reason === 'winner' ? '🏸' : '✖', side: W, cls: hls.some((h) => h.final && !h.blunder) ? 'goal' : '', text: `${flow} ${how}${tag ? ` ${tag}` : ''}`, note: (this.notes || [])[0] });
    (this.notes || []).slice(1).forEach((n) => this.md.feed({ note: n }));
    this.md.caption(josa(`${K[W].short} 득점! ${rec.score.A}-${rec.score.B}`), 'def');
    for (const x of ev) {
      if (x.type === 'coach') { this.md.feed({ icon: '🧠', side: x.side, cls: 'order', text: `${K[x.side].short} 벤치의 작전 변경 — ${TACTIC_OPTIONS.style.opts[x.tac.style]}, ${TACTIC_OPTIONS.target.opts[x.tac.target]}` }); } else if (x.type === 'interval') { this.md.feed({ icon: '⏸', cls: 'info', text: `인터벌 (${x.half}점) — ${rec.score.A} 대 ${rec.score.B}` }); await this.interval(x); if (rec.gi === 2) this.court.flip = !this.court.flip; } else if (x.type === 'gameEnd') { this.md.feed({ icon: '🏁', side: x.winner, cls: 'goal', text: `${x.label} 끝 — ${K[x.winner].name} 승리 ${x.score.A}-${x.score.B}` }); this.court.timeScale = 1; this.court.showFx('GAME', '#fde047', `${K[x.winner].name} ${x.score.A}-${x.score.B}`, true); this.md.caption(`${x.label} 끝! ${K[x.winner].name} 승리 ${x.score.A}-${x.score.B}`, 'goal'); await this.wait(1500); } else if (x.type === 'rubberEnd' && M.rubbers.length > 1) this.md.feed({ icon: '📋', cls: 'info', text: `단체전 ${x.wins.A} 대 ${x.wins.B}` });
    }
    await this.wait(r.shots.length > 8 ? 800 : 520);
  }

  /* ───── 인터벌 ───── */
  async interval() {
    if (this.mode === 'fast' || !this.canOrder) { this.court.timeScale = 1; this.court.showFx('INTERVAL', '#93c5fd', '잠깐 쉬며 작전 회의', true); await this.wait(this.mode === 'fast' ? 500 : 1500); return; }
    this.talk = null; this.phase = 'interval'; this.md.closePanel(); this.paintInterval(); await this.gate();
  }

  paintInterval() {
    const M = this.M; const K = this.kits; const s = this.order; const sc = M.st.score; const S = M.stats; const T = M.teams[s];
    const TALK = { praise: ['👏', '잘했어!', '좋은 점을 콕 집어 칭찬해요'], encourage: ['💪', '할 수 있어!', '지고 있거나 비슷할 때 힘을 줘요'], tactics: ['🧠', '작전 이야기', '차분하게 무엇을 바꿀지 말해요'], demand: ['⚡', '더 뛰자!', '불타오르는 친구도, 부담스러운 친구도 있어요'] };
    const MOOD = { great: ['🔥', '아주 의욕적'], good: ['🙂', '좋아졌어요'], same: ['😐', '그대로예요'], bad: ['😟', '부담스러워해요'] };
    const talk = this.talk ? `<h5 class="md-h">선수들의 반응</h5><div class="md-moods">${this.talk.map((x) => `<div class="is-${x.mood}"><span>${MOOD[x.mood][0]}</span><b>${e(x.name)}</b><small>${MOOD[x.mood][1]}</small></div>`).join('')}</div>` : `<h5 class="md-h">뭐라고 말해 줄까요? <small>한 번만 고를 수 있어요</small></h5><div class="md-shoutgrid">${Object.entries(TALK).map(([k, v]) => `<button type="button" data-act="talk" data-v="${k}"><span>${v[0]}</span><b>${v[1]}</b><small>${v[2]}</small></button>`).join('')}</div>`;
    const adv = assistantAdvice(M, s).filter((x) => x.act && x.act !== 'shout').slice(0, 2);
    this.md.overlay(`<div class="md-half"><p class="md-rep-res">인터벌 · ${e(this.label)}</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${K.A.name}</span><b>${sc.A}<s>:</s>${sc.B}</b><span><i style="background:${K.B.hex}"></i>${K.B.name}</span></div>
${statBars([{ label: '공격으로 딴 점수', a: S.A.win, b: S.B.win }, { label: '실수로 준 점수', a: S.A.err, b: S.B.err }], K)}${this.sideTabs()}${talk}
${adv.length ? `<h5 class="md-h">🧑‍🏫 조수 코치</h5>${adv.map((x, i) => this.advHtml(x, i)).join('')}` : ''}<h5 class="md-h">작전 바꾸기</h5>${this.tacSegs(T, false)}
<button type="button" class="md-btn md-btn-main md-btn-wide" data-act="resume">경기 계속</button></div>`, 'is-half');
  }

  /* ───── 감독 ───── */
  shout(k) {
    const r = this.M.shout(this.order, k);
    if (r.wait) this.md.toast(`조금 뒤에 다시 외칠 수 있어요 (${r.wait}랠리 뒤)`); else if (r.ok) { this.md.toast(`${SHOUTS[k].icon} <b>"${SHOUTS[k].label}"</b><br>${r.good ? '👍' : '🤔'} ${e(r.why)}`, r.good ? 'good' : 'warn'); this.md.feed({ icon: '📣', side: this.order, cls: 'order', text: `${this.kits[this.order].short} 감독: "${SHOUTS[k].label}" — ${r.why}.` }); }
    this.md.refresh('orders');
  }

  order1(act, v) { this.M.setTactic(this.order, act, v); setTactic(this.kits[this.order].key, act, v); this.md.feed({ icon: '🧠', side: this.order, cls: 'order', text: `${this.kits[this.order].short} 감독의 지시 — ${TACTIC_OPTIONS[act].label}: ${TACTIC_OPTIONS[act].opts[v]}` }); }

  action(act, d) {
    const re = () => { if (this.phase === 'interval') { const el = this.md.el.querySelector('#mdOverIn'); const y = el.scrollTop; this.paintInterval(); el.scrollTop = y; } this.md.refresh(); };
    if (act === 'side') { this.order = d.v; this.talk = null; re(); return; }
    if (act === 'style' || act === 'target' || act === 'serve') { this.order1(act, d.v); re(); return; }
    if (act === 'shout') { this.shout(d.k); return; }
    if (act === 'advice') { const l = assistantAdvice(this.M, this.order); const x = l.find((q) => q.key === d.key); if (x) this.action(x.act, { v: x.args.v, k: x.args.k }); return; }
    if (act === 'talk') { this.talk = this.M.teamTalk(this.order, d.v); re(); return; }
    if (act === 'resume') { this.phase = 'play'; this.md.hideOverlay(); return; }
    if (act === 'close') { this.close(); return; }
    if (act === 'again') this.replay();
  }

  /* ───── 판 ───── */
  sideTabs() { return this.coach !== 'both' ? '' : `<div class="md-seg md-seg-side" style="margin-top:10px">${['A', 'B'].map((s) => `<button type="button" data-act="side" data-v="${s}" class="${this.order === s ? 'is-on' : ''}"><i style="background:${this.kits[s].hex}"></i>${this.kits[s].name}</button>`).join('')}</div>`; }

  tacSegs(T, hint = true) { return Object.keys(TAC_SHORT).map((k) => `<div class="md-field"><span>${TACTIC_OPTIONS[k].label}</span><div class="md-seg">${Object.entries(TAC_SHORT[k]).map(([v, l]) => `<button type="button" data-act="${k}" data-v="${v}" class="${T.tac[k] === v ? 'is-on' : ''}">${l}</button>`).join('')}</div>${hint ? `<small>${TAC_WHY[k][T.tac[k]]}</small>` : ''}</div>`).join(''); }

  advHtml(x) { return `<div class="md-adv ${x.w >= 7 ? 'is-hot' : ''}"><span>${x.icon}</span><div><b>${e(x.title)}</b><p>${e(x.why)}</p></div>${x.act ? `<button type="button" data-act="advice" data-key="${x.key}">${e(x.label)}</button>` : ''}</div>`; }

  renderTab(k) {
    const M = this.M; const S = M.stats; const K = this.kits; const { A, B } = S;
    if (k === 'stats') return `<div class="md-names"><b><i style="background:${K.A.hex}"></i>${K.A.short}</b><b>${K.B.short}<i style="background:${K.B.hex}"></i></b></div>${statBars([{ label: '공격으로 딴 점수', a: A.win, b: B.win }, { label: '실수로 준 점수', a: A.err, b: B.err }, { label: '스매시 득점', a: A.smashW, b: B.smashW }, { label: '네트 앞 득점', a: A.net, b: B.net }, { label: '스매시 받아 낸 수', a: A.def, b: B.def }, { label: '백핸드 실수', a: A.bhErr, b: B.bhErr }], K)}
<h5 class="md-h">셔틀이 떨어진 곳</h5>${landingMap(S.land.map((q) => ({ ...q, name: S.players[q.id]?.name })), K)}<h5 class="md-h">많이 친 샷</h5><div class="md-mixes"><div><p class="md-sub"><i style="background:${K.A.hex}"></i>${K.A.short}</p>${shotMix(A.shots, K.A.hex)}</div><div><p class="md-sub"><i style="background:${K.B.hex}"></i>${K.B.short}</p>${shotMix(B.shots, K.B.hex)}</div></div><p class="md-hint">가장 긴 랠리 ${S.longest}번 · 지금까지 ${S.rallies}랠리</p>`;
    if (k === 'rate') { const on = new Set(M.st ? [...M.st.players.A, ...M.st.players.B].map((p) => p.id) : []); const F = (v) => (v >= 2 ? '<em class="cf up">▲</em>' : v <= -2 ? '<em class="cf dn">▼</em>' : '');
      return ['A', 'B'].map((sd) => `<h5 class="md-h"><i style="background:${K[sd].hex}"></i>${K[sd].name}</h5>${Object.values(S.players).filter((p) => p.side === sd).sort((x, y) => (on.has(y.id) ? 1 : 0) - (on.has(x.id) ? 1 : 0) || y.rate - x.rate).map((p) => `<div class="md-pl ${on.has(p.id) ? '' : 'is-off'}"><small>${on.has(p.id) ? '경기 중' : '쉬는 중'}</small><b>${e(p.name)} ${F(M.form[p.id])}</b><span>${[p.win && `🏸${p.win}`, p.err && `✖${p.err}`].filter(Boolean).join(' ')}</span>${stamBar(M.stam[p.id] ?? 100)}${rateBadge(p.rate)}</div>`).join('')}`).join('') + '<p class="md-hint">초록 막대는 남은 체력, ▲▼는 오늘 컨디션이에요. 평점은 6.4에서 시작해 잘하면 오르고 실수하면 내려가요.</p>'; }
    if (k === 'orders') { const T = M.teams[this.order]; const adv = assistantAdvice(M, this.order); const cd = T.shoutCd;
      return `${this.sideTabs()}<h5 class="md-h">🧑‍🏫 조수 코치</h5>${adv.length ? adv.map((x) => this.advHtml(x)).join('') : '<div class="md-adv"><span>👀</span><div><b>조금 더 지켜봐요</b><p>몇 랠리가 지나면 조수 코치가 바꿀 점을 알려 줘요.</p></div></div>'}<h5 class="md-h">팀 작전 <small>다음 랠리부터</small></h5>${this.tacSegs(T)}<h5 class="md-h">외치기 ${cd ? `<small>${cd}랠리 뒤 다시</small>` : ''}</h5><div class="md-shoutgrid">${Object.entries(SHOUTS).map(([q, v]) => `<button type="button" data-act="shout" data-k="${q}" ${cd ? 'disabled' : ''}><span>${v.icon}</span><b>${v.label}</b><small>${v.desc}</small></button>`).join('')}</div>`; }
    return '';
  }

  /* ───── 끝 ───── */
  finishNow() { if (this.phase === 'done') return; this.skip = true; this.md.hideOverlay(); this.phase = 'play'; }

  finish() {
    if (this.dead) return;
    this.phase = 'done'; const M = this.M; const K = this.kits; const f = M.results[M.results.length - 1]; this.lastScore = f.score; this.md.setScore(f.score.A, f.score.B); this.board(); this.live(); this.md.closePanel(); this.md.pause(false); setTimeout(() => this.court.stop(), 800);
    this.md.feed({ icon: '🏆', side: M.winner, cls: 'goal', text: `최종 승리: ${K[M.winner].name}${M.rubbers.length > 1 ? ` (단체전 ${M.wins.A}-${M.wins.B})` : ''}` });
    if (!this.saved) { this.saved = true; try { this.opts.league?.onEnd?.(M, this); } catch (err) { console.error(err); } }
    this.md.overlay(reportHtml({ M, kits: K, league: this.opts.league?.doneNote || '', canLeague: !!this.opts.league }), 'is-report');
    try { this.lock?.release?.(); } catch (err) { /* 무시 */ }
    try { confetti({ particleCount: 130, spread: 100, origin: { y: 0.3 }, zIndex: 9999, disableForReducedMotion: true }); } catch (err) { /* 무시 */ }
  }

  replay() { this.md.hideOverlay(); if (this.opts.league) { this.md.openTab('feed'); return; } this.boot(); this.mode = getViewMode(); this.md.setSpeed(this.mode); this.md.setScore(0, 0); this.wake(); this.md.feed({ icon: '🔄', cls: 'info', text: '새 경기를 시작해요!' }); this.play(); }

  async askExit() {
    if (this.phase === 'done') { this.close(); return; } if (this.asking) return; this.asking = true; const was = this.md.paused; this.md.pause(true, 'ask');
    const ok = await window.customConfirm('경기를 그만두고 나갈까요?\n지금까지의 결과는 남지 않아요.'); this.asking = false; if (ok) this.close(); else this.md.pause(was, 'ask');
  }

  close() { this.dead = true; this.court.stop(); try { this.lock?.release?.(); } catch (err) { /* 무시 */ } this.md.close(); running = null; window.renderSimMatchTab?.(); this.opts.onClose?.(); }
}
