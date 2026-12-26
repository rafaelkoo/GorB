// FitTrack's coaching rules (plain rules, no AI), ported to Gym or Bitch data:
// - next load: double progression in the plan's reps (hit every rep → add weight; miss twice → drop ~10%)
// - target pace: est. 1RM trend vs the pace the deadline needs
// - body weight: trend vs the pace the goal date needs, as a daily calorie figure
// Left out from FitTrack: the "weekly strength plan" guard for isolation lifts (no strength plan here).
import { goalStep } from './energy.js';
import { EX } from './exercises.js';
import { MORE_COMPOUND } from './moreex.js';

export const e1rm = (w, r) => (r <= 1 ? w : w * (1 + r / 30));   // Epley
const DAY = 864e5;
const days = (a, b) => (new Date(b) - new Date(a)) / DAY;
const roundTo = (v, step) => (step ? Math.round(v / step) * step : Math.round(v));
const COMPOUND = new Set('squat deadlift sumo_deadlift rdl good_morning bench_press close_grip_bench decline_bench inc_db inc_mach db_press ohp arnold_press dip chest_dip pullup lat_pd vbar_pd sit_row db_row tbar_row chest_supported_row meadows_row cable_row_wide leg_press hack_squat goblet_squat lunge bulgarian step_up hip_thrust pushup'.split(' ').concat(MORE_COMPOUND));
export const isCompound = id => COMPOUND.has(id);

// smallest sensible jump for this exercise
export function increment(id) {
  const e = EX[id]; if (!e) return 2.5;
  if (e.equip === 'Bodyweight') return 0;
  if (e.equip === 'Dumbbell') return 2;
  if (e.equip === 'Barbell' && (e.cat === 'legs' || id === 'deadlift' || id === 'sumo_deadlift' || id === 'rdl')) return 5;
  return 2.5;
}

// sessions for one exercise from bySession() output, with FitTrack's "working weight" (most-used weight, ties → heavier)
export function coachSessions(list, skipDate) {
  return (list || []).filter(s => s.date !== skipDate).map(s => {
    const ds = s.sets.filter(x => x.reps > 0 && x.kind !== 'drop');   // a drop set is meant to be lighter if (!ds.length) return null;
    const cnt = {}; ds.forEach(x => { cnt[x.kg] = (cnt[x.kg] || 0) + 1; });
    const top = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || b - a)[0];
    return { date: s.date, sets: ds, top, e1: Math.max(...ds.map(x => e1rm(x.kg, x.reps))), atTop: ds.filter(x => x.kg === top) };
  }).filter(Boolean);
}

