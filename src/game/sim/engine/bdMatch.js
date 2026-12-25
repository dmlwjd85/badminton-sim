/**
 * 배드민턴 매치 엔진 (화면과 무관): 랠리(rally.js)를 이어 붙여 게임 → 경기 → 단체전으로 진행해요.
 *
 *  const M = new BadmintonMatch({...}); while (!M.over) { const rec = M.next(); (화면에 보여 주고) M.commit(rec); }
 *
 * next()는 다음 일을 '계산만' 하고, commit()이 점수·기록·체력에 반영해요. 그래서 화면이 결과를 미리 보여 주지 않아요.
 * 감독(작전·외치기·인터벌 대화)은 다음 랠리부터 능력치에 반영돼요.
 */
import { simulateRally, applyPoint, gameWinner, serveInfo, rallyHighlights } from '../rally.js';

export function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const other = (s) => (s === 'A' ? 'B' : 'A');
export const FORMATS = {
  '1x15': { games: 1, target: 15, cap: 21, label: '15점 1게임' },
  '3x15': { games: 3, target: 15, cap: 21, label: '15점 3게임' },
  '1x21': { games: 1, target: 21, cap: 30, label: '21점 1게임' },
};
const teamStat = () => ({ pts: 0, win: 0, err: 0, smash: 0, smashW: 0, net: 0, def: 0, bh: 0, bhErr: 0, srv: 0, srvN: 0, streak: 0, best: 0, hl: 0, blunder: 0, shots: {}, faced: 0 });
const SMASHY = new Set(['smash', 'kill']);

export class BadmintonMatch {
  /** opts: { rubbers:[{kind,label,a:[],b:[],mixed}], fmt, A:{tactic,human}, B:{…}, stat(p,k), genderOf(p), seed } */
  constructor(opts) {
    this.opts = opts; this.stat = opts.stat; this.fmt = opts.fmt; this.rubbers = opts.rubbers;
    this.rng = mulberry(opts.seed ?? 1); this.over = false; this.n = 0;
    this.teams = {}; ['A', 'B'].forEach((s) => { const o = opts[s] || {}; this.teams[s] = { side: s, tac: { ...o.tactic }, base: { ...o.tactic }, human: !!o.human, morale: {}, boost: null, shoutCd: 0, changed: 0 }; });
    this.stam = {}; this.form = {}; // 오늘 컨디션 -3~+3
    this.ri = 0; this.gi = 0; this.games = { A: 0, B: 0 }; this.wins = { A: 0, B: 0 }; this.results = []; this.gameLog = [];
    this.stats = { A: teamStat(), B: teamStat(), players: {}, land: [], mom: [], longest: 0, rallies: 0, notes: {}, hl: [], flow: [] };
    this.momV = 0; this.st = null; this.firstServe = this.rng() < 0.5 ? 'A' : 'B'; this.interval = false;
  }

  get rubber() { return this.rubbers[this.ri]; }

  players(side) { return (side === 'A' ? this.rubber.a : this.rubber.b).filter(Boolean); }

  eff(p, k) {
    const s = this.sideOf(p.id); const T = this.teams[s];
    let v = this.stat(p, k) * (0.86 + 0.14 * ((this.stam[p.id] ?? 100) / 100)) * (1 + (T.morale[p.id] || 0) * 0.045) * (1 + (this.form[p.id] || 0) * 0.012);
    if (T.boost && T.boost.keys.includes(k)) v *= 1 + T.boost.amt;
    return clamp(v, 20, 99);
  }

  sideOf(id) { return this.rubber.b.some((p) => p && p.id === id) ? 'B' : 'A'; }

  ps(p, side) { const P = this.stats.players; return P[p.id] || (P[p.id] = { id: p.id, name: p.name, side, bot: String(p.id).startsWith('__sim_bot'), n: 0, shots: 0, win: 0, err: 0, smash: 0, kill: 0, def: 0, hl: 0, blunder: 0, rate: 6.4 }); }

