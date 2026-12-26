// A line chart you can tap: pick a point and read what it was. Used for lifts, body weight and measurements.
import { esc } from './ui.js';
import { t } from './i18n.js';
import { drawLine, dropOld } from './chartfx.js';
let uid = 0;

// straight-line fit over real dates: { at(day), month: change per 30 days, flat: under 2% over the whole stretch }
// needs four points across three weeks, or a line would say more than the data does
export function fitLine(points) {
  const use = points.filter(p => p.day); if (use.length < 4) return null;
  const x0 = Date.parse(use[0].day), xs = use.map(p => (Date.parse(p.day) - x0) / 864e5), ys = use.map(p => p.v), n = xs.length, span = xs[n - 1];
  if (span < 21) return null;
  const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let xy = 0, xx = 0; xs.forEach((x, i) => { xy += (x - mx) * (ys[i] - my); xx += (x - mx) ** 2; });
  const k = xy / xx, b = my - k * mx;
  return { at: day => b + k * (Date.parse(day) - x0) / 864e5, month: k * 30, flat: Math.abs(k * span) < Math.abs(my) * 0.02 };
}
export const trendText = (fit, fmt) => (!fit ? '' : fit.flat ? t('Trend: level', '趨勢：打平') : t(`Trend: ${fit.month > 0 ? '+' : '−'}${fmt(Math.abs(fit.month))} a month`, `趨勢：每月 ${fit.month > 0 ? '+' : '−'}${fmt(Math.abs(fit.month))}`));

// points: [{ v, label, sub, day }] oldest first; with days the gaps between points are real time · trend: draw the fitted line · goal: a dashed line · fmt(v): the big number
export function lineChart(points, { fmt = v => String(v), goal = null, label = '', trend = false } = {}) {
  if (points.length < 2) return '';
  const vs = points.map(p => p.v), all = goal != null ? [...vs, goal] : vs, lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const L = 44, R = 334, T = 14, B = 142, n = points.length, d0 = Date.parse(points[0].day), dn = Date.parse(points[n - 1].day), x = i => (dn > d0 ? L + (Date.parse(points[i].day) - d0) / (dn - d0) * (R - L) : L + i * (R - L) / (n - 1)), y = v => (hi === lo ? (T + B) / 2 : B - (v - lo) / span * (B - T));
  const round = v => (span < 8 ? +v.toFixed(1) : Math.round(v)).toLocaleString('en-GB');
  const ticks = hi === lo ? [hi] : [hi, (hi + lo) / 2, lo];
  const id = `lc${++uid}`, d = points.map((p, i) => `${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L');
  return `<div class="lc" data-lc='${esc(JSON.stringify(points.map((p, i) => [fmt(p.v), p.label, p.sub || '', +x(i).toFixed(1), +y(p.v).toFixed(1)])))}'>
    <p class="lc-now"><b></b><span class="muted small"></span></p>
    <svg viewBox="0 0 342 168" role="img" aria-label="${esc(`${label} ${fmt(vs[0])} → ${fmt(vs.at(-1))}`)}">
      ${ticks.map(v => `<path class="lc-grid" d="M${L} ${y(v)}H${R}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${round(v)}</text>`).join('')}
      ${goal != null ? `<path class="lc-goal" d="M${L} ${y(goal)}H${R}"/>` : ''}
      ${(() => { const f = trend && fitLine(points); if (!f) return ''; const c = v => Math.max(T - 6, Math.min(B + 6, y(v))); return `<path class="lc-trend ${f.flat ? '' : f.month > 0 ? 'up' : 'down'}" d="M${L} ${c(f.at(points[0].day)).toFixed(1)}L${R} ${c(f.at(points[n - 1].day)).toFixed(1)}"/>`; })()}
      <defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="lc-stop" stop-opacity=".28"/><stop offset="1" class="lc-stop" stop-opacity="0"/></linearGradient><clipPath id="${id}c" class="lc-clip"><rect width="342" height="168"/></clipPath></defs>
      <path class="lc-area" fill="url(#${id}g)" clip-path="url(#${id}c)" d="M${L} ${B + 6}L${d}L${R} ${B + 6}Z"/>
      <path class="lc-line" d="M${d}"/>
      ${n <= 40 ? points.map((p, i) => `<circle class="lc-dot" cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6"/>`).join('') : ''}
      <path class="lc-mark" d=""/><circle class="lc-pick" r="6"/><circle class="lc-tip" r="6" opacity="1" style="opacity:0"/>
      <text x="${L}" y="164">${esc(points[0].label)}</text><text x="${R}" y="164" text-anchor="end">${esc(points.at(-1).label)}</text></svg></div>`;
}

// still: a redraw after saving shows the new number at once, with no replay
export function wireCharts(root, still = false) {
  dropOld();
  root.querySelectorAll('.lc').forEach(box => {
    const pts = JSON.parse(box.dataset.lc), svg = box.querySelector('svg');
    const show = i => {
      const [big, day, sub, x, y] = pts[i];
      box.querySelector('.lc-now b').textContent = big;
      box.querySelector('.lc-now span').textContent = [day, sub].filter(Boolean).join(' · ');
      const c = box.querySelector('.lc-pick'); c.setAttribute('cx', x); c.setAttribute('cy', y);
      box.querySelector('.lc-mark').setAttribute('d', `M${x} 10V146`);
    };
    const at = e => {
      const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * 342;
      show(pts.reduce((b, p, i) => (Math.abs(p[3] - px) < Math.abs(pts[b][3] - px) ? i : b), 0));
    };
    svg.addEventListener('pointerdown', e => { stop(); at(e); });
    svg.addEventListener('pointermove', e => { if (e.buttons) at(e); });
    show(pts.length - 1);
    const stop = still ? () => {} : drawLine(box, pts.map(p => p[3]), show);
  });
}

// the little line in a list row
export function miniLine(values, tone) {
  const v = values.slice(-12); if (v.length < 2) return '<svg class="mini" viewBox="0 0 84 34" aria-hidden="true"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v);
  const y = n => (hi === lo ? 17 : 29 - (n - lo) / (hi - lo) * 24).toFixed(1);
  return `<svg class="mini ${tone}" viewBox="0 0 84 34" aria-hidden="true"><path d="M${v.map((n, i) => `${(4 + i * 76 / (v.length - 1)).toFixed(1)} ${y(n)}`).join('L')}"/><circle cx="80" cy="${y(v.at(-1))}" r="3.5"/></svg>`;
}