// what to lift next time. lo–hi = the plan's reps (one number in this app's plan, so lo = hi)
// twice: add weight only after hitting the top of the range two sessions running (fat loss / endurance)
export function nextLoad(id, list, today, lo = null, hi = lo, { twice = false, step = null } = {}) {
  const ses = coachSessions(list, today), inc = increment(id) && (step || increment(id));
  if (!ses.length) return null;
  // no rep range given (not in your plan): work one out from your own recent sets. Your usual reps at
  // your working weight; beat them by 2 before the weight goes up, then start again 1 below usual.
  if (lo == null) {
    const rs = ses.slice(-3).map(s => Math.min(...s.atTop.map(x => x.reps))).sort((a, b) => a - b);
    const usual = rs[Math.floor(rs.length / 2)] || 10;
    lo = Math.max(1, usual - 1); hi = usual + 2;
  }
  // a single rep number (e.g. 10): use 8–10, so adding weight always comes with fewer reps
  else if (hi == null || lo >= hi) { hi = hi ?? lo; lo = Math.max(1, hi - 2); }
  const last = ses[ses.length - 1], prev = ses[ses.length - 2];
  const off = days(last.date, today), wks = Math.floor(off / 7);
  const minR = s => Math.min(...s.atTop.map(x => x.reps));
  const r0 = minR(last), rng = lo === hi ? `${hi}` : `${lo}–${hi}`;
  if (inc === 0) { // bodyweight: progress reps
    if (off >= 21) return { kg: 0, reps: lo, kind: 'same', zh: `隔咗 ${wks} 星期冇練，先做返每組 ${lo} 次`, en: `${wks} weeks off; start back at ${lo} reps a set` };
    return r0 >= lo ? { kg: 0, reps: r0 + 1, kind: 'up', zh: '上次全部做足，下次每組加 1 次', en: 'You hit every rep last time; add one rep per set' }
      : { kg: 0, reps: lo, kind: 'same', zh: `上次未做足，下次再挑戰每組 ${lo} 次`, en: `Missed some reps; aim for ${lo} per set again` };
  }
  if (off >= 42) {
    const kg = Math.max(inc, roundTo(last.top * 0.9, inc));
    if (kg >= last.top) return { kg: last.top, reps: lo, kind: 'same', zh: `隔咗 ${wks} 星期冇練。重量太輕減唔到一級，維持 ${last.top} kg，做得順先再加`, en: `${wks} weeks off. Too light to drop a step, so repeat ${last.top} kg until it feels smooth` };
    return { kg, reps: lo, kind: 'down', zh: `隔咗 ${wks} 星期冇練，由 ${kg} kg（約上次嘅 9 成）重新起步，做得順再加`, en: `${wks} weeks off; restart at ${kg} kg (about 90%) and build back up` };
  }
  if (off >= 21) return { kg: last.top, reps: lo, kind: 'same', zh: `隔咗 ${wks} 星期冇練，先維持上次嘅 ${last.top} kg，唔好即刻加`, en: `${wks} weeks off; repeat ${last.top} kg before adding weight` };
  // plateau. After a lighter "step back" session that went well, go straight back to the old weight.
  const recent = ses.slice(-6, -1), peak = recent.length ? Math.max(...recent.map(s => s.top)) : 0;
  if (peak > last.top && last.top <= peak * 0.92 && r0 >= hi && recent.slice(-1)[0]?.top === peak) {
    return { kg: peak, reps: lo, kind: 'up', plateau: true, zh: `退一步做得好！今次返去 ${peak} kg，目標每組 ${lo} 次以上，通常會突破平台期`, en: `Good step back. Now return to ${peak} kg and aim for ${lo}+ reps: this usually breaks the plateau` };
  }
  // the same weight 3 sessions running with no more reps, and not at the top of the range yet
  const last3 = ses.slice(-3);
  if (last3.length === 3 && last3.every(s => s.top === last.top) && minR(last3[2]) <= minR(last3[0]) && r0 < hi && r0 >= Math.max(1, lo - 2)) {
    const stepBack = recent.some(s => s.top < last.top * 0.95);   // already tried a step back recently
    if (stepBack) return { kg: last.top, reps: lo, kind: 'same', plateau: true,
      zh: `${last.top} kg 停咗一段時間（平台期），退一步都未過到。試吓換個相近動作 2–3 星期（例如槓鈴轉啞鈴），或者改用另一個次數範圍，再返嚟`,
      en: `Stuck at ${last.top} kg for a while (plateau), even after a step back. Swap to a similar exercise for 2–3 weeks (e.g. barbell → dumbbell) or another rep range, then come back` };
    const kg = Math.min(roundTo(last.top - inc, inc), roundTo(last.top * 0.9, inc));
    if (kg > 0) return { kg, reps: hi, kind: 'down', plateau: true,
      zh: `${last.top} kg 連續 3 次都停喺 ${r0} 次左右，係平台期。今次退一步：${kg} kg 做足 ${hi} 次，下次返去 ${last.top} kg`,
      en: `Stuck at about ${r0} reps on ${last.top} kg three times: a plateau. Step back this time: ${kg} kg for ${hi}, then return to ${last.top} kg` };
  }
  // moved to a lower rep range: convert through est. 1RM, leaving ~2 reps in the tank
  if (r0 > hi + 1 && lo < r0) {
    const e1 = e1rm(last.top, r0), cap = Math.max(roundTo(last.top + inc, inc), Math.floor(last.top * 1.1 / inc) * inc);
    // never more than about 10% (or one step) in one go, however many reps you did
    const kg = Math.min(cap, Math.max(roundTo(last.top + inc, inc), Math.floor(e1 / (1 + (lo + 2) / 30) / inc) * inc));
    return { kg, reps: lo, kind: 'up', zh: `你上次 ${last.top} kg 做到 ${r0} 次，高過而家嘅範圍（${rng}）。按估算 1RM 換算，${lo} 次應該做 ${kg} kg`, en: `Last time ${last.top} kg for ${r0} reps is above your ${rng} range. Converted via est. 1RM: ${kg} kg for ${lo}` };
  }
  if (r0 >= hi && twice && !(prev && prev.top === last.top && minR(prev) >= hi)) {
    return { kg: last.top, reps: hi, kind: 'same', zh: `做到 ${hi} 次喇！減脂／耐力期間要連續兩次做到先加重，下次再喺 ${last.top} kg 做 ${hi} 次`, en: `You hit ${hi}! While cutting (or for endurance), add weight after hitting it twice in a row: ${last.top} kg for ${hi} again` };
  }
  if (r0 >= hi) {
    const up = roundTo(last.top + inc, inc), jump = (up - last.top) / last.top;
    const room = isCompound(id) ? 2 : 3;
    if (jump > 0.10 && r0 < hi + room) {
      return { kg: last.top, reps: r0 + 1, kind: 'up', zh: `加到 ${up} kg 會跳 ${Math.round(jump * 100)}%，太多。先喺 ${last.top} kg 每組做 ${r0 + 1} 次，做到 ${hi + room} 次就加重`, en: `Going to ${up} kg is a ${Math.round(jump * 100)}% jump. Do ${r0 + 1} reps a set at ${last.top} kg first; at ${hi + room} reps, add weight` };
    }
    return { kg: up, reps: lo, kind: 'up', zh: `上次 ${last.top} kg 每組都做到 ${r0} 次（範圍頂 ${hi}），加到 ${up} kg，由 ${lo} 次重新開始`, en: `You hit ${r0} reps on every set at ${last.top} kg (top of ${rng}), so go to ${up} kg and start again at ${lo}` };
  }
  if (r0 >= lo) return { kg: last.top, reps: r0 + 1, kind: 'up', zh: `維持 ${last.top} kg，每組做 ${r0 + 1} 次；做到 ${hi} 次就加重`, en: `Stay at ${last.top} kg for ${r0 + 1} reps a set; at ${hi}, add weight` };
  if (prev && prev.top === last.top && minR(prev) < lo) {
    const kg = Math.max(inc, roundTo(last.top * 0.9, inc));
    return { kg, reps: lo, kind: 'down', zh: `連續兩次喺 ${last.top} kg 做唔夠 ${lo} 次，減到 ${kg} kg 重新起步`, en: `Under ${lo} reps at ${last.top} kg twice; drop to ${kg} kg and build back up` };
  }
  return { kg: last.top, reps: lo, kind: 'same', zh: `維持 ${last.top} kg，目標每組最少 ${lo} 次`, en: `Stay at ${last.top} kg and aim for at least ${lo} reps a set` };
}