  /* ───── 다음 일 계산 ───── */
  next() {
    if (this.over) return null;
    if (!this.st) {
      const rb = this.rubber; const pa = this.players('A'); const pb = this.players('B');
      return { type: 'game', ri: this.ri, gi: this.gi, rubber: rb, pa, pb, serving: this.firstServe, label: `${rb.label}${this.fmt.games > 1 ? ` ${this.gi + 1}게임` : ''}` };
    }
    const st = this.st; const info = serveInfo(st);
    const near = Math.max(st.score.A, st.score.B) >= this.fmt.target - 2;
    const eff = (p, k) => this.eff(p, k);
    const r = simulateRally({ st, eff, tactics: { A: this.teams.A.tac, B: this.teams.B.tac }, pressure: near ? 0.8 : 0, rng: this.rng });
    const hls = rallyHighlights(r, st.doubles, eff, this.rng);
    const score = { ...st.score }; score[r.winner]++;
    return { type: 'rally', r, hls, server: info.server, right: info.right, S: info.S, doubles: st.doubles, before: { ...st.score }, score, winner: r.winner, near, gameOver: gameWinner(score, this.fmt.target, this.fmt.cap) };
  }

  /* ───── 반영 ───── 반환: 이어서 생긴 일 [{type}] */
  commit(rec) {
    const out = [];
    if (rec.type === 'game') {
      const { pa, pb } = rec; const g = this.opts.genderOf || (() => 'M');
      [...pa, ...pb].forEach((p) => { if (this.stam[p.id] == null) { this.stam[p.id] = 100; this.form[p.id] = Math.round((this.rng() + this.rng() - 1) * 3); } });
      pa.forEach((p) => this.ps(p, 'A')); pb.forEach((p) => this.ps(p, 'B'));
      this.st = { score: { A: 0, B: 0 }, serving: this.firstServe, doubles: rec.rubber.kind === 'D', mixed: !!rec.rubber.mixed, genders: Object.fromEntries([...pa, ...pb].map((p) => [p.id, g(p)])), players: { A: pa, B: pb }, right: { A: pa[0].id, B: pb[0].id } };
      this.interval = false; this.stats.flow.push({ label: rec.label, pts: [] });
      return out;
    }
    const S = this.stats; const { r, hls } = rec; const st = this.st; const W = r.winner; const L = other(W); const last = r.shots[r.shots.length - 1];
    this.n++; S.rallies++; S.longest = Math.max(S.longest, r.shots.length);
    r.shots.forEach((sh) => {
      const p = this.ps(sh.hitter, sh.side); const T = S[sh.side]; p.shots++; T.shots[sh.type] = (T.shots[sh.type] || 0) + 1;
      if (sh.type === 'smash') { p.smash++; T.smash++; } if (sh.type === 'kill') p.kill++;
      if (sh.stroke === 'bh') { T.bh++; if (sh.err) T.bhErr++; }
      if (SMASHY.has(sh.type) && !sh.err && sh.receiver) { const D = S[other(sh.side)]; D.faced++; if (!sh.winner) { D.def++; const q = this.ps(sh.receiver, other(sh.side)); q.def++; q.rate = clamp(q.rate + (st.doubles ? 0.05 : 0.025), 4.5, 10); } }
      this.stam[sh.hitter.id] = Math.max(35, (this.stam[sh.hitter.id] ?? 100) - (0.5 + (99 - this.stat(sh.hitter, 'phy')) / 160));
      sh.notes.forEach((k) => { S.notes[k] = (S.notes[k] || 0) + 1; });
    });
    st.players.A.concat(st.players.B).forEach((p) => { this.ps(p).n++; if (!r.shots.some((x) => x.hitter.id === p.id)) this.stam[p.id] = Math.min(100, this.stam[p.id] + 0.4); });
    const lp = this.ps(last.hitter, last.side); const wt = st.doubles ? 1 : 0.6; // 단식은 모든 점수가 한 사람 몫이라 덜 크게
    if (r.reason === 'winner') {
      S[W].win++; lp.win++; lp.rate = clamp(lp.rate + 0.2 * wt, 4.5, 10); if (last.type === 'smash') S[W].smashW++; if (['kill', 'net', 'push', 'block', 'drop'].includes(last.type)) S[W].net++;
      S.land.push({ side: W, d: last.d, y: last.y, res: 'win', type: last.type, id: last.hitter.id });
      if (last.receiver) { const q = this.ps(last.receiver, L); q.rate = clamp(q.rate - 0.05, 4.5, 10); }
    } else { S[last.side].err++; lp.err++; lp.rate = clamp(lp.rate - 0.16 * wt, 4.5, 10); S.land.push({ side: last.side, d: last.err === 'net' ? 0 : last.d, y: last.y, res: last.err, type: last.type, id: last.hitter.id }); }
    hls.forEach((h) => { S.hl.push({ key: h.key, side: h.side, id: h.player && h.player.id, name: h.player ? h.player.name : '', blunder: !!h.blunder }); if (h.blunder) S[h.side].blunder++; else S[h.side].hl++; if (h.player) { const p = this.ps(h.player, h.side); if (h.blunder) { p.blunder++; p.rate = clamp(p.rate - 0.05, 4.5, 10); } else { p.hl++; p.rate = clamp(p.rate + 0.09 * wt, 4.5, 10); } } });
    S[rec.S].srvN++; if (W === rec.S) S[W].srv++;
    S[W].pts++; S[W].streak++; S[L].streak = 0; S[W].best = Math.max(S[W].best, S[W].streak);
    this.momV = this.momV * 0.72 + (W === 'A' ? 1 : -1) * (0.7 + Math.min(12, r.shots.length) / 24); S.mom.push(Math.round(this.momV * 100) / 100);
    applyPoint(st, W); S.flow[S.flow.length - 1].pts.push(W);
    ['A', 'B'].forEach((s) => { const T = this.teams[s]; T.shoutCd = Math.max(0, T.shoutCd - 1); if (T.boost && --T.boost.left <= 0) T.boost = null; Object.keys(T.morale).forEach((id) => { T.morale[id] *= 0.97; }); });
    // 인터벌: 한쪽이 먼저 8점(21점 경기는 11점)
    const half = this.fmt.target === 15 ? 8 : 11;
    if (rec.gameOver) {
      const gw = rec.gameOver; this.games[gw]++; this.firstServe = gw; this.gameLog.push({ label: S.flow[S.flow.length - 1].label, score: { ...st.score }, winner: gw });
      out.push({ type: 'gameEnd', winner: gw, score: { ...st.score }, label: S.flow[S.flow.length - 1].label });
      [...st.players.A, ...st.players.B].forEach((p) => { this.stam[p.id] = Math.min(100, this.stam[p.id] + 18); });
      this.st = null;
      if (this.games[gw] * 2 > this.fmt.games) {
        this.wins[gw]++; this.results.push({ label: this.rubber.label, a: this.players('A').map((p) => p.name), b: this.players('B').map((p) => p.name), games: { ...this.games }, score: { ...st.score }, winner: gw });
        out.push({ type: 'rubberEnd', winner: gw, label: this.rubber.label, wins: { ...this.wins } });
        const need = Math.floor(this.rubbers.length / 2) + 1;
        if (this.wins[gw] >= need || this.ri + 1 >= this.rubbers.length) { this.over = true; this.winner = this.wins.A > this.wins.B ? 'A' : 'B'; this.finishRatings(); out.push({ type: 'end', winner: this.winner }); } else { this.ri++; this.gi = 0; this.games = { A: 0, B: 0 }; this.firstServe = this.rng() < 0.5 ? 'A' : 'B'; }
      } else this.gi++;
    } else {
      if (!this.interval && (st.score.A === half || st.score.B === half)) { this.interval = true; [...st.players.A, ...st.players.B].forEach((p) => { this.stam[p.id] = Math.min(100, this.stam[p.id] + 8); }); out.push({ type: 'interval', half }); ['A', 'B'].forEach((s) => this.coachAI(s, out)); } else if (S[W].streak === 5) this.coachAI(L, out);
    }
    return out;
  }

