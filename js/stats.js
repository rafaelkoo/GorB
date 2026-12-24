// Numbers for the Progress tab, worked out from logged sets: muscles trained, latest PRs, lift balance.
import { EX as FT, MUSCLES } from './ftdata.js';
import { EX } from './exercises.js';
import { e1rm } from './coach.js';

// the muscles shown, by the body-part codes in ftdata's MUSCLES
const GROUPS = [
  ['Chest', '胸', 'pec'], ['Lats', '背闊肌', 'lats'], ['Upper back', '上背', 'rhomb traps'], ['Lower back', '下背', 'erector lowback'],
  ['Front delts', '前三角', 'deltF'], ['Side delts', '中三角', 'deltS'], ['Rear delts', '後三角', 'deltR'], ['Biceps', '二頭', 'biceps'], ['Triceps', '三頭', 'triceps'],
  ['Quads', '大腿前', 'quads'], ['Hamstrings', '大腿後', 'hams'], ['Glutes', '臀', 'glutes'], ['Calves', '小腿', 'calves'], ['Abs', '腹', 'abs obliques']
].map(([en, zh, codes]) => ({ en, zh, codes: codes.split(' ') }));
// your own exercises have a body part but no muscle list
const BY_CAT = { chest: 'pec', back: 'lats', legs: 'quads', shoulders: 'deltS', arms: 'biceps', core: 'abs' };

// sets per muscle after `from` up to `to`: the first muscle listed counts 1, the helpers 0.5
export function muscleSets(rows, from, to) {
  const out = GROUPS.map(g => ({ ...g, sets: 0, last: null }));
  for (const r of rows) {
    if (!(r.reps >= 1) || r.performed_on <= from || r.performed_on > to) continue;
    const ms = FT[r.exercise_id]?.muscles, got = new Map();
    if (ms?.length) ms.forEach((m, i) => (MUSCLES[m]?.[1] || '').split(' ').forEach(c => { const g = out.findIndex(x => x.codes.includes(c)); if (g >= 0) got.set(g, Math.max(got.get(g) || 0, i ? 0.5 : 1)); }));
    else { const g = out.findIndex(x => x.codes.includes(BY_CAT[EX[r.exercise_id]?.cat])); if (g >= 0) got.set(g, 1); }
    got.forEach((v, g) => { out[g].sets += v; if (!out[g].last || r.performed_on > out[g].last) out[g].last = r.performed_on; });
  }
  return out.map(x => ({ ...x, ago: x.last ? Math.round((Date.parse(to) - Date.parse(x.last)) / 864e5) : null })).sort((a, b) => b.sets - a.sets);
}

// every time an exercise beat its earlier heaviest set, newest first
export function recentPrs(sessions) {
  const out = [];
  for (const [id, list] of Object.entries(sessions)) {
    let best = null;
    for (const s of list) { const w = s.sets.filter(x => x.reps >= 1).map(x => x.kg); if (!w.length) continue; const top = Math.max(...w); if (best !== null && best > 0 && top > best) out.push({ id, date: s.date, kg: top, was: best }); best = Math.max(best ?? 0, top); }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.kg - a.kg);
}

// main lifts against common proportions; needs three of them. pct: 100 = level with your middle lift
const RATIO = [[['squat'], 100], [['deadlift', 'sumo_deadlift'], 120], [['bench_press'], 75], [['bb_row', 'pendlay_row', 'tbar_row'], 60], [['ohp'], 45]];
export function balance(sessions, since) {
  const lifts = RATIO.map(([ids, share]) => {
    let best = null;
    for (const id of ids) for (const s of sessions[id] || []) if (s.date >= since) for (const x of s.sets) if (x.kg > 0 && x.reps >= 1 && x.reps <= 12) { const e = e1rm(x.kg, x.reps); if (!best || e > best.e1) best = { id, e1: Math.round(e * 10) / 10 }; }
    return best && { ...best, share, score: best.e1 / share };
  }).filter(Boolean);
  if (lifts.length < 3) return null;
  const s = lifts.map(l => l.score).sort((a, b) => a - b), mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  lifts.forEach(l => { l.pct = Math.round(l.score / mid * 100); });
  const low = [...lifts].sort((a, b) => a.pct - b.pct)[0];
  return { lifts, behind: low.pct < 90 ? { id: low.id, gap: Math.round((mid * low.share - low.e1) / 2.5) * 2.5 } : null };
}