// ---------- easy weeks ----------
const mondayOf = d => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
// easy = { every: 4, since: Monday it was switched on, skip: [Mondays you trained as usual] }
export function isEasyWeek(easy, day) {
  if (!easy?.every || !easy.since) return false;
  const m = mondayOf(day), n = Math.round(days(easy.since, m) / 7);
  return n >= 0 && n % easy.every === easy.every - 1 && !(easy.skip || []).includes(m);
}
export const easyMonday = mondayOf;

// ---------- the suggestion everyone uses (Log, exercise page, weekly review) ----------
// rule: how this exercise moves on (progression.js) · easy: easy weeks, whose sessions don't count
export function suggest(id, list, today, { lo = null, hi = lo, sets = null, twice = false, rule = null, easy = null } = {}) {
  const k = rule?.k || 'auto';
  if (k === 'manual') return null;
  if (rule?.lo) { lo = rule.lo; hi = rule.hi || rule.lo; }
  const used = (list || []).filter(s => !isEasyWeek(easy, s.date));
  const out = move(id, used, today, { lo, hi, sets, twice, rule, k });
  if (!out || !isEasyWeek(easy, today)) return out;
  // this week is the easy one: lighter and shorter, from your normal weight
  const base = coachSessions(used, today).at(-1), inc = increment(id) && (rule?.step || increment(id)), n = Math.max(1, Math.ceil((sets || base.atTop.length) / 2));
  const kg = inc && base.top > inc ? Math.max(inc, roundTo(base.top * 0.9, inc)) : base.top;
  return { kg, reps: lo || Math.min(...base.atTop.map(x => x.reps)), sets: n, kind: 'down', easy: true, zh: `減量週：組數減半，重量減一成，唔使做到盡`, en: 'Easy week: half the sets, about 10% lighter, nothing to failure' };
}

