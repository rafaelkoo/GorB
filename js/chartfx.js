// Graphs draw themselves when a page opens or the app is refreshed, and only once you can see them.
// Built on paused animations and a frame loop, so if anything here fails the finished graph is simply there.
// Skipped entirely when the phone asks for less motion.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPRING = 'cubic-bezier(.34,1.56,.64,1)', OUT = 'cubic-bezier(.22,1,.36,1)';

// run go() the first time el is on screen (a folded card counts as off screen until it is opened)
function whenSeen(el, go) {
  if (!('IntersectionObserver' in window)) return go();
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { threshold: .25 });
  io.observe(el);
}
// waiting at its first frame until play()
const hold = (el, frames, opt) => { const a = el.animate(frames, { fill: 'backwards', ...opt }); a.pause(); return a; };
const group = (box, list) => { if (list.length) whenSeen(box, () => list.forEach(a => a.play())); };

const riseUp = [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], fade = [{ opacity: 0 }, { opacity: 1 }], popIn = [{ transform: 'scale(0)' }, { transform: 'scale(1)' }];
export function playCharts(root) {
  if (calm() || !Element.prototype.animate) return;
  // little lines: each one draws, then its end point lands
  root.querySelectorAll('.mini').forEach((svg, i) => {
    const p = svg.querySelector('path'), c = svg.querySelector('circle'); if (!p) return;
    p.setAttribute('pathLength', '1'); const delay = 120 + (i % 8) * 70;
    group(svg, [hold(p, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 750, delay, easing: OUT }), ...(c ? [hold(c, popIn, { duration: 350, delay: delay + 600, easing: SPRING })] : [])]);
  });
  // bars spring up one after another, then their numbers
  root.querySelectorAll('.food-week, .wkbars').forEach(box => group(box, [...box.children].flatMap((col, i) => {
    const bar = col.querySelector('i'), n = col.querySelector('b'); if (bar) bar.style.transformOrigin = 'bottom';
    return [...(bar ? [hold(bar, riseUp, { duration: 650, delay: 100 + i * 55, easing: SPRING })] : []), ...(n ? [hold(n, fade, { duration: 250, delay: 420 + i * 55 })] : [])];
  })));
  // training days land in date order
  root.querySelectorAll('.cal').forEach(box => group(box, [...box.querySelectorAll('button')].map((b, i) => hold(b, popIn, { duration: 420, delay: 80 + i * 45, easing: SPRING }))));
}

// The big line chart: a glowing point runs along the line and the number on top reads out each real value
// it passes, ending on the latest. Touching the chart stops the show at once. show(i) picks a point.
export function drawLine(box, xs, show) {
  const svg = box.querySelector('svg'), line = svg.querySelector('.lc-line');
  if (calm() || !line?.getTotalLength) return () => {};
  const clip = svg.querySelector('.lc-clip rect'), tip = svg.querySelector('.lc-tip'), dots = [...svg.querySelectorAll('.lc-dot')], extras = svg.querySelectorAll('.lc-trend, .lc-goal, .lc-pick, .lc-mark');
  const W = +clip.getAttribute('width'); let raf = 0, over = false, at = -1;
  const len = line.getTotalLength(), dur = 1150;
  const end = () => { if (over) return; over = true; cancelAnimationFrame(raf); line.style.strokeDasharray = line.style.strokeDashoffset = ''; clip.setAttribute('width', W); tip.style.opacity = 0; dots.forEach(d => { d.style.opacity = ''; }); extras.forEach(x => { x.style.opacity = ''; }); show(xs.length - 1); };
  const paint = p => {
    const pt = line.getPointAtLength(len * p);
    line.style.strokeDashoffset = len * (1 - p); clip.setAttribute('width', Math.max(0, pt.x)); tip.setAttribute('cx', pt.x); tip.setAttribute('cy', pt.y);
    let i = 0; while (i < xs.length - 1 && xs[i + 1] <= pt.x + .5) i++;
    if (i !== at) { at = i; show(i); dots.forEach((d, n) => { if (n <= i && d.style.opacity === '0') { d.style.opacity = ''; d.animate([{ r: 6 }, { r: 2.6 }], { duration: 300 }); } }); }
  };
  line.style.strokeDasharray = `${len} ${len}`; dots.forEach(d => { d.style.opacity = 0; }); extras.forEach(x => { x.style.opacity = 0; }); paint(0);
  whenSeen(svg, () => {
    if (over) return; tip.style.opacity = 1; let t0 = 0;
    const step = now => { t0 ||= now; const p = Math.min(1, (now - t0) / dur), e = p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2; paint(e); if (p < 1) raf = requestAnimationFrame(step); else { end(); extras.forEach(x => x.animate(fade, { duration: 350 })); svg.querySelector('.lc-pick').animate([{ r: 14, opacity: .3 }, { r: 6, opacity: 1 }], { duration: 450, easing: OUT }); } };
    raf = requestAnimationFrame(step);
  });
  return end;
}
