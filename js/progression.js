// How the next weight is worked out, per exercise, plus easy weeks. The rules live in the plan
// (plan.rules, plan.easy, plan.fill), so they follow you to any phone.
import * as api from './supa.js';
import { t } from './i18n.js';
import { esc, showError } from './ui.js';
import { isTimed, isClimb, EX } from './exercises.js';
import { increment } from './coach.js';

// auto is the app's own coach (reps, then weight, with plateaus and breaks handled)
export const RULES = {
  auto: ['Automatic', '自動', 'Reps first, then weight. Steps back when you’re stuck.', '先加次數，再加重。停滯就退一步。'],
  linear: ['Add weight', '每次加重', 'Same reps every time; more weight whenever you get them all.', '次數不變，做齊就加重。'],
  volume: ['Reps, sets, weight', '次數、組數、重量', 'Top of the reps, then an extra set, then more weight.', '做到最高次數就加一組，組數夠先加重。'],
  amrap: ['Last set all out', '最後一組做盡', 'Your last set decides whether the weight goes up.', '睇最後一組做到幾多下，決定加唔加重。'],
  manual: ['I’ll choose', '自己揀', 'No suggestions for this one.', '呢個動作唔使建議。']
};
export const ruleName = r => t(...RULES[RULES[r?.k] ? r.k : 'auto']);
export const canRule = id => !isTimed(id) && !isClimb(id) && EX[id]?.equip !== undefined;

export function ruleSheet(user, id, name, plan, range, onSave) {
  const box = document.createElement('div'); box.className = 'sheet';
  const cur = plan.rules?.[id] || {}, r = { k: cur.k || 'auto', lo: cur.lo || range[0] || 8, hi: cur.hi || range[1] || 12, step: cur.step || increment(id) || 2.5, fails: cur.fails || 2 };
  const own = { range: !!cur.lo };   // only store a rep range you changed, otherwise the plan's keeps applying
  const step = (key, label, val, unit = '') => `<div class="rule-row"><span>${label}</span><div class="stepper"><button type="button" class="ghost" data-s="${key}" data-v="-1" aria-label="${label} −">−</button><span><b>${val}</b>${unit ? `<small>${unit}</small>` : ''}</span><button type="button" class="ghost" data-s="${key}" data-v="1" aria-label="${label} +">+</button></div></div>`;
  const STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10];
  const draw = () => {
    const y = box.querySelector('.sheet-in')?.scrollTop || 0;
    box.innerHTML = `<div class="sheet-in tall" role="dialog" aria-label="${t('How the next weight is worked out', '下次重量點計')}"><div class="ex-head"><div><h3>${t('How the next weight is worked out', '下次重量點計')}</h3><span class="muted small">${esc(name)}</span></div><button class="ghost x" data-close aria-label="${t('Close', '關閉')}">✕</button></div>
      <div class="kinds one">${Object.entries(RULES).map(([k, x]) => `<button data-k="${k}" class="${r.k === k ? 'on' : ''}" aria-pressed="${r.k === k}"><b>${t(x[0], x[1])}</b><small>${t(x[2], x[3])}</small></button>`).join('')}</div>
      ${r.k === 'manual' ? '' : `<div>${r.k === 'linear' ? step('lo', t('Reps', '次數'), r.lo) : step('lo', t('Fewest reps', '最少次數'), r.lo) + step('hi', t('Most reps', '最多次數'), r.hi)}
        ${step('step', t('Each jump', '每次加幾多'), r.step, 'kg')}
        ${r.k === 'auto' ? '' : step('fails', t('Lighter after missing', '連續幾多次做唔夠就減輕'), r.fails, t('times', '次'))}</div>`}
      <button id="saveRule">${t('Save', '儲存')}</button></div>`;
    box.querySelector('.sheet-in').scrollTop = y;
    box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { r.k = b.dataset.k; draw(); });
    box.querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
      const k = b.dataset.s, v = +b.dataset.v;
      if (k === 'step') { const i = STEPS.reduce((m, s, j) => (Math.abs(s - r.step) < Math.abs(STEPS[m] - r.step) ? j : m), 0); r.step = STEPS[Math.max(0, Math.min(STEPS.length - 1, i + v))]; }
      if (k === 'fails') r.fails = Math.max(1, Math.min(4, r.fails + v));
      if (k === 'lo') { r.lo = Math.max(1, Math.min(49, r.lo + v)); if (r.hi <= r.lo) r.hi = r.lo + 1; own.range = true; }
      if (k === 'hi') { r.hi = Math.max(r.lo + 1, Math.min(50, r.hi + v)); own.range = true; }
      draw();
    });
    box.querySelector('#saveRule').onclick = async e => {
      e.currentTarget.disabled = true;
      const out = { k: r.k, ...(own.range || r.k === 'linear' ? { lo: r.lo, hi: Math.max(r.hi, r.lo + 1) } : {}), ...(r.step !== increment(id) ? { step: r.step } : {}), ...(r.k !== 'auto' && r.fails !== 2 ? { fails: r.fails } : {}) };
      const before = plan.rules; plan.rules = { ...(plan.rules || {}) };
      if (out.k === 'auto' && Object.keys(out).length === 1) delete plan.rules[id]; else plan.rules[id] = out;
      try { await api.savePlan(user.id, plan); box.remove(); onSave?.(); } catch (err) { plan.rules = before; box.remove(); showError(err); }
    };
  };
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  draw(); document.body.append(box);
}

// on the Workout days page: easy weeks and whether the Log page fills the suggestion in by itself
export function progressionCardHtml(plan) {
  const e = plan.easy?.every || 0;
  return `<section class="card" id="progCard"><h3>${t('Progression', '進階設定')}</h3>
    <div class="setting col"><span>${t('Easy week', '減量週')}<small class="muted">${t('Half the sets and 10% lighter, so you recover. It doesn’t count for the next weight.', '組數減半、重量減一成，等身體恢復。嗰個星期唔會影響下次重量。')}</small></span>
      <div class="chips wrap">${[0, 4, 6, 8].map(n => `<button data-easy="${n}" class="${e === n ? 'on' : ''}" aria-pressed="${e === n}">${n ? t(`Every ${n} weeks`, `每 ${n} 個星期`) : t('Never', '唔要')}</button>`).join('')}</div></div>
    <label class="switch"><input type="checkbox" id="fillNext" ${plan.fill ? 'checked' : ''}><span>${t('Fill in the next weight for me', '自動填下次重量')}<small class="muted">${t('Off: you see last time’s numbers and tap Use.', '關：填上次嘅數字，自己撳「套用」。')}</small></span></label></section>`;
}
export function wireProgressionCard(el, plan, save, redraw, monday) {
  el.querySelectorAll('[data-easy]').forEach(b => b.onclick = () => { const n = +b.dataset.easy; if (n) plan.easy = { every: n, since: monday }; else delete plan.easy; save(); redraw(); });
  el.querySelector('#fillNext').onchange = e => { if (e.target.checked) plan.fill = true; else delete plan.fill; save(); };
}
