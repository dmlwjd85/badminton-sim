/** 조수 코치·상대 살펴보기 (화면과 무관한 계산) */
export const SHOUTS = {
  cheer: { icon: '👏', label: '괜찮아, 힘내!', desc: '지고 있거나 점수를 내줬을 때' },
  calm: { icon: '🧘', label: '침착하게 넘겨!', desc: '실수가 많거나 막판일 때' },
  focus: { icon: '🛡️', label: '수비 준비!', desc: '스매시를 자주 맞을 때' },
  push: { icon: '🔥', label: '공격하자!', desc: '체력이 남고 점수가 비슷할 때' },
};
/** 버튼에 쓰는 짧은 이름 */
export const TAC_SHORT = {
  style: { attack: '공격', balanced: '균형', rally: '랠리' },
  target: { middle: '가운데', corners: '구석', backhand: '백핸드', body: '몸 쪽' },
  serve: { short: '짧게', mix: '섞어서', long: '길게' },
};
export const TAC_WHY = {
  style: { attack: '스매시를 많이 해요. 점수가 빨리 나지만 실수도 늘어요', balanced: '기회가 오면 치고, 아니면 이어 가요', rally: '안전하게 이어서 상대의 실수를 기다려요' },
  target: { middle: '복식: 두 사람 사이는 서로 미루기 쉬워요', corners: '단식: 끝에서 끝까지 뛰게 해요', backhand: '뒤쪽 백핸드는 가장 치기 어려운 곳이에요', body: '몸 쪽으로 오면 라켓을 돌리기 힘들어요' },
  serve: { short: '낮게 넣어 스매시를 막아요 (복식 기본)', mix: '섞으면 상대가 미리 움직이지 못해요', long: '맨 뒤로 보내 앞이 비게 해요 (단식 기본)' },
};

/** M: BadmintonMatch, side: 우리 편 → 중요한 순서 최대 3개 */
export function assistantAdvice(M, side) {
  const op = side === 'A' ? 'B' : 'A'; const me = M.stats[side]; const he = M.stats[op]; const T = M.teams[side]; const st = M.st; const out = [];
  if (!st || M.stats.rallies < 4) return out;
  const diff = st.score[side] - st.score[op]; const doubles = st.doubles; const mine = st.players[side]; const theirs = st.players[op];
  const add = (w, o) => out.push({ w, ...o });
  const tot = me.pts + he.pts;
  if (he.pts > 4 && me.err >= he.pts * 0.45 && T.tac.style !== 'rally') add(9, { key: 'err', icon: '🧘', title: `실수로 준 점수가 ${me.err}점이에요`, why: '세게 치기보다 한 번 더 넘겨서 상대가 먼저 실수하게 해요.', act: 'style', args: { v: 'rally' }, label: '랠리형으로' });
  if (he.smashW >= 3 && T.tac.serve !== 'short' && doubles) add(8, { key: 'smashed', icon: '🧱', title: `스매시로 ${he.smashW}점을 내줬어요`, why: '셔틀이 높이 뜨면 스매시를 맞아요. 서브부터 낮고 짧게 넣어요.', act: 'serve', args: { v: 'short' }, label: '서브 짧게' });
  else if (he.smashW >= 3 && T.shoutCd <= 0) add(7, { key: 'guard', icon: '🛡️', title: '스매시를 자주 맞고 있어요', why: '라켓을 미리 들고 무릎을 굽혀 기다리라고 말해 줘요.', act: 'shout', args: { k: 'focus' }, label: '"수비 준비!"' });
  if (T.tac.target !== 'backhand') { const w = [...theirs].sort((a, b) => M.stat(a, 'dis') - M.stat(b, 'dis'))[0]; const rate = he.bh > 5 ? he.bhErr / he.bh : 0; const avg = theirs.reduce((s, p) => s + ['pas', 'def', 'dri'].reduce((t, k) => t + M.stat(p, k), 0) / 3, 0) / theirs.length; if (rate > 0.14 || M.stat(w, 'dis') < avg - 7) add(7.5, { key: 'bh', icon: '🏹', title: `${w.name} 선수는 백핸드가 약해요`, why: `백핸드 능력치 ${M.stat(w, 'dis')}. 뒤쪽 백핸드로 보내면 짧게 넘어와서 우리 공격 기회가 돼요.`, act: 'target', args: { v: 'backhand' }, label: '백핸드 노리기' }); }
  const tired = [...mine].sort((a, b) => M.stam[a.id] - M.stam[b.id])[0];
  if (tired && M.stam[tired.id] < 58 && T.tac.style !== 'attack') add(6.5, { key: 'tired', icon: '🔋', title: `${tired.name} 선수가 지쳤어요 (체력 ${Math.round(M.stam[tired.id])})`, why: '랠리가 길어지면 불리해요. 기회가 오면 빨리 끝내요.', act: 'style', args: { v: 'attack' }, label: '공격형으로' });
  if (diff <= -4 && me.win < he.win && T.tac.style === 'rally') add(7, { key: 'att', icon: '🔥', title: '따라붙어야 해요', why: '안전하게만 치면 점수가 안 나요. 높이 뜬 셔틀은 과감하게 스매시!', act: 'style', args: { v: 'attack' }, label: '공격형으로' });
  if (diff <= -3 && T.shoutCd <= 0) add(6, { key: 'cheer', icon: '👏', title: '점수 차가 벌어졌어요', why: '한 점씩 따라가면 돼요. 힘을 주는 말이 필요해요.', act: 'shout', args: { k: 'cheer' }, label: '"힘내!" 외치기' });
  if (doubles && T.tac.target === 'corners') add(4.5, { key: 'mid', icon: '🤷', title: '복식은 두 사람 사이가 비어요', why: '가운데로 보내면 "네가 쳐!" 하며 서로 미루기 쉬워요.', act: 'target', args: { v: 'middle' }, label: '가운데로' });
  if (!doubles && T.tac.target === 'middle') add(4.5, { key: 'cor', icon: '↔️', title: '단식은 구석을 노려요', why: '혼자 온 코트를 뛰어야 하니, 끝에서 끝으로 보내면 지쳐요.', act: 'target', args: { v: 'corners' }, label: '네 구석으로' });
  if (diff >= 3 && tot > 8) add(2, { key: 'ok', icon: '✅', title: '지금 작전이 잘 통해요', why: '바꾸지 않는 것도 좋은 결정이에요. 서두르지만 않으면 돼요.' });
  return out.sort((a, b) => b.w - a.w).slice(0, 3);
}

