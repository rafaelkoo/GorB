// How an exercise is going, from its sessions (bySession output). Plain arithmetic, no guessing.
import { EX, isTimed, isClimb } from './exercises.js';
import { e1rm } from './coach.js';
import { t } from './i18n.js';

const real = s => s.sets.filter(x => x.reps >= 1);
// the one number that stands for a session: est. 1RM; reps for bodyweight; seconds for holds; grade for climbs
export function measureOf(id, sessions) {
  if (isClimb(id)) return { key: 'grade', of: s => Math.max(0, ...real(s).map(x => x.kg)) };
  const weighted = sessions.some(s => s.sets.some(x => x.kg > 0));
  if (isTimed(id)) return { key: 'secs', of: s => Math.max(0, ...real(s).map(x => x.reps)) };
  if (!weighted) return { key: 'reps', of: s => Math.max(0, ...real(s).map(x => x.reps)) };
  return { key: 'e1', of: s => Math.round(Math.max(0, ...real(s).map(x => e1rm(x.kg, x.reps))) * 10) / 10 };
}
// best of the last three sessions against the three before: over 1% up or down counts as a change
export function trendOf(id, sessions) {
  const m = measureOf(id, sessions), vs = sessions.filter(s => real(s).length).map(m.of);
  if (vs.length < 4) return { state: 'new', values: vs, label: t('Just started', '啱開始') };
  const now = Math.max(...vs.slice(-3)), before = Math.max(...vs.slice(-6, -3)), d = before ? now / before - 1 : 0;
  const state = d > 0.01 ? 'up' : d < -0.01 ? 'down' : 'flat';
  return { state, values: vs, label: { up: t('Improving', '進步緊'), flat: t('Stalled', '停咗'), down: t('Dropping', '跌緊') }[state] };
}
// kilos moved in a session (holds and climbs don't count)
export const volumeOf = (id, sets) => (isTimed(id) || isClimb(id) ? 0 : sets.reduce((a, x) => a + x.kg * x.reps, 0));
// 20 kg bar: what goes on each side, or '' when it can't be made with normal plates
export function platesFor(id, kg) {
  if (EX[id]?.equip !== 'Barbell' || id.startsWith('ez_') || id === 'landmine_rotation' || !(kg >= 20)) return '';
  let side = (kg - 20) / 2; const out = [];
  if (!side) return t('Just the bar', '淨係空槓');
  for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (side >= p - 1e-6) { out.push(p); side -= p; }
  return side > 0.01 ? '' : out.join(' + ') + ' kg';
}
