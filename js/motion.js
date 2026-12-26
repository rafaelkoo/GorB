// Micro-interactions (from the component wall): staggered card entrance on each new screen,
// numbers that count up, a springy pop on whatever you just tapped, and buttons that go
// spinner → tick. Screens re-draw with innerHTML, so motion is triggered on purpose here,
// never by CSS transitions alone. Everything is skipped when the phone asks for less motion.
import { playCharts, dropOld } from './chartfx.js';
const OUT = 'cubic-bezier(.16,1,.3,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let entering = false;
// call at the start of every route: the next thing drawn into #app animates in
export function markRoute() { entering = true; }

export function initMotion(app) {
  initTaps();
  new MutationObserver(() => {
    dropOld();
    if (!entering) return;
    entering = false;
    if (calm()) return;
    app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    clearTimeout(app._enterT); app._enterT = setTimeout(() => app.classList.remove('enter'), 1100);
    countUp(app); playCharts(app);
  }).observe(app, { childList: true });
}

// <b data-count="35">35</b> → counts 0 → 35 (keeps any text after the number in data-suffix)
export function countUp(root) {
  if (calm()) return;
  root.querySelectorAll('[data-count]').forEach((el, i) => {
    const to = +el.dataset.count; if (!Number.isFinite(to) || to === 0) return;
    const dec = (String(el.dataset.count).split('.')[1] || '').length, suf = el.dataset.suffix || '';
    const fmt = v => v.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
    const dur = 700 + Math.min(500, Math.log10(Math.abs(to) + 1) * 180), t0 = performance.now() + i * 40;
    el.textContent = fmt(0);
    const step = now => {
      const p = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(to * e);
      if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(to);
    };
    requestAnimationFrame(step);
  });
}

// springy press-and-release on one element
export function pop(el, big = 1.12) {
  if (!el || calm() || !el.animate) return;
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.9)', offset: .25 }, { transform: `scale(${big})`, offset: .6 }, { transform: 'scale(1)' }],
    { duration: 480, easing: 'ease-out' });
}
// after a redraw: pop the element that now matches the selector
export function popAfter(sel, big) { requestAnimationFrame(() => pop(document.querySelector(sel), big)); }

// slide a sheet up from the bottom
export function sheetIn(el) {
  if (!el || calm() || !el.animate) return;
  el.animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: OUT });
}

// button states: loading (spinner) → done (tick + label) → back
export function btnLoading(btn) {
  if (!btn) return;
  btn._label = btn._label ?? btn.innerHTML;
  btn.disabled = true; btn.classList.add('is-loading'); btn.classList.remove('is-done');
  btn.innerHTML = `<span class="spin" aria-hidden="true"></span><span class="sr">${btn.textContent}</span>`;
}
export function btnDone(btn, label) {
  if (!btn) return Promise.resolve();
  btn.classList.remove('is-loading'); btn.classList.add('is-done');
  btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg><span>${label}</span>`;
  return new Promise(r => setTimeout(r, calm() ? 0 : 650));
}
export function btnReset(btn) {
  if (!btn || btn._label == null) return;
  btn.classList.remove('is-loading', 'is-done'); btn.disabled = false; btn.innerHTML = btn._label; btn._label = null;
}

// The highlight behind the chosen item is its ::before, so it can glide from the old place to the new one even
// though both bars are redrawn from scratch.
function glide(el, from, ms) {
  const to = el.getBoundingClientRect(), dx = from.left - to.left;
  if (!to.width || Math.abs(dx) < 2) return false;
  const s = from.width / to.width, far = 1 + Math.min(.35, Math.abs(dx) / 700);   // stretches a little on the way, like a drop
  el.animate([{ transform: `translateX(${dx}px) scaleX(${s})` }, { transform: `translateX(${dx * .35}px) scale(${far}, .9)`, offset: .4 }, { transform: 'none' }], { duration: ms, easing: OUT, pseudoElement: '::before' });
  return true;
}
const hop = el => el.animate([{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.14)', offset: .4 }, { transform: 'translateY(1px) scale(.97)', offset: .75 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
// bottom bar: the orange drop slides to the new page and its icon hops
export function dockSlide(bar, was) {
  const on = bar.querySelector('a.on .ti'); if (!on || !was?.width || calm() || !on.animate) return;
  if (glide(on, was, 460)) hop(on.querySelector('svg'));
}
function initTaps() {
  document.addEventListener('click', e => {
    if (calm() || !Element.prototype.animate) return;
    const dock = e.target.closest?.('#tabs a.on .ti, #tabs a.on'); if (dock) { hop(dock.closest('a').querySelector('svg')); return; }   // already here
    // two- to four-way switches: wait for the redraw, then slide the raised part across
    const item = e.target.closest?.('.seg > *'), old = item?.parentElement.querySelector('.on'); if (!item || !old || old === item) return;
    const from = old.getBoundingClientRect(), name = item.textContent, t0 = performance.now();
    const look = now => { const on = [...document.querySelectorAll('.seg > .on')].find(x => x.textContent === name); if (on && glide(on, from, 380)) return; if (now - t0 < 900) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, true);
}