function move(id, list, today, { lo, hi, sets, twice, rule, k }) {
  const auto = nextLoad(id, list, today, lo, hi, { twice, step: rule?.step });
  if (!auto) return null;
  const ses = coachSessions(list, today), last = ses.at(-1), inc = increment(id) && (rule?.step || increment(id));
  const minR = s => Math.min(...s.atTop.map(x => x.reps)), r0 = minR(last);
  const left = last.atTop.map(x => x.rir).filter(x => x != null), hardest = left.length ? Math.min(...left) : null;
  // bodyweight, or a few weeks off: the coach's answer stands whatever the rule
  if (!inc || days(last.date, today) >= 21) return auto;
  if (k === 'auto') {
    // you got the reps but had nothing left: earn it once more before going heavier
    if (auto.kg > last.top && hardest === 0 && !auto.plateau) return { kg: last.top, reps: r0, kind: 'same', zh: `上次 ${last.top} kg 做齊，但已經一下都冇剩。同一個重量再做一次，做得順先加`, en: `You got every rep at ${last.top} kg but had none left. Same weight once more, then go up` };
    // easy on every set: no need to climb rep by rep
    const up = roundTo(last.top + inc, inc);
    if (auto.kind === 'up' && auto.kg === last.top && left.length === last.atTop.length && hardest === 3 && (up - last.top) / last.top <= 0.1) return { kg: up, reps: lo || r0, kind: 'up', zh: `上次每組都仲做到 3 下以上，太輕。直接加到 ${up} kg`, en: `Every set had 3 or more reps left, so it’s too light. Go to ${up} kg` };
    return auto;
  }
  const L = lo || r0, H = hi && hi > L ? hi : L + 4, up = roundTo(last.top + inc, inc), fails = rule?.fails || 2;
  // sessions in a row at this weight without the reps
  let miss = 0; for (const s of [...ses].reverse()) { if (s.top !== last.top || minR(s) >= L) break; miss++; }
  if (miss >= fails) { const kg = Math.max(inc, Math.min(roundTo(last.top * 0.9, inc), roundTo(last.top - inc, inc))); return { kg, reps: L, kind: 'down', zh: `連續 ${miss} 次喺 ${last.top} kg 做唔夠 ${L} 次，減到 ${kg} kg 重新起步`, en: `${miss} session${miss === 1 ? '' : 's'} short of ${L} reps at ${last.top} kg; drop to ${kg} kg and build back up` }; }
  if (miss) return { kg: last.top, reps: L, kind: 'same', zh: `維持 ${last.top} kg，做齊每組 ${L} 次先再加`, en: `Stay at ${last.top} kg until every set gets ${L} reps` };
  if (hardest === 0 && k !== 'amrap') return { kg: last.top, reps: L, kind: 'same', zh: `上次做到一下都冇剩，${last.top} kg 再做一次先加`, en: `Nothing left last time: ${last.top} kg once more before moving on` };
  if (k === 'linear') return { kg: up, reps: L, kind: 'up', zh: `上次 ${last.top} kg 每組做齊 ${L} 次，加到 ${up} kg`, en: `Every set hit ${L} at ${last.top} kg, so go to ${up} kg` };
  if (k === 'volume') {
    const n = last.atTop.length, base = sets || Math.min(n, 3), max = base + 2;
    if (r0 < H) return { kg: last.top, reps: r0 + 1, sets: Math.max(n, base), kind: 'up', zh: `維持 ${last.top} kg，每組做 ${r0 + 1} 次；做到 ${H} 次就加一組`, en: `Stay at ${last.top} kg for ${r0 + 1} reps; at ${H}, add a set` };
    if (n < max) return { kg: last.top, reps: L, sets: n + 1, kind: 'up', zh: `每組都做到 ${H} 次，今次做 ${n + 1} 組，由 ${L} 次開始`, en: `Every set hit ${H}: do ${n + 1} sets this time, from ${L} reps` };
    return { kg: up, reps: L, sets: base, kind: 'up', zh: `${n} 組都做到 ${H} 次，加到 ${up} kg，返去 ${base} 組`, en: `${n} sets of ${H} done: go to ${up} kg and back to ${base} sets` };
  }
  // amrap: the last set at the working weight
  const end = last.atTop.at(-1).reps, big = end >= H + 5, kg = big ? roundTo(last.top + 2 * inc, inc) : up;
  return end >= H ? { kg, reps: L, kind: 'up', zh: `最後一組做到 ${end} 次，加到 ${kg} kg。每組 ${L} 次，最後一組做盡`, en: `Your last set got ${end}, so go to ${kg} kg. Sets of ${L}, last one all out` }
    : { kg: last.top, reps: L, kind: 'same', zh: `${last.top} kg 每組 ${L} 次，最後一組做盡；做到 ${H} 次就加重`, en: `${last.top} kg for ${L}, last set all out; at ${H} the weight goes up` };
}

