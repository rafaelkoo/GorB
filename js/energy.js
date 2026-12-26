// How much to eat a day. One place, so Food, Me and Progress always show the same number.
//   what your body uses at rest (Mifflin–St Jeor) × how active ordinary days are
//   + what the gym really adds, spread over the week
//   − or + a daily amount for the goal, never faster than is sensible
// It is a starting estimate: formulas can easily be 10% out for one person.
export const PLAN = {   // used when there is no goal weight; protein is per kg
  lose_weight: { kcal: -500, protein: 1.8 }, build_muscle: { kcal: 300, protein: 2.0 }, recomp: { kcal: -250, protein: 2.0 },
  strength: { kcal: 200, protein: 1.8 }, endurance: { kcal: 0, protein: 1.4 }, wellness: { kcal: 0, protein: 1.2 }
};
// ordinary days WITHOUT the gym, which is counted on its own. 1.35 is the middle, used until you answer.
export const LIFE = { sit: 1.2, feet: 1.35, labour: 1.55 };
// Weights cost about 3.5 (steady sets) to 6 (all out) times resting energy in the Compendium of Physical
// Activities; 4.5, less the 1 you would have used anyway.
const GYM_NET = 3.5, KG = 7700, MAX_CUT = 600, MAX_GAIN = 350;
const round10 = n => Math.round(n / 10) * 10, gap = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const bmiOf = (kg, cm) => kg / (cm / 100) ** 2;

// gym days a week: what you did over the last 4 weeks. Not two weeks of history yet: your weekly target.
export function gymDays(dates, target, today) {
  const ds = [...new Set(dates)].filter(d => d <= today).sort(), since = ds.length ? gap(ds[0], today) + 1 : 0;
  if (since < 14) return { n: Math.min(7, target || 0), from: 'target' };
  const span = Math.min(28, since), n = ds.filter(d => gap(d, today) < span).length;
  return { n: Math.min(7, Math.round(n / span * 70) / 10), from: 'real' };
}

// the daily amount above or below what you use. Negative means eat less.
export function goalStep({ cur, goal, date, maint, height, goalId }, today) {
  const under = kg => height && bmiOf(kg, height) < 18.5;
  if (goal && Math.abs(goal - cur) >= 0.5) {
    const lose = goal < cur; if (lose && under(goal)) return { delta: 0, why: 'low' };
    const cap = lose ? Math.min(MAX_CUT, maint * 0.25) : MAX_GAIN, days = date ? gap(today, date) : 0;
    const need = days > 0 ? Math.abs(goal - cur) * KG / days : lose ? 500 : 250, step = Math.min(need, cap);
    return { delta: lose ? -step : step, why: lose ? 'lose' : 'gain', tooFast: days > 0 && need > cap * 1.05, needWeek: need * 7 / KG };
  }
  if (goal) return { delta: 0, why: 'there' };
  const d = PLAN[goalId]?.kcal ?? 0; if (d < 0 && under(cur)) return { delta: 0, why: 'low' };
  return { delta: d < 0 ? -Math.min(-d, maint * 0.25) : d, why: PLAN[goalId] ? 'plan' : 'none' };
}

// b = body profile, w = latest weight, s = food settings, gym = gymDays(). null when something needed is missing or under 18.
export function energy(b, w, s, gym, today) {
  if (!w || !b?.height_cm || !b?.age || b.age < 18) return null;
  const h = +b.height_cm, rest = 10 * w + 6.25 * h - 5 * b.age + (b.sex === 'female' ? -161 : 5), mins = s?.gym_minutes || 60;
  // each line is rounded first, so the sums on screen add up
  const life = round10(rest * (LIFE[s?.activity] || LIFE.feet)), gymDay = round10(gym.n * GYM_NET * w * mins / 60 / 7), maint = life + gymDay, goal = b.goal_weight_kg != null ? +b.goal_weight_kg : null;
  const g = goalStep({ cur: w, goal, date: b.goal_date, maint, height: h, goalId: b.goal_id }, today), low = b.sex === 'female' ? 1200 : 1500;
  const step = round10(g.delta), floor = maint + step < low, eat = floor ? low : maint + step, real = floor ? Math.min(0, eat - maint) : step;
  const weeks = ['lose', 'gain'].includes(g.why) && Math.abs(real) > 20 ? Math.abs(goal - w) * KG / Math.abs(real) / 7 : null;
  return { rest: round10(rest), life, gymDay, maint, delta: real, eat, floor, why: g.why, tooFast: !!g.tooFast, needWeek: g.needWeek, perWeek: real * 7 / KG, weeks,
    eta: weeks ? new Date(Date.parse(today) + weeks * 7 * 864e5).toISOString().slice(0, 10) : null, gym, mins, asked: !!s?.activity, goal, weight: w };
}

// Is this goal sensible, and when would you get there? Works without height and age too, on typical numbers.
export function forecast(b, w, s, gym, today) {
  const goal = b?.goal_weight_kg != null ? +b.goal_weight_kg : null; if (!w || !goal) return null;
  if (b.age != null && b.age < 18) return { why: 'minor' };
  const e = energy(b, w, s, gym, today), h = b.height_cm ? +b.height_cm : null, g = goalStep({ cur: w, goal, date: b.goal_date, maint: 2400, height: h, goalId: b.goal_id }, today);
  const why = e?.why ?? g.why, day = e ? e.delta : g.delta; if (!['lose', 'gain'].includes(why)) return { why };
  if (Math.abs(day) < 20) return { why, stuck: true };   // already at the lowest sensible intake
  const at = kg => { const wk = Math.abs(kg - w) * KG / Math.abs(day) / 7; return { weeks: wk, date: new Date(Date.parse(today) + Math.ceil(wk * 7) * 864e5).toISOString().slice(0, 10) }; };
  const dir = goal < w ? -1 : 1, end = at(goal), past = !!b.goal_date && b.goal_date <= today;
  // next stop: the next round 5 kg on the way, when the whole way is long
  let next = null; if (Math.abs(goal - w) > 6) { let n = dir < 0 ? Math.ceil(w / 5) * 5 - 5 : Math.floor(w / 5) * 5 + 5; if (Math.abs(n - w) < 1) n += dir * 5; next = { kg: n, left: Math.round(Math.abs(n - w) * 10) / 10, from: n - dir * 5, ...at(n) }; }
  return { why, tooFast: e ? e.tooFast : !!g.tooFast, past, needWeek: e ? e.needWeek : g.needWeek, perWeek: day * 7 / KG, weeks: end.weeks, date: end.date, next, rough: !e };
}
