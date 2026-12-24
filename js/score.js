// Weekly sets per body part against a target (FitTrack's muscle coverage).
import { EX, CATS } from './exercises.js';
import { t } from './i18n.js';

// FitTrack's weekly targets were points (5 per set): chest 75 = 15 sets
export const WEEK_SETS = { chest: 15, back: 15, legs: 15, shoulders: 10, arms: 10, core: 5 };

// sets per body part since weekStart
export function coverage(rows, weekStart) {
  const c = {};
  for (const r of rows) if (r.performed_on >= weekStart && r.reps >= 1) { const cat = EX[r.exercise_id]?.cat; if (cat) c[cat] = (c[cat] || 0) + 1; }
  return c;
}

const CAT_ZH = { chest: '胸', back: '背', legs: '腿', shoulders: '肩', arms: '手臂', core: '核心', other: '其他' };
export const coverageRows = cov => `<div class="cov">${Object.keys(CATS).filter(k => WEEK_SETS[k]).map(k => { const v = cov[k] || 0, goal = WEEK_SETS[k]; return `<div class="cov-row"><span>${t(CATS[k], CAT_ZH[k])}</span>
      <span class="bar ${v >= goal ? 'hit' : ''}" role="img" aria-label="${t(CATS[k], CAT_ZH[k])} ${v}/${goal}"><i style="width:${Math.min(100, Math.round(v / goal * 100))}%"></i></span><b>${v}/${goal}</b></div>`; }).join('')}</div>`;
export function coverageHtml(cov) {
  return `<section class="card"><div class="card-head"><h3>${t('Muscle groups this week', '本週肌群')}</h3><span class="muted small">${t('sets / target', '組數 / 目標')}</span></div>
    ${coverageRows(cov)}</section>`;
}
