/**
 * 플레이 모드(직접 뛰기): 조이스틱과 단추 세 개로 하는 배드민턴 경기
 *
 * - 엔진(engine/liveRally.js)을 화면 장면마다 돌리고, 화면(playCourt.js)은 그 순간을 그려요.
 * - 단추: 세게(스매시·킬·푸시·드라이브) / 멀리(클리어·로브) / 짧게(드롭·헤어핀·블록). 셔틀 높이와 자리에 따라 실제 샷 이름으로 바뀌어요
 * - 가르치는 요소: 칠 때(동그라미), 나가는 셔틀 보내기, 샷 이름, 앞뒤·나란히 진형, 서브 규칙, 짧은 코치 말, 미션 3개
 * - 결과는 어디에도 저장하지 않아요 (연습 경기)
 */
import confetti from 'canvas-confetti';
import { LiveRally, LEVELS } from './engine/liveRally.js';
import { PlayCourt } from './playCourt.js';
import { SHOTS, HIGHLIGHTS } from './rally.js';
import { openMatchday } from './matchdayShell.js';
import { makeControls } from './play/controls.js';
import { sfx } from './play/sfx.js';
import { stage, missionList, howTo, isTouch, memo } from './play/playUi.js';
import { getTactic } from './tactics.js';
import { simSlotTeam, countSimTeam, getSimSquad, getSimLineup, fitOVR, asRole, genderOf } from './roster.js';
import { simStat, matchRunning } from './match.js';
import { simTeamInfo } from '../constants.js';
import { escapeHtml } from '../utils.js';
import { josa } from './josa.js';
import { pickBdMangaScene, preloadMangaCutIns, showMangaCutIn } from './mangaCutIn.js';

export const PLAY_LEN = { short: ['7점', 7], normal: ['11점', 11], long: ['15점', 15] };
export const PLAY_LEVEL = Object.entries(LEVELS).map(([k, v]) => [k, v.label]);
export const PLAY_EVENT = { doubles: '복식', mixed: '혼합복식', singles: '단식' };
export const playSet = memo('sbd_play', { side: '', event: 'doubles', who: '', level: 'easy', len: 'short' });
const e = escapeHtml;

export const playPeople = (side) => getSimSquad(side);
/** 지금 설정. 팀을 고른 적이 없으면 로그인한 내가 있는 팀으로 */
export function playNow() { const s = playSet.get(); if (s.side !== 'A' && s.side !== 'B') s.side = playPeople('B').some((p) => p.id === window.playerState?.id) ? 'B' : 'A'; return s; }
/** 조작할 선수의 기본: 로그인한 나, 아니면 첫 선수 */
export function playWho(side) { const l = playPeople(side); const s = playSet.get(); return l.find((p) => p.id === s.who) || l.find((p) => p.id === window.playerState?.id) || l[0] || null; }

const BTN = [
  { k: 'power', at: 'x', icon: 'smash', label: '세게', key: 'KeyX', keys: ['KeyK'], pad: 1 }, { k: 'far', at: 'y', icon: 'clear', label: '멀리', key: 'KeyZ', keys: ['KeyJ'], pad: 0 }, { k: 'short', at: 'z', icon: 'drop', label: '짧게', key: 'KeyC', keys: ['KeyL', 'Space'], pad: 2 },
];
const PLAIN = { power: '세게', far: '멀리', short: '짧게' };
const NAME = { ...Object.fromEntries(Object.entries(SHOTS).map(([k, v]) => [k, v.name])), kill: '네트 킬' };