  finishRatings() { Object.values(this.stats.players).forEach((p) => { p.rate = clamp(p.rate + (p.side === this.winner ? 0.25 : -0.15), 4.5, 10); }); }

  /* ───── 감독 ───── */
  /** 컴퓨터 감독: 실수가 많으면 랠리형, 상대 백핸드가 약하면 그쪽으로 */
  coachAI(side, out) {
    const T = this.teams[side]; if (T.human || !this.st) return; const me = this.stats[side]; const op = this.stats[other(side)]; const sc = this.st.score; const diff = sc[side] - sc[other(side)];
    const nt = { ...T.tac }; if (me.err > me.win + 2) nt.style = 'rally'; else if (diff <= -4) nt.style = 'attack'; else nt.style = T.base.style;
    if (op.bh > 6 && op.bhErr / op.bh > 0.16) nt.target = 'backhand'; else if (diff <= -4 && nt.target === T.base.target) nt.target = this.st.doubles ? 'middle' : 'corners';
    if (nt.style !== T.tac.style || nt.target !== T.tac.target) { T.tac = nt; out.push({ type: 'coach', side, tac: nt }); }
  }

  setTactic(side, k, v) { this.teams[side].tac = { ...this.teams[side].tac, [k]: v }; }

  bumpMorale(side, d, ids) { const T = this.teams[side]; ids.forEach((id) => { T.morale[id] = clamp((T.morale[id] || 0) + d, -1, 1); }); }

