// A line chart you can tap: pick a point and read what it was. Used for lifts, body weight and measurements.
import { esc } from './ui.js';

// points: [{ v, label, sub }] oldest first · goal: a dashed line · fmt(v): the big number
export function lineChart(points, { fmt = v => String(v), goal = null, label = '' } = {}) {
  if (points.length < 2) return '';
  const vs = points.map(p => p.v), all = goal != null ? [...vs, goal] : vs, lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const L = 44, R = 334, T = 14, B = 142, n = points.length, x = i => L + i * (R - L) / (n - 1), y = v => (hi === lo ? (T + B) / 2 : B - (v - lo) / span * (B - T));
  const round = v => (span < 8 ? +v.toFixed(1) : Math.round(v)).toLocaleString('en-GB');
  const ticks = hi === lo ? [hi] : [hi, (hi + lo) / 2, lo];
  return `<div class="lc" data-lc='${esc(JSON.stringify(points.map((p, i) => [fmt(p.v), p.label, p.sub || '', +x(i).toFixed(1), +y(p.v).toFixed(1)])))}'>
    <p class="lc-now"><b></b><span class="muted small"></span></p>
    <svg viewBox="0 0 342 168" role="img" aria-label="${esc(`${label} ${fmt(vs[0])} → ${fmt(vs.at(-1))}`)}">
      ${ticks.map(v => `<path class="lc-grid" d="M${L} ${y(v)}H${R}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${round(v)}</text>`).join('')}
      ${goal != null ? `<path class="lc-goal" d="M${L} ${y(goal)}H${R}"/>` : ''}
      <path class="lc-line" d="M${points.map((p, i) => `${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}"/>
      ${n <= 40 ? points.map((p, i) => `<circle class="lc-dot" cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6"/>`).join('') : ''}
      <path class="lc-mark" d=""/><circle class="lc-pick" r="6"/>
      <text x="${L}" y="164">${esc(points[0].label)}</text><text x="${R}" y="164" text-anchor="end">${esc(points.at(-1).label)}</text></svg></div>`;
}

export function wireCharts(root) {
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
    svg.addEventListener('pointerdown', at);
    svg.addEventListener('pointermove', e => { if (e.buttons) at(e); });
    show(pts.length - 1);
  });
}

// the little line in a list row
export function miniLine(values, tone) {
  const v = values.slice(-12); if (v.length < 2) return '<svg class="mini" viewBox="0 0 84 34" aria-hidden="true"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v);
  return `<svg class="mini ${tone}" viewBox="0 0 84 34" aria-hidden="true"><path d="M${v.map((n, i) => `${(4 + i * 76 / (v.length - 1)).toFixed(1)} ${(hi === lo ? 17 : 29 - (n - lo) / (hi - lo) * 24).toFixed(1)}`).join('L')}"/></svg>`;
}