const MISSIONS = [
  { id: 'perfect', n: { easy: 4, normal: 6, hard: 8 }, t: (n) => `완벽한 타이밍 ${n}번`, v: (d) => d.mine.perfect }, { id: 'rally', n: { easy: 8, normal: 12, hard: 16 }, t: (n) => `${n}번 넘게 주고받기`, v: (d) => Math.max(d.E.st0.longest, d.E.shots.length) },
  { id: 'smash', n: { easy: 1, normal: 2, hard: 3 }, t: (n) => `스매시·네트 킬로 ${n}점`, v: (d) => (d.mine.winBy.smash || 0) + (d.mine.winBy.kill || 0) }, { id: 'soft', n: { easy: 1, normal: 2, hard: 2 }, t: (n) => `짧은 샷으로 ${n}점`, v: (d) => ['drop', 'net', 'block'].reduce((s, k) => s + (d.mine.winBy[k] || 0), 0) },
  { id: 'deep', n: { easy: 3, normal: 5, hard: 6 }, t: (n) => `맨 뒤까지 길게 ${n}번`, v: (d) => d.mine.deep }, { id: 'save', n: { easy: 1, normal: 3, hard: 5 }, t: (n) => `스매시 ${n}번 받아 내기`, v: (d) => d.mine.save },
];

/** 내가 뛰는 편의 출전 선수: 고른 선수 + 가장 잘 맞는 짝 */
function myPair(side, who, event) {
  const L = getSimLineup(side); if (event === 'singles') return [asRole(who || L.single, 'Single')]; const base = (event === 'mixed' && L.mixed) || L.doubles1; if (!who || base.some((p) => p && p.id === who.id)) return base;
  let l = [...getSimSquad(side), ...base].filter((p, i, a) => p.id !== who.id && a.findIndex((q) => q.id === p.id) === i); if (event === 'mixed') { const m = l.filter((p) => genderOf(p) !== genderOf(who)); if (m.length) l = m; } const front = who.pos === 'Front' || (who.pos !== 'Rear' && fitOVR(who, 'Front') > fitOVR(who, 'Rear')); const mate = l.sort((p, q) => fitOVR(q, front ? 'Rear' : 'Front') - fitOVR(p, front ? 'Rear' : 'Front'))[0]; return front ? [asRole(mate, 'Rear'), asRole(who, 'Front')] : [asRole(who, 'Rear'), asRole(mate, 'Front')];
}

let running = null;
window.startPlay = () => {
  if (running || matchRunning()) return; if (window.playerState.isGuest) { window.customAlert('둘러보기는 경기를 할 수 없어요. 내 이름으로 들어와 주세요.'); return; }
  if (countSimTeam('A') < 1 || countSimTeam('B') < 1) { window.customAlert(window.playerState.isGM ? '두 팀에 각각 한 명 이상 넣어 주세요. 분류표에서 옮기거나 팀 짜기를 쓰면 돼요.' : '아직 팀이 정해지지 않았어요. 감독님이 나눠 주면 뛸 수 있어요.'); return; }
  sfx.wake(); running = new PlayDirector(); running.open();
};

class PlayDirector {
  constructor() { this.set = playNow(); this.side = this.set.side === 'B' ? 'B' : 'A'; this.foe = this.side === 'A' ? 'B' : 'A'; const kit = (s) => { const t = simTeamInfo(simSlotTeam(s)); return { key: simSlotTeam(s), name: t.name, short: t.short, hex: t.hex }; }; this.kits = { A: kit('A'), B: kit('B') }; this.boot(); }

  boot() {
    const ev = PLAY_EVENT[this.set.event] ? this.set.event : 'doubles'; const who = playWho(this.side); const level = this.set.level; const mine = myPair(this.side, who, ev); const F = getSimLineup(this.foe); const theirs = ev === 'singles' ? [F.single] : (ev === 'mixed' && F.mixed) || F.doubles1; const [a, b] = this.side === 'A' ? [mine, theirs] : [theirs, mine]; const me = mine.find((p) => who && p.id === who.id) || mine[0]; const all = [...a, ...b];
    this.E = new LiveRally({ a, b, doubles: ev !== 'singles', mixed: ev === 'mixed' && !!F.mixed, genders: Object.fromEntries(all.map((p) => [p.id, genderOf(p)])), stat: simStat, tac: { A: getTactic(simSlotTeam('A')), B: getTactic(simSlotTeam('B')) }, seed: Math.floor(Math.random() * 1e9), level, target: (PLAY_LEN[this.set.len] || PLAY_LEN.short)[1], me: { side: this.side, id: me.id } });
    this.who = me; this.names = new Map(all.map((p) => [p.id, p])); this.nm = (id) => this.names.get(id)?.name || '선수'; this.evI = 0; this.phase = 'ready'; this.hints = new Map(); this.hintT = 0; this.capHold = 0; this.mangaN = 0; this.freeze = 0; this.slow = null; this.learned = []; this.off = { early: 0, late: 0, miss: 0 }; this.acc = 0;
    const s = Math.floor(Math.random() * 1e6); const pick = [['perfect', 'rally'][s % 2], ['smash', 'soft'][Math.floor(s / 3) % 2], ['deep', 'save'][Math.floor(s / 7) % 2]]; this.missions = pick.map((id) => { const m = MISSIONS.find((x) => x.id === id); const goal = m.n[level] || 1; return { ...m, goal, text: m.t(goal), now: 0, done: false }; });
  }

