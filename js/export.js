// Export your own data as CSV files (opens in Excel and Google Sheets).
import * as api from './supa.js';
import { t } from './i18n.js';
import { EX } from './exercises.js';
import { cardioName } from './cardio.js';
import { showError, toast } from './ui.js';

// a cell starting with = + - @ could run as a formula in a spreadsheet, so names get a leading apostrophe
const cell = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (head, rows) => '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const name = id => EX[id]?.en || id, zh = id => EX[id]?.zh || '';

const FILES = {
  workouts: { en: 'Workouts', zh: '訓練', get: async u => {
    const [rows, warm] = await Promise.all([api.liftHistory(u.id), api.warmups(u.id)]);
    const all = [...rows.map(r => [r.performed_on, name(r.exercise_id), zh(r.exercise_id), r.set_no, { fail: 'to failure', drop: 'drop set' }[r.kind] || 'work', +r.weight_kg, r.reps, r.rir ?? '']),
      ...warm.flatMap(w => w.warmups.map((s, i) => [w.performed_on, name(s.e), zh(s.e), i + 1, 'warm-up', +s.kg, s.reps, '']))];
    return toCsv(['date', 'exercise', 'exercise_zh', 'set', 'type', 'kg', 'reps_or_seconds', 'reps_left'], all.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])));
  } },
  cardio: { en: 'Cardio', zh: '有氧', get: async u => toCsv(['date', 'kind', 'minutes'], (await api.cardioLogs(u.id, '2000-01-01')).map(c => [c.performed_on, cardioName(c.kind), c.minutes])) },
  food: { en: 'Food', zh: '飲食', get: async u => toCsv(['date', 'meal', 'food', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g'], (await api.foodEntries(u.id, '2000-01-01')).map(e => [e.day, e.meal, e.name, e.grams == null ? '' : +e.grams, +e.kcal, +e.protein, +e.carbs, +e.fat])) },
  body: { en: 'Body weight and measurements', zh: '體重同尺寸', get: async u => {
    const [w, m] = await Promise.all([api.weights(u.id), api.measures(u.id)]);
    return toCsv(['date', 'what', 'value', 'unit'], [...w.map(x => [x.logged_on, 'body weight', +x.weight_kg, 'kg']), ...m.map(x => [x.logged_on, x.part, +x.cm, 'cm'])].sort((a, b) => a[0].localeCompare(b[0])));
  } }
};

export function exportSheet(user) {
  const box = document.createElement('div');
  box.className = 'sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('Export my data', '匯出我嘅資料'));
  box.innerHTML = `<div class="sheet-in"><div class="ex-head"><h3>${t('Export my data', '匯出我嘅資料')}</h3><button class="ghost x" data-close aria-label="${t('Close', '關閉')}">✕</button></div>
    <p class="muted">${t('CSV files that open in Excel or Google Sheets.', 'CSV 檔，Excel 同 Google Sheets 都開到。')}</p>
    ${Object.entries(FILES).map(([k, f]) => `<button class="ghost" data-file="${k}">${t(f.en, f.zh)}</button>`).join('')}</div>`;
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  box.querySelectorAll('[data-file]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try {
      const text = await FILES[b.dataset.file].get(user), a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = `gym-or-bitch-${b.dataset.file}-${api.ukToday()}.csv`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast(t('Saved to your downloads.', '已下載。'));
    } catch (err) { showError(err); }
    b.disabled = false;
  });
  document.body.append(box);
}