// least-squares slope (units per week) over the last `weeks`
function weeklySlope(pts, weeks) {
  if (pts.length < 2) return null;
  const end = pts[pts.length - 1].date, use = pts.filter(p => days(p.date, end) <= weeks * 7);
  if (use.length < 2) return null;
  const xs = use.map(p => days(use[0].date, p.date) / 7), ys = use.map(p => p.v);
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return sxx > 0 ? sxy / sxx : null;
}

// how a lift target is going. tg = {target_kg, target_reps, by_date}
export function targetStatus(tg, list, today) {
  const kg = +tg.target_kg, reps = tg.target_reps || 1, by = tg.by_date;
  const ses = coachSessions(list), goal = e1rm(kg, reps);
  if (!ses.length) return { goal, cur: 0, pct: 0, state: 'nodata' };
  const best = Math.max(...ses.map(s => s.e1));
  const reached = ses.some(s => s.sets.some(x => x.kg >= kg && x.reps >= reps));
  const pct = Math.min(100, Math.round(best / goal * 100));
  if (reached || best >= goal) return { goal, cur: best, pct: 100, state: 'done' };
  const slope = weeklySlope(ses.map(s => ({ date: s.date, v: s.e1 })), 8);
  const weeksLeft = by ? days(today, by) / 7 : null;
  const need = weeksLeft && weeksLeft > 0 ? (goal - best) / weeksLeft : null;
  const eta = slope && slope > 0.05 ? (goal - best) / slope : null;
  let state = 'nopace';
  if (weeksLeft !== null && weeksLeft <= 0) state = 'late';
  else if (need !== null && slope !== null) state = slope >= need * 0.9 ? 'ontrack' : 'behind';
  else if (slope !== null) state = slope > 0.05 ? 'improving' : 'flat';
  return { goal, cur: best, pct, slope, need, weeksLeft, eta, state };
}