  get mine() { return this.E.mine; }

  /* ───── 열기 ───── */
  open() {
    preloadMangaCutIns();
    this.md = openMatchday({ kits: this.kits, canvasId: 'simPitchCanvas', play: true, speeds: [], tabs: [], renderTab: () => '', onAction: (a, d) => this.action(a, d), onExit: () => this.askExit(), onResize: () => this.court.resize(), onPause: (on) => this.onPause(on), onSound: () => { const v = sfx.toggle(); if (v) sfx.play('ui'); return v; } }); this.md.setSound(sfx.on);
    const c = new PlayCourt({ canvasId: 'simPitchCanvas', panelId: null }); this.court = c; c.host = this.md.pitch; c.flip = this.side === 'B'; c.setKits(this.kits.A.key, this.kits.B.key); c.quiet = true; c.reset(this.E); c.resize();
    this.ctl = makeControls({ host: this.md.pitch, buttons: BTN, dash: null, onDown: (k) => this.down(k) }); this.ctl.off(true); this.md.pitch.addEventListener('pointerdown', () => sfx.wake()); this.md.setScore(0, 0); this.clock(); this.intro(); this.last = performance.now();
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; try { this.tick(dt, now); } catch (err) { console.error('직접 뛰기 오류', err); } }; this.raf = requestAnimationFrame(loop);
    this.onHide = () => { if (document.hidden && this.phase === 'play' && !this.md.paused) this.md.pause(true, 'hide'); }; document.addEventListener('visibilitychange', this.onHide); this.wake(); window.__play = this;
  }

  async wake() { try { this.lockScreen = await navigator.wakeLock?.request('screen'); } catch (err) { /* 지원 안 함 */ } }

  intro() {
    const E = this.E; const kit = this.kits[this.side]; const L = LEVELS[this.set.level]?.label; const us = this.side === 'A' ? E.o.a : E.o.b; const ev = E.dbl ? (E.o.mixed ? '혼합복식' : '복식') : '단식';
    this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">플레이 모드 · ${e(ev)} · ${e(L)}</p><canvas class="pl-stage" id="plStage"></canvas><h4>${e(this.who.name)} 선수로 ${E.target}점 경기</h4><h5 class="md-h">오늘의 미션</h5>${missionList(this.missions)}</div>
<div><h5 class="md-h">조작</h5>${howTo({ touch: isTouch(), stick: this.set.level === 'hard' ? '셔틀 쪽으로 직접 달려요. 칠 때는 겨누기' : '더 빨리 뛰기. 칠 때 밀면 그쪽으로 겨눠요', rows: [{ k: '멀리', d: '클리어·로브. 상대를 맨 뒤로 보내요' }, { k: '세게', d: '스매시·네트 킬. 높이 떴을 때!' }, { k: '짧게', d: '드롭·헤어핀. 네트 앞에 살짝' }], keys: [['방향키', '움직이기 · 겨누기'], ['X', '세게 (스매시·킬)'], ['Z', '멀리 (클리어·로브)'], ['C', '짧게 (드롭·헤어핀)'], ['Esc', '잠깐 멈춤']] })}
<div class="pl-cue"><canvas id="plCue" width="220" height="96"></canvas><p><b>누르는 때</b> 줄어드는 동그라미가 발밑 동그라미와 <b>겹칠 때</b> 누르면 완벽한 샷!</p></div>
<div class="pl-btns is-two"><button type="button" class="md-btn md-btn-main" data-act="go">경기 시작</button><button type="button" class="md-btn" data-act="close">돌아가기</button></div></div></div>`, 'is-play-in');
    const n = us.length; stage(document.getElementById('plStage'), us.map((p, i) => ({ p, hex: kit.hex, num: i + 1, left: p.hand === 'L', anim: `${p.id === this.who.id ? 'bHop' : 'bTwirl'}${p.hand === 'L' ? 'L' : ''}`, x: (i + 0.5) / n })), { scale: 3 }); this.cueDemo();
  }

  /** 안내 화면의 동그라미 그림 */
  cueDemo() {
    const c = document.getElementById('plCue'); if (!c) return; const g = c.getContext('2d'); const loop = (now) => { if (!c.isConnected) return; requestAnimationFrame(loop); g.clearRect(0, 0, 220, 96); const k = (now % 1500) / 1500; const r = k < 0.7 ? 1 - k / 0.7 : 0; const hit = k > 0.66 && k < 0.86; const ell = (rx, col, w) => { g.beginPath(); g.ellipse(110, 52, rx, rx * 0.48, 0, 0, 7); g.lineWidth = w; g.strokeStyle = col; g.stroke(); }; ell(30, hit ? '#4ade80' : '#fde047', 7); if (k < 0.7) ell(30 + r * 62, '#ffffff', 4); if (hit) { g.font = '900 26px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#4ade80'; g.fillText('지금!', 110, 60); } }; requestAnimationFrame(loop);
  }

  /* ───── 조작 ───── */
  down(k) { if (this.phase !== 'play' || this.md.paused || this.busy) return; const E = this.E; const r = E.press(k); if (r === 'noserve') { this.md.caption('서브는 "멀리"나 "짧게"로 넣어요.', 'warn'); sfx.play('no'); } else if (r === 'out') this.court.bubble(E.me.id, '나가요! 그냥 둬요', 900); else if (r === 'buffer') this.court.bubble(E.me.id, `${PLAIN[k]} 준비!`, 500); }

  /** 단추에 지금 나갈 샷 이름 */
  face() {
    const E = this.E; const N = E.names(); const c = E.cue; const mine = !!c || E.gauge() != null; const left = c ? c.press - E.t : 9; const now = c && !c.set && !c.out && Math.abs(left) <= 0.08 * E.lv.win; const best = c && !c.set ? this.best(c, N) : null; BTN.forEach(({ k, icon }) => { const n = N && N[k]; const dim = E.phase === 'serve' && mine ? !n : !mine || (c && c.set) || (c && c.out && E.level !== 'hard'); this.ctl.set(k, { label: n ? NAME[n] : PLAIN[k], icon, dim, hot: !!now && (best === k || !best) }); }); this.ctl.quiet(E.phase === 'point' || E.over);
  }

  /** 지금 셔틀에 어울리는 단추 (빛나게 하고, 코치 말에도 씀) */
  best(c, N) { if (!N) return null; if (N.power === 'smash' && c.d < 5.6) return 'power'; if (N.power === 'kill') return 'power'; if (c.z < 1 && c.d > 3) return 'far'; const D = this.E.team(this.foe); const deep = D.every((q) => this.E.dep(q) > 3.4); return deep ? 'short' : 'far'; }

  /* ───── 매 순간 ───── */
  tick(dt, now) {
    const E = this.E; let g = 0; if (this.phase === 'play' && !this.md.paused && !this.busy) {
      const s = this.ctl.poll(); const [x, y] = this.court.courtVec(s.x, s.y); E.setInput(x, y); if (now >= this.freeze) { const r = this.slow && now < this.slow.until ? this.slow.k : 1; let left = dt * r; while (left > 1e-4 && !E.over) { const d = Math.min(left, 1 / 90); E.step(d); left -= d; g += d * E.lv.scale; } this.events(now); } if (!this.dead) this.hud(now); if (E.over && this.phase === 'play') this.finish();
    }
    this.court.sync(g); this.face(); this.court.draw(this.court.now);
  }

  hud(now) { if (now - (this.clockT || 0) > 200) { this.clockT = now; this.mission(); sfx.crowd(this.E.phase === 'rally' ? Math.min(1, this.E.shots.length / 14) : 0.1); } this.coach(now); }

  /** 상황에 맞는 한마디. 같은 말은 한참 뒤에만 */
  coach(now) {
    if (now < this.hintT || now < this.capHold) return; const E = this.E; const c = E.cue; const say = (id, text, cd = 15000) => { if (now - (this.hints.get(id) || -1e9) < cd) return false; this.hints.set(id, now); this.hintT = now + 2400; this.md.caption(text, 'hint'); return true; };
    if (E.gauge() != null) { const r = E.info.right; if (say('serveRule', `내 서브! 우리 점수가 ${r ? '짝수라 오른쪽' : '홀수라 왼쪽'}에서 대각선으로 넣어요.`, 30000)) { this.learn('서브는 우리 점수가 짝수면 오른쪽, 홀수면 왼쪽 코트에서 대각선으로 넣어요.'); return; } say('serveBar', '막대가 초록에 올 때 누르면 좋은 서브!', 9000); return; }
    if (E.phase !== 'rally' || !c || c.set) return; const lvl = E.level; if (c.out && lvl !== 'hard') { if (say('out', '나가는 셔틀이에요. 치지 말고 그냥 둬요!', 2500)) this.learn('선 밖으로 나가는 셔틀은 안 치면 우리 점수예요.'); return; }
    if (this.off.late >= 2 && say('late', '조금 더 빨리! 동그라미가 겹칠 때 눌러요.', 9000)) { this.off.late = 0; return; } if (this.off.early >= 3 && say('early', '조금만 기다렸다가 동그라미가 겹칠 때 눌러요.', 9000)) { this.off.early = 0; return; } if (this.off.miss >= 1 && say('auto', '단추를 눌러야 세게 칠 수 있어요. 겹칠 때 톡!', 8000)) { this.off.miss = 0; return; }
    const N = E.names(); const b = this.best(c, N); const D = E.team(this.foe); if (N.power === 'smash' && b === 'power' && say('smash', '높이 떴어요. 세게 눌러 스매시!', 9000)) { this.learn('높이 뜬 셔틀은 공격 기회예요. 위에서 아래로 내리꽂아요.'); return; } if (N.power === 'kill' && say('kill', '네트 위로 떴어요. 세게 꽂아요!', 9000)) return;
    if (c.z < 1 && c.d > 3 && say('low', '낮게 왔어요. 멀리 올려서 시간을 벌어요.', 13000)) { this.learn('낮게 받을 때는 높고 길게 올려서, 자리로 돌아올 시간을 벌어요.'); return; } if (D.every((q) => E.dep(q) > 3.6) && say('front', '상대가 뒤에 있어요. 짧게 떨어뜨려 봐요!', 13000)) return; if (D.length === 1 && E.dep(D[0]) < 2.6 && say('back', '상대가 앞에 나왔어요. 멀리 보내요!', 13000)) return;
    if (E.dbl && E.form[this.side] === 'ss' && say('ss', '셔틀을 올렸으니 둘이 나란히 막아요.', 40000)) { this.learn('셔틀을 위로 올렸으면 둘이 나란히, 아래로 쳤으면 앞뒤로 서요.'); return; } say('aim', '치기 직전에 조이스틱을 밀면 그쪽으로 겨눠요.', 26000);
  }

  learn(t) { if (!this.learned.includes(t)) this.learned.push(t); }

  clock() { const S = this.E.st; const s = S.serving === 'A' ? this.kits.A : this.kits.B; this.md.setClock(`${s.short} 서브 · ${this.E.target}점`); }

  mission() { this.missions.forEach((m) => { if (m.done) return; m.now = m.v(this); if (m.now >= m.goal) { m.done = true; this.md.toast(`<b>★ 미션 성공!</b> ${e(m.text)}`, 'good'); sfx.play('star'); } }); }

  /* ───── 일어난 일 ───── */
  events(now) { const ev = this.E.events; while (this.evI < ev.length) this.fx(ev[this.evI++], now); }

  fx(x, now) {
    const C = this.court; const E = this.E; const me = E.me.id; const mine = x.side === this.side; const hold = (t, c, ms) => { this.md.caption(t, c); this.capHold = now + ms; };
    if (x.type === 'ready') { C.zones = null; C.moods.clear(); this.clock(); } else if (x.type === 'serveReady') { const I = E.info; C.zones = { side: I.S === 'A' ? 'B' : 'A', right: I.right, singles: !E.dbl }; if (x.server !== me) hold(`${this.nm(x.server)} 서브 · ${this.kits[x.side].short} ${E.st.score[x.side]}점`, '', 900); sfx.play('tick'); } else if (x.type === 'timing') {
      const T = { perfect: ['완벽!', '#fde047', true], good: ['좋아!', '#4ade80'], early: ['조금 빨라요', '#93c5fd'], late: ['조금 늦어요', '#fca5a5'], auto: ['톡!', '#cbd5e1'], off: ['아쉬운 서브', '#fca5a5'] }[x.k]; if (T) C.pop(me, ...T); if (x.k === 'perfect') { sfx.play('beat'); this.off.early = 0; this.off.late = 0; } else if (x.k === 'early') this.off.early++; else if (x.k === 'late') this.off.late++; else if (x.k === 'auto') this.off.miss++;
    } else if (x.type === 'hit') {
      C.zones = null; const big = x.shot === 'smash' || x.shot === 'kill'; sfx.play(big ? 'smash' : /net|drop|block|serveShort/.test(x.shot) ? 'soft' : 'hit', big ? 0.6 + x.q * 0.4 : x.q); if (big) { C.shake = C.now; C.crowdHype = 1; } if (x.id === me) { if (x.k === 'perfect' && big) { this.freeze = now + 65; navigator.vibrate?.(18); } this.md.caption(`${NAME[x.shot]}${x.k === 'perfect' ? '!' : ''}`, big ? 'shot' : ''); } else this.md.caption(`${this.nm(x.id)} ${NAME[x.shot]}`, big ? 'shot' : ''); if (x.out && !mine && E.level !== 'hard' && E.recv === me) this.capHold = 0;
    } else if (x.type === 'net') { C.netHit = C.now; sfx.play('netcord'); } else if (x.type === 'whiff') { sfx.play('whiff'); if (x.id === me) { C.pop(me, '헛스윙!', '#fca5a5'); this.off.late++; } } else if (x.type === 'dive') { sfx.play('slide'); if (mine) C.pop(x.id, '몸을 날렸다!', '#7dd3fc'); } else if (x.type === 'point') this.point(x, now); else if (x.type === 'end') this.md.setScore(x.score.A, x.score.B);
  }

  point(x, now) {
    const C = this.court; const E = this.E; const win = x.winner === this.side; const K = this.kits; const by = x.forced || { id: x.by, type: x.shot }; this.md.setScore(x.score.A, x.score.B); C.mark(x.x / 13.4, x.y / 6.1, x.inn ? 'win' : 'out'); sfx.play('floor'); this.clock(); C.zones = null;
    const H = x.tag && HIGHLIGHTS[x.tag.key]; const own = by.id === E.me.id; const score = `${x.score.A} : ${x.score.B}`; const late = x.game; const star = x.inn || x.forced ? by.id : null; C.react(x.winner, { star: star && E.ag.get(star).side === x.winner ? star : null, big: !!late || (win && !!H && !H.bad && own) });
    if (x.inn || x.forced) { const name = NAME[by.type]; if (win && (own || H)) { C.showFx(H ? H.en : 'POINT!', H ? H.color : '#fde047', `${H ? `${H.name} · ` : ''}${this.nm(by.id)}`, false); } else C.showFx(win ? 'POINT!' : '실점', win ? '#fde047' : '#fca5a5', `${this.nm(by.id)} ${name}`); this.md.caption(win ? `${this.nm(by.id)} ${name}${x.close ? ', 선에 딱!' : ' 득점!'} ${score}` : `${name}에 당했어요. ${score}`, win ? 'goal' : 'warn'); } else { const w = x.why === 'net' ? '네트에 걸렸어요' : '밖으로 나갔어요'; C.showFx(x.why === 'net' ? 'NET' : 'OUT', win ? '#7dd3fc' : '#fca5a5', `${this.nm(x.by)} ${NAME[x.shot]}`); this.md.caption(`${this.nm(x.by)}: ${w}. ${josa(`${K[x.winner].short} 득점`)} ${score}`, win ? 'def' : 'warn'); }
    this.capHold = now + 1500; sfx.play(win ? (late || (own && H) ? 'goal' : 'cheer') : 'ooh'); if (win && own) navigator.vibrate?.([25, 30, 40]); if (late) { sfx.play('whistleEnd'); this.slow = { until: now + 600, k: 0.4 }; }
    if (win && own && H && !H.bad && !late) { try { confetti({ particleCount: 40, spread: 60, startVelocity: 30, origin: { y: 0.42 }, zIndex: 9999, disableForReducedMotion: true, colors: [H.color, '#ffffff', K[this.side].hex] }); } catch (err) { /* 무시 */ } const id = pickBdMangaScene(x.tag.key, genderOf(this.names.get(by.id))); if (id && this.mangaN < 2) { this.mangaN++; const cur = E; setTimeout(async () => { if (this.dead || this.phase !== 'play' || this.E !== cur || this.md.paused) return; this.busy = true; await showMangaCutIn(id, { timeScale: 0.85 }); this.busy = false; this.last = performance.now(); }, 900); } }
  }

  /* ───── 화면 덮개 ───── */
  action(a, d) {
    sfx.wake(); if (a === 'go') { this.md.hideOverlay(); this.start(); } else if (a === 'resume') this.md.pause(false); else if (a === 'quit') this.askExit(); else if (a === 'close') this.close(); else if (a === 'again') { this.md.hideOverlay(); this.set = playNow(); this.boot(); this.court.reset(this.E); this.md.setScore(0, 0); this.start(); } else if (a === 'level') { playSet.set({ level: d.v }); this.endPanel(); }
  }

  start() { this.phase = 'play'; this.last = performance.now(); this.court.quiet = false; this.court.greet(); this.ctl.off(false); this.clock(); sfx.play('whistle'); this.md.caption(this.set.level === 'hard' ? '셔틀 쪽으로 직접 달려가서, 동그라미가 겹칠 때 눌러요.' : '노란 이름표가 나예요. 동그라미가 겹칠 때 눌러요!', 'hint'); this.capHold = this.last + 2600; this.court.showFx('PLAY!', '#fde047', `${this.kits.A.short} 대 ${this.kits.B.short}`); }

  onPause(on) { if (this.dead) return; if (on) { if (this.phase === 'play' && !this.asking) this.pausePanel(); this.ctl.off(true); sfx.crowd(0); } else { if (this.phase === 'play') { this.md.hideOverlay(); this.ctl.off(false); } this.last = performance.now(); } }

  pausePanel() { this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">잠깐 멈춤</p><button type="button" class="md-btn md-btn-main md-btn-wide" data-act="resume">계속하기</button><h5 class="md-h">미션</h5>${missionList(this.missions)}</div><div>${this.learnHtml() || '<h5 class="md-h">기억해요</h5><ul class="pl-learn"><li>줄어드는 동그라미가 발밑 동그라미와 겹칠 때 누르면 완벽한 샷이 나가요.</li></ul>'}<button type="button" class="md-btn md-btn-wide" data-act="quit" style="margin-top:14px">그만하기</button></div></div>`, 'is-play-in'); }

  learnHtml() { return this.learned.length ? `<h5 class="md-h">오늘 배운 것</h5><ul class="pl-learn">${this.learned.slice(-2).map((n) => `<li>${e(n)}</li>`).join('')}</ul>` : ''; }

  finish() { this.phase = 'done'; this.ctl.off(true); this.mission(); sfx.crowd(0); this.court.quiet = true; const win = this.E.winner === this.side; sfx.play(win ? 'goal' : 'sad'); if (win) try { confetti({ particleCount: 130, spread: 100, origin: { y: 0.3 }, zIndex: 9999, disableForReducedMotion: true }); } catch (err) { /* 무시 */ } this.endPanel(); }

  endPanel() {
    const E = this.E; const K = this.kits; const s = E.st.score; const M = this.mine; const win = E.winner === this.side; const stars = this.missions.filter((m) => m.done).length; const kit = K[this.side]; const L = this.who.hand === 'L' ? 'L' : ''; const lv = playSet.get().level; const rate = M.shot ? Math.round((M.perfect / M.shot) * 100) : 0;
    const tip = M.whiff >= 3 ? ['헛스윙이 있었어요', '셔틀이 떨어지기 전에, 동그라미가 겹치는 순간 바로 눌러요.'] : rate < 25 ? ['타이밍을 맞춰 봐요', '줄어드는 동그라미를 보고 있다가 겹칠 때 톡! 완벽한 샷은 잘 안 걸려요.'] : M.err > M.win + 2 ? ['실수가 조금 많았어요', '급할 때는 멀리 올려서 자리로 돌아올 시간을 벌어요.'] : !M.smash ? ['스매시를 해 봐요', '셔틀이 높이 떴을 때 단추 이름이 스매시로 바뀌어요.'] : ['아주 잘했어요', win ? '난이도를 한 단계 올려 도전해 봐요.' : '한 번만 더 하면 이길 수 있어요!'];
    this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">${win ? '이겼어요!' : '아쉽게 졌어요'}</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${e(K.A.name)}</span><b>${s.A}<s>:</s>${s.B}</b><span><i style="background:${K.B.hex}"></i>${e(K.B.name)}</span></div><canvas class="pl-stage" id="plStage"></canvas><p class="pl-stars" aria-label="별 ${stars}개">${'★'.repeat(stars)}<s>${'★'.repeat(3 - stars)}</s></p>${missionList(this.missions)}</div>
<div><div class="pl-nums"><div><b>${M.win}</b><small>내 득점</small></div><div><b>${M.perfect}</b><small>완벽한 타이밍</small></div><div><b>${E.st0.longest}</b><small>가장 긴 랠리</small></div><div><b>${M.smash}</b><small>스매시</small></div><div><b>${M.save}</b><small>받아 낸 공격</small></div><div><b>${M.err}</b><small>내 실수</small></div></div>
<div class="md-adv"><span>🧑‍🏫</span><div><b>${tip[0]}</b><p>${tip[1]}</p></div></div>${this.learnHtml()}<h5 class="md-h">난이도</h5><div class="md-seg">${PLAY_LEVEL.map(([k, l]) => `<button type="button" data-act="level" data-v="${k}" class="${k === lv ? 'is-on' : ''}">${l}</button>`).join('')}</div>
<div class="pl-btns is-two"><button type="button" class="md-btn md-btn-main" data-act="again">한 번 더</button><button type="button" class="md-btn" data-act="close">끝내기</button></div><p class="md-hint">연습 경기라 능력치와 진짜 기록에는 들어가지 않아요.</p></div></div>`, 'is-play-in');
    stage(document.getElementById('plStage'), [{ p: this.who, hex: kit.hex, num: 1, left: !!L, anim: `${win ? ['bCheer', 'bTwirl', 'bDance', 'bPointUp'][Math.floor(Math.random() * 4)] : 'bHips'}${L}`, x: 0.5 }], { scale: 3 });
  }

  async askExit() { if (this.phase === 'done' || this.phase === 'ready') { this.close(); return; } if (this.asking) return; this.asking = true; const was = this.md.paused; this.md.pause(true, 'ask'); const ok = await window.customConfirm('경기를 그만두고 나갈까요?'); this.asking = false; if (ok) this.close(); else if (!was) this.md.pause(false); else this.pausePanel(); }

  close() { this.dead = true; cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.onHide); try { this.lockScreen?.release?.(); } catch (err) { /* 무시 */ } sfx.hush(); this.ctl.destroy(); this.md.close(); running = null; window.__play = null; window.renderSimMatchTab?.(); }
}