  shout(side, kind) {
    const T = this.teams[side]; if (T.shoutCd > 0) return { ok: false, wait: T.shoutCd };
    if (!this.st) return { ok: false }; T.shoutCd = 7;
    const me = this.stats[side]; const sc = this.st.score; const diff = sc[side] - sc[other(side)]; const ids = this.st.players[side].map((p) => p.id); const stam = ids.reduce((s, id) => s + this.stam[id], 0) / ids.length;
    const R = {
      cheer: { keys: ['cmp', 'ref'], good: diff < 0 || me.streak === 0, amt: 0.06, mor: 0.35, why: diff < 0 ? '지고 있을 때 힘이 나는 말이에요' : '점수를 내준 뒤라 기운이 났어요', bad: '이미 분위기가 좋아서 큰 변화는 없어요' },
      calm: { keys: ['cmp', 'pas', 'dri'], good: me.err >= me.win || Math.max(sc.A, sc.B) >= this.fmt.target - 3, amt: 0.08, mor: 0.12, why: '서두르지 않고 실수를 줄여요', bad: '지금은 실수보다 공격이 필요한 때였어요' },
      focus: { keys: ['def', 'ref', 'pst'], good: me.faced > 3, amt: 0.08, mor: 0.08, why: '스매시를 받을 준비를 했어요', bad: '상대가 아직 스매시를 많이 안 했어요' },
      push: { keys: ['sho', 'int', 'wrk'], good: diff <= 1 && stam > 55, amt: 0.08, mor: 0.12, why: '앞으로 나가며 공격해요', bad: stam <= 55 ? '지쳐서 세게 치기 힘들어요' : '이기고 있는데 서두르다 실수가 나와요' },
    }[kind]; if (!R) return { ok: false };
    T.boost = { keys: R.keys, amt: R.good ? R.amt : -0.015, left: 5 }; this.bumpMorale(side, R.good ? R.mor : -0.06, ids);
    return { ok: true, good: R.good, why: R.good ? R.why : R.bad };
  }

  teamTalk(side, tone) {
    const sc = this.st ? this.st.score : { A: 0, B: 0 }; const diff = sc[side] - sc[other(side)];
    return (this.st ? this.st.players[side] : this.players(side)).map((p) => {
      const cmp = this.stat(p, 'cmp'); const st = this.ps(p, side); let d;
      if (tone === 'praise') d = diff > 0 || st.rate >= 6.8 ? 0.45 : diff < -3 ? -0.1 : 0.15; else if (tone === 'encourage') d = diff <= 0 ? 0.42 : 0.15; else if (tone === 'tactics') d = 0.15 + (cmp - 55) / 140; else d = cmp > 68 && st.rate < 7 ? 0.4 : cmp < 58 ? -0.3 : 0.05;
      d += (this.rng() - 0.5) * 0.16; this.bumpMorale(side, d, [p.id]);
      return { id: p.id, name: p.name, d, mood: d > 0.28 ? 'great' : d > 0.05 ? 'good' : d > -0.08 ? 'same' : 'bad' };
    });
  }

  runToEnd() { let g = 0; while (!this.over && g++ < 4000) this.commit(this.next()); return this; }
}

/** 경기 순서 */
export function buildRubbers(event, A, B) {
  const D1 = { kind: 'D', label: '복식', a: A.doubles1, b: B.doubles1 };
  if (event === 'doubles') return [D1];
  if (event === 'mixed') { const ok = A.mixed && B.mixed; return [{ kind: 'D', mixed: !!ok, label: ok ? '혼합복식' : '복식 (혼복 인원 부족)', a: ok ? A.mixed : A.doubles1, b: ok ? B.mixed : B.doubles1 }]; }
  if (event === 'singles') return [{ kind: 'S', label: '단식', a: [A.single], b: [B.single] }];
  return [{ ...D1, label: '1경기 복식' }, { kind: 'S', label: '2경기 단식', a: [A.single], b: [B.single] }, { kind: 'D', label: '3경기 복식', a: A.doubles2, b: B.doubles2 }];
}