export function targetAdvice(id, st) {
  if (!st) return null;
  const inc = increment(id);
  switch (st.state) {
    case 'done': return { zh: '已經達標！可以設一個新目標。', en: 'Target reached! Set a new one.' };
    case 'nodata': return { zh: '完成一次訓練之後就會計到進度。', en: 'Log a session to start tracking progress.' };
    case 'late': return { zh: '期限已過。可以延長期限，或者將目標調低少少。', en: 'The deadline has passed. Extend it or lower the target a little.' };
    case 'ontrack': return { zh: '進度良好，照而家嘅節奏繼續加重就得。', en: 'On track. Keep adding weight at this pace.' };
    case 'behind': {
      const extra = st.slope > 0 ? Math.ceil((st.goal - st.cur) / st.slope / 4.345) : null;
      return { zh: `進度落後。每星期要進步約 ${st.need.toFixed(1)} kg（1RM），而家係 ${Math.max(0, st.slope).toFixed(1)} kg。試吓：每次做足就即刻加 ${inc || 1}${inc ? ' kg' : ' 次'}、每星期練多一次呢個動作，同埋確保瞓夠同食夠蛋白質。${extra ? `照而家速度大約要 ${extra} 個月。` : ''}`,
        en: `Behind. You need about ${st.need.toFixed(1)} kg/week of est. 1RM; you're at ${Math.max(0, st.slope).toFixed(1)}. Try adding ${inc || 1}${inc ? ' kg' : ' rep'} as soon as you hit every rep, training it one more time a week, and getting enough sleep and protein.${extra ? ` At this pace it takes about ${extra} months.` : ''}` };
    }
    case 'improving': return { zh: `每星期進步約 ${st.slope.toFixed(1)} kg（1RM）${st.eta ? `，預計約 ${Math.ceil(st.eta)} 星期達標` : ''}。設定期限就會知夠唔夠快。`, en: `Improving about ${st.slope.toFixed(1)} kg/week${st.eta ? `, about ${Math.ceil(st.eta)} weeks to go` : ''}. Add a deadline to check the pace.` };
    case 'flat': return { zh: '最近冇進步。試吓減輕 10% 再重新加上去，或者換一個相近動作練幾星期。', en: 'No progress lately. Try dropping 10% and building back up, or swap in a similar exercise for a few weeks.' };
    default: return { zh: '再記錄多幾次就計到進度速度。', en: 'Log a few more sessions to measure your pace.' };
  }
}