export const TEAM_AREAS = [
  { k: 'att', label: '공격', keys: ['sho', 'wrk'] }, { k: 'net', label: '네트 앞', keys: ['int', 'dri'] }, { k: 'def', label: '수비·반응', keys: ['def', 'ref'] },
  { k: 'foot', label: '발·위치', keys: ['pac', 'pst'] }, { k: 'back', label: '클리어·백핸드', keys: ['pas', 'dis'] }, { k: 'eng', label: '체력·평정심', keys: ['phy', 'cmp'] },
];
export function teamAreas(list, stat) { return TEAM_AREAS.map((A) => ({ ...A, v: Math.round(list.reduce((s, p) => s + A.keys.reduce((t, k) => t + stat(p, k), 0) / A.keys.length, 0) / Math.max(1, list.length)) })); }

/** 상대에 맞춘 작전 추천. event: team|doubles|mixed|singles, dis: 상대 백핸드 평균 */
export function scoutPlan(mine, theirs, { event = 'team', dis = 60 } = {}) {
  const m = Object.fromEntries(mine.map((a) => [a.k, a.v])); const t = Object.fromEntries(theirs.map((a) => [a.k, a.v]));
  const plan = { style: 'balanced', target: 'middle', serve: 'mix' }; const why = []; const singles = event === 'singles';
  if (m.att >= t.def + 2) { plan.style = 'attack'; why.push(`우리 공격(${m.att})이 상대 수비(${t.def})보다 좋아요 → 기회가 오면 스매시!`); } else if (m.eng >= t.eng - 1 && t.def > m.att) { plan.style = 'rally'; why.push(`상대 수비(${t.def})가 단단해요 → 오래 이어서 실수를 기다려요.`); } else why.push('힘이 비슷해요 → 균형 있게, 좋은 셔틀만 골라 쳐요.');
  if (dis < t.def - 4) { plan.target = 'backhand'; why.push(`상대 백핸드(평균 ${Math.round(dis)})가 약해요 → 뒤쪽 백핸드로 보내요.`); } else if (singles) { plan.target = 'corners'; why.push('단식이에요 → 네 구석으로 보내 많이 뛰게 해요.'); } else why.push('복식은 두 사람 사이를 노려요 → 서로 미루게 만들어요.');
  if (singles) { plan.serve = 'long'; why.push('단식 서브는 높고 길게 → 상대를 맨 뒤로 보내고 앞을 비워요.'); } else { plan.serve = 'short'; why.push(`복식 서브는 짧고 낮게 → 상대 스매시(${t.att})를 처음부터 막아요.`); }
  return { plan, why };
}
/** 전력으로 본 이길 확률 (엔진을 여러 번 돌려 맞춘 식) */
export function winChance(a, b, event = 'team') { const s = { team: 2.4, singles: 3.6 }[event] || 3.2; const p = Math.round(100 / (1 + Math.exp(-(a - b) / s))); const x = Math.max(2, Math.min(98, p)); return { a: x, d: 0, b: 100 - x }; }
