/** 배드민턴 전용 그림: 셔틀이 떨어진 곳, 많이 친 샷 */
import { escapeHtml } from '../utils.js';
import { SHOTS } from './rally.js';

/** land: [{side, d(네트에서 m), y(0~1), res:'win'|'out'|'net', name}] — 두 팀 모두 상대 코트로 떨어진 곳 */
export function landingMap(land, kits) {
  const W = 402; const H = 183; const px = W / 13.4; const mid = W / 2;
  const pos = (q) => { const dir = q.side === 'A' ? 1 : -1; const d = q.res === 'net' ? -0.25 : Math.min(7.2, q.d); return [mid + dir * d * px, Math.max(-6, Math.min(H + 6, q.y * H))]; };
  const ln = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; const s = 0.46 * px; const sh = 1.98 * px; const lg = 0.76 * px;
  const dot = (q) => { const [x, y] = pos(q); const c = kits[q.side].hex; const t = `<title>${escapeHtml(q.name || '')} ${SHOTS[q.type]?.name || ''} · ${{ win: '득점', out: '아웃', net: '네트' }[q.res]}</title>`;
    return q.res === 'win' ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${c}" stroke="#0f1828" stroke-width="1.5">${t}</circle>` : `<g stroke="${c}" stroke-width="2.2" stroke-linecap="round"><path d="M${(x - 3.5).toFixed(1)} ${(y - 3.5).toFixed(1)}l7 7m0-7l-7 7"/>${t}</g>`; };
  return `<svg class="md-shotmap" viewBox="-24 -13 450 209" role="img" aria-label="셔틀이 떨어진 곳"><rect x="0" y="0" width="${W}" height="${H}" fill="#0d2a26" stroke="#3f6b62"/><g stroke="#3f6b62">${ln(0, s, W, s)}${ln(0, H - s, W, H - s)}${ln(mid - sh, 0, mid - sh, H)}${ln(mid + sh, 0, mid + sh, H)}${ln(lg, 0, lg, H)}${ln(W - lg, 0, W - lg, H)}${ln(0, H / 2, mid - sh, H / 2)}${ln(mid + sh, H / 2, W, H / 2)}</g><line x1="${mid}" x2="${mid}" y1="-6" y2="${H + 6}" stroke="#cbd5e1" stroke-width="2.5"/>${[...land].sort((a, b) => (a.res === 'win' ? 1 : 0) - (b.res === 'win' ? 1 : 0)).map(dot).join('')}</svg>
<div class="md-legend"><span><i style="background:#cbd5e1;border:0"></i>득점</span><span><b>×</b> 아웃·네트</span><span class="ml-auto">${escapeHtml(kits.A.short)}가 친 셔틀 → · ← ${escapeHtml(kits.B.short)}가 친 셔틀</span></div>`;
}

/** 팀별로 많이 친 샷 다섯 가지 */
export function shotMix(shots, hex, max) {
  const l = Object.entries(shots).filter(([k]) => SHOTS[k]).sort((a, b) => b[1] - a[1]).slice(0, 5); const m = max || Math.max(1, ...l.map((x) => x[1]));
  return l.length ? l.map(([k, v]) => `<div class="md-mix"><span>${SHOTS[k].name}</span><i><em style="width:${(v / m) * 100}%;background:${hex}"></em></i><b>${v}</b></div>`).join('') : '<p class="md-hint">아직 없어요</p>';
}