// body weight goal vs pace. log = [{logged_on, weight_kg}], e = energy() (null if details are missing), so the
// speed and the calories here are the same ones the Food page uses
export function bodyAdvice(log, goalKg, goalDate, e, today, height) {
  const pts = log.map(x => ({ date: x.logged_on, v: +x.weight_kg }));
  if (!pts.length || !goalKg) return null;
  const cur = pts.at(-1).v, diff = goalKg - cur, n = v => v.toLocaleString('en-GB'), kgw = v => Math.abs(v).toFixed(2);
  if (Math.abs(diff) < 0.5) return { state: 'done', zh: '已經喺目標體重，保持而家嘅食量就得。', en: 'You are at your goal weight. Keep eating as you are.' };
  const g = e ? { why: e.why, tooFast: e.tooFast, needWeek: e.needWeek } : goalStep({ cur, goal: goalKg, date: goalDate, maint: 2400, height }, today);
  if (g.why === 'low') return { state: 'behind', zh: '呢個目標體重低過你身高嘅健康範圍（BMI 18.5），所以唔會建議減食量。請先同醫生或者營養師傾。', en: 'That goal weight is under the healthy range for your height (BMI 18.5), so there is no plan to eat less. Please talk to a doctor or dietitian first.' };
  const losing = diff < 0, need = e ? e.perWeek : g.delta * 7 / 7700, trend = weeklySlope(pts, 4), weeksLeft = goalDate ? days(today, goalDate) / 7 : 0;
  const onTrack = trend !== null && (losing ? trend <= need * 0.8 : trend >= need * 0.8), wk = Math.ceil(weeksLeft), eta = e?.eta;
  const when = eta ? { zh: ` 照呢個速度，大約 ${eta.slice(0, 4)} 年 ${+eta.slice(5, 7)} 月到。`, en: ` At that pace you get there around ${new Date(`${eta}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.` } : { zh: '', en: '' };
  const zh = (g.tooFast ? `距離期限仲有 ${wk} 星期，每星期要${losing ? '減' : '增'} ${kgw(g.needWeek)} kg，太快。安全啲係每星期${losing ? '減' : '增'}約 ${kgw(need)} kg。` : `${weeksLeft > 0 ? `距離期限仲有 ${wk} 星期，` : ''}每星期${losing ? '減' : '增'}約 ${kgw(need)} kg 就啱。`) + when.zh +
    ` ${trend === null ? '記錄多幾次體重就計到你而家嘅速度。' : `你最近每星期${trend < 0 ? '減' : '增'}緊 ${kgw(trend)} kg，${onTrack ? '進度良好。' : '要調整。'}`}` +
    (e ? ` 建議每日食約 ${n(e.eat)} kcal（你每日大約用 ${n(e.maint)}）。${e.floor ? '已經係建議最低食量，唔好再減。' : ''}` : '');
  const en = (g.tooFast ? `${wk} weeks to your date would need ${kgw(g.needWeek)} kg a week, which is too fast. A safer pace is about ${kgw(need)} kg a week.` : `${weeksLeft > 0 ? `${wk} weeks to your date. ` : ''}Aim to ${losing ? 'lose' : 'gain'} about ${kgw(need)} kg a week.`) + when.en +
    ` ${trend === null ? 'Log your weight a few more times to measure your pace.' : `Lately you're ${trend < 0 ? 'losing' : 'gaining'} ${kgw(trend)} kg a week, ${onTrack ? 'which is on track.' : 'so adjust.'}`}` +
    (e ? ` Eat about ${n(e.eat)} kcal a day (you use about ${n(e.maint)}).${e.floor ? " That is the suggested minimum; don't go lower." : ''}` : '');
  return { state: onTrack ? 'ontrack' : trend === null ? 'nopace' : 'behind', zh, en, eat: e?.eat ?? null };
}

// timed holds (weight × seconds): add 5 s each time; once every set reaches the plan's top time, add weight
// and start again at the bottom. Without a plan target it just asks for 5 s more. Reps column = seconds.
export function holdNext(id, list, today, lo, hi, inPlan = true) {
  const ses = coachSessions(list, today);
  if (!ses.length) return null;
  const last = ses[ses.length - 1], off = days(last.date, today), wks = Math.floor(off / 7);
  const s0 = Math.min(...last.atTop.map(x => x.reps)), top = last.top, inc = 2.5;
  if (off >= 21) return { kg: top, reps: s0, kind: 'same', zh: `隔咗 ${wks} 星期冇練，先維持 ${top ? `${top} kg ` : ''}${s0} 秒`, en: `${wks} weeks off; repeat ${top ? `${top} kg for ` : ''}${s0}s first` };
  if (inPlan && top > 0 && s0 >= hi) {
    const up = roundTo(top + inc, inc);
    return { kg: up, reps: lo, kind: 'up', zh: `上次 ${top} kg 每組都撐到 ${s0} 秒（目標 ${hi} 秒），加到 ${up} kg，由 ${lo} 秒重新開始`, en: `You held ${top} kg for ${s0}s every set (target ${hi}s), so go to ${up} kg and start again at ${lo}s` };
  }
  return { kg: top, reps: s0 + 5, kind: 'up',
    zh: inPlan && top > 0 ? `維持 ${top} kg，每組撐多 5 秒；撐到 ${hi} 秒就加重` : '每組撐多 5 秒',
    en: inPlan && top > 0 ? `Stay at ${top} kg and hold 5s longer; at ${hi}s, add weight` : 'Hold 5s longer each set' };
}
