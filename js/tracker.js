// Gym tracker screens: log today's workout, and a person's progress.
import * as api from './supa.js';
import { mountTeamCard } from './pets.js';
import { toast } from './ui.js';
import { EXERCISES, EX, CATS, BIG_FOUR, isTimed, isClimb, GRADES, vGrade, searchText } from './exercises.js';
import { t, getLang, fmtDay, fmtLongToday } from './i18n.js';
import { cleanPlan, dayName, suggestDay, findItem } from './plan.js';
import { openExercise } from './exsheet.js';
import { suggest, holdNext, isEasyWeek, easyMonday } from './coach.js';
import { ruleSheet, canRule } from './progression.js';
import { startRest, stopRest } from './timer.js';
import { coverage, coverageHtml } from './score.js';
import { gameOn } from './gamestate.js';
import { platesFor, volumeOf } from './trend.js';
import { cardioHtml, wireCardio } from './cardio.js';
import { schemeOf, schemeFor, schemeKey } from './scheme.js';
import { addCustomSheet, requestSheet } from './custom.js';
import { btnLoading, btnDone, btnReset, popAfter } from './motion.js';

const $app = () => document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const kg = n => `${+(+n).toFixed(2)} kg`;
// exercise name in the chosen language, the other one underneath
export const exName = id => (getLang() === 'zh' ? EX[id]?.zh : EX[id]?.en) || id;
const exSub = id => (getLang() === 'zh' ? EX[id]?.en : EX[id]?.zh) || '';
const CAT_ZH = { chest: '胸', back: '背', legs: '腿', shoulders: '肩', arms: '手臂', core: '核心', other: '其他' };
const catName = k => t(CATS[k], CAT_ZH[k]);
const EQ_ZH = { Kettlebell: '壺鈴', Band: '彈力帶', Barbell: '槓鈴', Dumbbell: '啞鈴', Machine: '器械', Cable: '滑輪', Bodyweight: '自身體重', Other: '其他' };
const equipName = e => t(e, EQ_ZH[e] || e);

function showError(err) {
  const box = document.querySelector('.error') || $app().insertAdjacentElement('afterbegin', document.createElement('p'));
  box.className = 'error'; box.hidden = false; box.textContent = err?.message || String(err);
}
function note(text) {
  const box = document.createElement('p'); box.className = 'ok'; box.textContent = text;
  $app().insertAdjacentElement('afterbegin', box);
}

// ---------- history helpers ----------
// sessions[exerciseId] = [{date, sets:[{kg, reps}]}] oldest first
export function bySession(rows) {
  const out = {};
  for (const r of rows) {
    const list = out[r.exercise_id] || (out[r.exercise_id] = []);
    let s = list[list.length - 1];
    if (!s || s.date !== r.performed_on) list.push(s = { date: r.performed_on, sets: [] });
    s.sets.push({ kg: +r.weight_kg, reps: r.reps, ...(r.kind ? { kind: r.kind } : {}), ...(r.rir != null ? { rir: r.rir } : {}) });
  }
  return out;
}
const bestKg = sets => Math.max(0, ...sets.filter(s => s.reps >= 1).map(s => s.kg));
export const prOf = sessions => sessions.reduce((b, s) => { const k = bestKg(s.sets); return k > b.kg ? { kg: k, date: s.date } : b; }, { kg: 0, date: null });
// a weight, or a V grade for climbing
const amt = (id, v) => (isClimb(id) ? vGrade(v) : kg(v));
export function setsText(sets, id) {
  // climbing: "Topped V5, V4, V4 · tried V6"
  if (isClimb(id)) {
    const desc = xs => xs.map(s => s.kg).sort((a, b) => b - a).map(vGrade).join(', ');
    const top = sets.filter(s => s.reps >= 1), tried = sets.filter(s => !(s.reps >= 1));
    return [top.length ? t(`Topped ${desc(top)}`, `頂咗 ${desc(top)}`) : '', tried.length ? t(`tried ${desc(tried)}`, `試咗 ${desc(tried)}`) : ''].filter(Boolean).join(' · ');
  }
  // "3 × 5 @ 100 kg" when every set matches, else "100×5, 105×3"; timed holds read "3 × 30s @ 20 kg"
  const timed = isTimed(id), u = timed ? 's' : '';
  const same = sets.every(s => s.kg === sets[0].kg && s.reps === sets[0].reps);
  // bodyweight: the kilos would only say 0
  if (sets.every(s => !(s.kg > 0))) return same ? `${sets.length} × ${sets[0].reps}${u}` : sets.map(s => `${s.reps}${u}`).join(', ');
  return same ? `${sets.length} × ${sets[0].reps}${u} @ ${kg(sets[0].kg)}` : sets.map(s => `${+s.kg}×${s.reps}${u}`).join(', ');
}

// ---------- log today's workout ----------
// kinds of set. Warm-ups are saved apart from the rest and never count towards PRs, volume or rankings.
const KINDS = {
  '': ['Working set', '正式組', 'Counts towards PRs and volume', '計入 PR 同總容量'],
  warm: ['Warm-up', '熱身組', 'Never counts', '唔計 PR，唔計總容量'],
  fail: ['To failure', '力竭組', 'Until you can’t do another', '做到做唔到為止'],
  drop: ['Drop set', '遞減組', 'Less weight, no rest before it', '減重量即刻再做，唔休息']
};
const MARK = { warm: ['W', '熱'], fail: ['F', '竭'], drop: ['D', '減'] };
const workSets = it => it.sets.filter(s => s.kind !== 'warm');
const draftKey = uid => `gob_draft_${uid}_${api.ukToday()}`;
const loadDraft = uid => { try { return JSON.parse(localStorage.getItem(draftKey(uid))); } catch { return null; } };
const saveDraft = (uid, d) => { try { localStorage.setItem(draftKey(uid), JSON.stringify(d)); } catch { /* storage blocked */ } };
const dropDraft = uid => { try { localStorage.removeItem(draftKey(uid)); } catch { /* ignore */ } };

export async function logScreen(user) {
  const today = api.ukToday(), weekday = api.ukWeekday();
  const weekStart = api.ukWeekStart();
  const [rows, savedPlan, body, clogs, notes, warmDays] = await Promise.all([api.liftHistory(user.id), api.getPlan(user.id), api.bodyProfile(user.id), api.cardioLogs(user.id, weekStart),
    api.exerciseNotes(user.id).catch(() => ({})), api.warmups(user.id, today).catch(() => [])]);
  const cst = { logs: clogs, pick: null, mins: 30, target: schemeOf(body?.goal_id, body?.goal_answers)?.cardio || null, today, weekStart };
  const restSec = body?.rest_sec || 90;
  const history = bySession(rows);
  const fullPlan = cleanPlan(savedPlan || {});
  // exercises from the last 14 days, most often first (the free workout's quick picks)
  const recent = () => {
    const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10), n = {};
    for (const r of rows) if (r.performed_on >= from && EX[r.exercise_id]) n[r.exercise_id] = (n[r.exercise_id] || 0) + 1;
    return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 12);
  };
  const past = id => (history[id] || []).filter(s => s.date < today);
  // a new climb starts at the hardest grade you topped last time (V0 if none)
  const climbStart = id => Math.max(0, ...(past(id).at(-1)?.sets || []).filter(s => s.reps >= 1).map(s => s.kg));
  const lastDate = rows.filter(r => r.performed_on < today).map(r => r.performed_on).sort().at(-1);
  const lastIds = [...new Set(rows.filter(r => r.performed_on === lastDate).map(r => r.exercise_id))];
  const suggested = suggestDay(fullPlan, weekday, lastIds);
  // the plan's rep range [lo, hi] for an exercise (the chosen day first, then any day)
  // the plan's reps for an exercise; not in the plan → null, and the coach uses your own usual reps
  // not in the plan but you've picked a goal (Me page): that goal's rep range for this kind of exercise
  const sc = schemeOf(body?.goal_id, body?.goal_answers), scKey = schemeKey(body?.goal_id, body?.goal_answers);
  const planRange = id => { const e = (pickedDay()?.items || []).find(x => x.id === id) || findItem(fullPlan, id); if (e) return [e.lo || e.reps, e.reps]; if (sc) { const [, lo, hi] = schemeFor(sc, id); return [lo, hi]; } return [null, null]; };
  const twice = scKey === 'fat' || scKey === 'endurance';
  const inPlan = id => !!((pickedDay()?.items || []).find(x => x.id === id) || findItem(fullPlan, id));
  const coach = id => (isClimb(id) ? null : isTimed(id) ? holdNext(id, history[id], today, ...planRange(id), inPlan(id)) : suggest(id, history[id], today, { lo: planRange(id)[0], hi: planRange(id)[1], sets: planSets(id), twice, rule: fullPlan.rules?.[id], easy: fullPlan.easy }));
  const planSets = id => ((pickedDay()?.items || []).find(x => x.id === id) || findItem(fullPlan, id))?.sets || null;
  // plan gives sets; the coach's next load gives kg × reps; otherwise last time's weights
  const itemsFor = day => (day?.items || []).map(e => {
    const c = coach(e.id), last = past(e.id).at(-1)?.sets || [];
    const ss = e.ss ? { ss: true } : {};
    if (isClimb(e.id)) return { id: e.id, ...ss, sets: Array.from({ length: e.sets }, () => ({ kg: climbStart(e.id), reps: 0 })) };
    // start from what you did last time; the suggestion is only used when you tap Use (or there's no last time)
    // easy weeks always start from the lighter numbers; otherwise only if you asked for it to be filled in
    if (c && !isTimed(e.id) && (c.easy || fullPlan.fill)) return { id: e.id, ...ss, sets: Array.from({ length: c.sets || e.sets }, () => ({ kg: c.kg, reps: c.reps })) };
    return { id: e.id, ...ss, sets: Array.from({ length: e.sets }, (_, j) => { const l = last[j] || last.at(-1);
      return l ? { kg: l.kg ?? null, reps: l.reps ?? e.lo ?? e.reps } : c ? { kg: c.kg, reps: c.reps } : { kg: null, reps: e.lo || e.reps }; }) };
  });
  // start from: unsaved draft → what was already saved today → the suggested day → empty
  let draft = loadDraft(user.id);
  // drafts kept from before exercises were marked one by one: treat everything in a saved draft as logged
  if (draft?.saved && !draft.items.some(it => 'fromSave' in it)) draft.items.forEach(it => { it.fromSave = true; });
  if (!draft) {
    const items = Object.entries(history)
      .filter(([, list]) => list.at(-1)?.date === today)
      .map(([id, list]) => ({ id, fromSave: true, sets: [...(warmDays[0]?.warmups || []).filter(w => w.e === id).map(w => ({ kg: +w.kg, reps: w.reps, kind: 'warm' })), ...list.at(-1).sets.map(s => ({ ...s }))] }));
    if (items.length) draft = { items, saved: true, dayId: null };
    else draft = fullPlan.free ? { saved: false, dayId: null, items: [] } : { saved: false, dayId: suggested?.id || null, items: itemsFor(suggested) };
  }
  function pickedDay() { return fullPlan.days.find(d => d.id === draft?.dayId) || null; }
  // the pixel gym follows what you tick: send the ticked sets per exercise a moment after each change
  let liveTimer = 0, lastTicked = null, liveSent = '';
  const sendLive = () => {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => {
      const sets = {};
      for (const it of draft.items) {
        const n = workSets(it).filter(s => it.fromSave || s.done).length;
        if (n) sets[it.id] = (sets[it.id] || 0) + n;
      }
      const key = JSON.stringify([sets, lastTicked]);
      if (key === liveSent) return;
      liveSent = key;
      api.setGymLive(user.id, today, sets, lastTicked).catch(() => { liveSent = ''; });
    }, 1200);
  };
  const keep = () => { saveDraft(user.id, draft); sendLive(); autosave(); };
  // FitTrack's fold logic: a finished exercise (every set ticked, or saved earlier today) folds to one
  // line; the first unfinished one is open; the rest wait folded. Tapping a card's arrow overrides that
  // (it.fold: true = you folded it, false = you opened it). Climbing never counts as finished on its own,
  // since attempts stay unticked.
  const exDone = it => !!it.fromSave || (!isClimb(it.id) && it.sets.length > 0 && it.sets.every(s => s.done));
  // superset: it.ss joins an exercise to the one below it, and the two open and fold as a pair
  const mateOf = i => (draft.items[i]?.ss && draft.items[i + 1] ? i + 1 : draft.items[i - 1]?.ss ? i - 1 : -1);
  const isOpen = (it, i) => {
    if (it.fold === true) return false;
    if (it.fold === false) return true;
    if (exDone(it)) return false;
    const first = draft.items.findIndex(x => !exDone(x) && x.fold !== true);
    return i === first || (first >= 0 && i === mateOf(first));
  };
  let foldedNow = null;
  // stopwatch for timed holds: tap ⏱ to start, tap again to stop; the seconds go into the set
  let hold = null, holdTick = null;
  const holdSecs = () => (hold ? Math.floor((Date.now() - hold.t0) / 1000) : 0);
  const stopHold = () => { clearInterval(holdTick); holdTick = null; hold = null; };
  let pickMsg = '';
  // climbing: one row per climb, a V grade and whether you topped it
  const climbRows = (it, i) => `<div class="sets climb">
      <div class="set head"><span>#</span><span>${t('Grade', '級數')}</span><span>${t('Topped', '頂咗')}</span><span></span></div>
      ${it.sets.map((s, j) => `<div class="set ${s.reps >= 1 ? 'done' : ''}" data-j="${j}"><span>${j + 1}</span>
        <select data-f="kg" aria-label="${t(`Climb ${j + 1} grade`, `第 ${j + 1} 條線級數`)}">${GRADES.map(g => `<option value="${g}" ${+s.kg === g ? 'selected' : ''}>${vGrade(g)}</option>`).join('')}</select>
        <button class="tick ${s.reps >= 1 ? 'on' : ''}" data-act="top" aria-pressed="${s.reps >= 1}" aria-label="${t(`Climb ${j + 1} topped`, `第 ${j + 1} 條線頂咗`)}">✓</button>
        <button class="ghost x" data-act="unset" aria-label="${t(`Remove climb ${j + 1}`, `移除第 ${j + 1} 條線`)}">✕</button></div>`).join('')}
    </div>
    <p class="muted small">${t('Untick for an attempt you didn’t finish. Only topped climbs count on the rankings.', '未頂到就唔好剔。排名只計頂咗嘅線。')}</p>`;

  function draw() {
    const nSets = draft.items.reduce((n, it) => n + workSets(it).length, 0);
    const vol = draft.items.reduce((n, it) => n + volumeOf(it.id, workSets(it).filter(s => (s.done || it.fromSave) && s.kg > 0 && s.reps > 0)), 0);
    $app().innerHTML = `
      <header class="page-head"><div><h2>${t('Today’s workout', '今日訓練')}</h2>
        <p class="muted">${esc(fmtLongToday())}${draft.saved ? ` · ${t('saved, edit and save again', '已儲存，可以改完再儲')}` : ''}</p></div>
        <div class="head-links"><a class="link" href="#/plan">${t('Days', '訓練日')} ›</a><a class="link" href="#/lib">${t('Library', '動作庫')} ›</a></div></header>
      ${fullPlan.days.some(d => d.items.length) ? `<section class="pickday" aria-label="${t('Which workout today', '今日練邊樣')}">
        <div class="chips scroll">${fullPlan.days.filter(d => d.items.length).map(d => `<button data-pick="${d.id}" aria-pressed="${draft.dayId === d.id}" class="${draft.dayId === d.id ? 'on' : ''}">${esc(dayName(d))}${d === suggested ? ' <span class="sugg">★</span>' : ''}</button>`).join('')}
          <button data-pick="" aria-pressed="${!draft.dayId}" class="${draft.dayId ? '' : 'on'}">${t('Free workout', '自由訓練')}</button></div>
        ${pickMsg ? `<p class="muted small">${esc(pickMsg)}</p>` : suggested && !draft.saved && !fullPlan.free ? `<p class="muted small">★ ${esc(suggested.on.includes(weekday) ? t('Set for today', '今日嘅計劃') : t('Next in your rotation', '輪到呢個'))}</p>` : ''}
      </section>` : ''}
      ${isEasyWeek(fullPlan.easy, today) ? `<div class="coach down easy-week"><p><b>${t('Easy week', '減量週')}</b> ${t('Half the sets, about 10% lighter. It won’t change your next weights.', '組數減半，重量減一成。唔會影響下次重量。')}</p><button class="ghost small-btn" id="skipEasy">${t('Train as usual', '照常練')}</button></div>` : ''}
      <label class="free-toggle"><input type="checkbox" id="freeMode" ${fullPlan.free ? 'checked' : ''}> <span>${t('I don’t follow a plan: always start with a free workout', '我冇固定課表：一開就係自由訓練')}</span></label>
      ${!draft.dayId ? (() => { const rec = recent().filter(id => !draft.items.some(it => it.id === id));
        return `<section class="recent-ex" aria-label="${t('Done recently', '最近做過')}">
          <p class="muted small">${draft.items.length ? t('Add more, done recently:', '再加，最近做過：') : t('Free workout: tap what you’re doing today, or add any exercise below.', '自由訓練：撳今日做緊嘅動作，或者喺下面加任何動作。')}</p>
          ${rec.length ? `<div class="chips scroll">${rec.map(id => `<button data-recent="${id}">+ ${esc(exName(id))}</button>`).join('')}</div>` : ''}</section>`; })() : ''}
      ${draft.items.length ? `<p class="muted small save-line">${t(`${draft.items.length} exercise${draft.items.length === 1 ? '' : 's'} · ${nSets} set${nSets === 1 ? '' : 's'}`, `${draft.items.length} 個動作 · ${nSets} 組`)}${vol ? ` · ${Math.round(vol).toLocaleString()} kg` : ''} · <span id="saveState" aria-live="polite">${saveStateText()}</span></p>` : ''}
      ${draft.items.map((it, i) => {
        const last = past(it.id).at(-1);
        const head = it.extra && !draft.items[i - 1]?.extra ? `<p class="ex-extra-head">${t('Already done today (not in this day)', '今日已做（唔屬於呢日）')}</p>` : '';
        const done = exDone(it), work = workSets(it), nDone = work.filter(s => s.done).length, mate = mateOf(i);
        const pair = mate >= 0 ? ' ss' : '';
        if (!isOpen(it, i)) {
          // folded (FitTrack style): one line, tap to open
          const right = done ? (work.length ? setsText(work, it.id) : t('Warm-up only', '淨係熱身')) : nDone ? t(`${nDone}/${work.length} sets`, `${nDone}/${work.length} 組`) : t(`${work.length} set${work.length === 1 ? '' : 's'}`, `${work.length} 組`);
          return `${head}<section class="card ex folded ${done ? 'is-done' : ''}${pair}${it.extra ? ' extra' : ''}" data-i="${i}">
            <button class="ex-fold" data-act="fold" aria-expanded="false" aria-label="${esc(`${exName(it.id)}: ${done ? t('done', '完成') : right}. ${t('Open', '打開')}`)}">
              <span class="ex-badge" aria-hidden="true">${done ? '✓' : i + 1}</span>
              <span class="ex-fold-t"><b>${esc(exName(it.id))}</b><small>${esc(right)}</small></span>
              <span class="chev" aria-hidden="true">›</span></button></section>`;
        }
        return `${head}<section class="card ex open${done ? ' is-done' : ''}${pair}${it.extra ? ' extra' : ''}" data-i="${i}">
          ${it.ss && mate > i ? `<p class="ss-note">${t(`Superset: alternate with ${esc(exName(draft.items[mate].id))}`, `超級組：同${esc(exName(draft.items[mate].id))}輪住做`)}</p>` : ''}
          <div class="ex-head"><button class="ghost chev-btn" data-act="fold" aria-expanded="true" aria-label="${t('Fold', '收埋')} ${esc(exName(it.id))}"><span class="chev down" aria-hidden="true">›</span></button><button class="ex-name" data-open="${it.id}"><h3>${esc(exName(it.id))}</h3><span class="muted">${isClimb(it.id) ? `${t('One row per climb', '每條線一行')} · ${t('progress', '進度')}` : EX[it.id]?.custom ? `${isTimed(it.id) ? t('Timed hold', '計時動作') : t('Your own', '自己加')} · ${t('progress', '進度')}` : `${esc(exSub(it.id))} · ${t('how to', '教學')}`} ›</span></button>
            <button class="ghost x" data-act="more" aria-label="${t('Note and options', '筆記同選項')}: ${esc(exName(it.id))}">⋯</button></div>
          ${notes[it.id] ? `<button class="ex-note" data-act="more">${esc(notes[it.id])}</button>` : ''}
          <p class="muted last">${last ? `${t('Last time', '上次')} (${esc(fmtDay(last.date))}): ${esc(setsText(last.sets, it.id))}` : t('First time logging this', '第一次記錄呢個動作')}</p>
          ${(() => { const c = coach(it.id); return c ? `<div class="coach ${c.kind}"><p><b>${t('Next', '下次')}: ${c.kg ? kg(c.kg) + ' × ' : ''}${c.reps}${isTimed(it.id) ? 's' : ''}${c.sets ? t(` · ${c.sets} sets`, ` · ${c.sets} 組`) : ''}</b> ${esc(t(c.en, c.zh))}</p>
            ${last && work.length && work.every(x => +x.kg === +c.kg && +x.reps === +c.reps)
              ? `<button class="ghost small-btn" data-act="uselast">${t('Undo', '還原')}</button>`
              : `<button class="ghost small-btn" data-act="usecoach">${t('Use', '套用')}</button>`}</div>` : ''; })()}
          ${isClimb(it.id) ? climbRows(it, i) : `<div class="sets">
            <div class="set head"><span>${t('Set', '組')}</span><span>kg</span><span>${isTimed(it.id) ? t('Seconds', '秒數') : t('Reps', '次數')}</span><span>${t('Done', '完成')}</span><span></span></div>
            ${it.sets.map((s, j) => `<div class="set ${s.done ? 'done' : ''}" data-j="${j}"><button class="set-n ${s.kind || ''}" data-act="kind" aria-label="${t(`Set ${j + 1}: ${KINDS[s.kind || ''][0]}. Change`, `第 ${j + 1} 組：${KINDS[s.kind || ''][1]}。撳嚟改`)}">${s.kind ? t(...MARK[s.kind]) : it.sets.slice(0, j + 1).filter(x => !x.kind).length}</button>
              <input inputmode="decimal" aria-label="${t(`Set ${j + 1} kg`, `第 ${j + 1} 組 kg`)}" value="${s.kg ?? ''}" data-f="kg">
              ${isTimed(it.id) ? `<span class="hold-cell"><input inputmode="numeric" aria-label="${t(`Set ${j + 1} seconds`, `第 ${j + 1} 組秒數`)}" value="${s.reps ?? ''}" data-f="reps" placeholder="s">
                <button class="hold ${hold && hold.i === i && hold.j === j ? 'on' : ''}" data-act="hold" aria-label="${hold && hold.i === i && hold.j === j ? t('Stop the hold timer', '停計時') : t(`Time set ${j + 1}`, `第 ${j + 1} 組計時`)}">${hold && hold.i === i && hold.j === j ? holdSecs() + 's' : '⏱'}</button></span>`
              : `<input inputmode="numeric" aria-label="${t(`Set ${j + 1} reps`, `第 ${j + 1} 組次數`)}" value="${s.reps ?? ''}" data-f="reps">`}
              <button class="tick ${s.done ? 'on' : ''}" data-act="tick" aria-pressed="${!!s.done}" aria-label="${t(`Set ${j + 1} done, start rest`, `第 ${j + 1} 組完成，開始休息`)}">✓</button>
              <button class="ghost x" data-act="unset" aria-label="${t(`Remove set ${j + 1}`, `移除第 ${j + 1} 組`)}">✕</button>${s.rir != null ? `<small class="rir muted">${s.rir === 3 ? t('3 or more left', '仲做到 3 下以上') : t(`${s.rir} left`, `仲做到 ${s.rir} 下`)}</small>` : ''}</div>`).join('')}
          </div>`}
          <div class="row"><button class="ghost" data-act="addset">+ ${isClimb(it.id) ? t('Climb', '加一條線') : t('Set', '加一組')}</button>
            ${isClimb(it.id) || it.sets.some(s => s.kind === 'warm') ? '' : `<button class="ghost" data-act="addwarm">+ ${t('Warm-up', '熱身組')}</button>`}</div>
        </section>`;
      }).join('')}
      ${draft.items.length ? '' : `<section class="card empty"><p>${t('Nothing logged today yet.', '今日仲未記錄。')}</p><p class="muted">${t('Add your first exercise. Last time’s numbers fill in for you.', '加第一個動作，上次嘅數字會自動填好。')}</p></section>`}
      <button id="addex" class="big ghost">+ ${t('Add exercise', '加動作')}</button>

      ${cardioHtml(cst)}`;
    wireCardio($app(), cst, user, draw);
    $app().querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      const id = b.dataset.pick || null; if (id === draft.dayId) return;
      // the list becomes exactly this day's exercises, in its order. Anything already logged today
      // (ticked, or saved earlier) is kept: on the day's exercise if it's in the day, otherwise
      // underneath as "already done today", since saving replaces the whole day's record.
      const logged = it => it.fromSave || it.sets.some(x => x.done);
      const day = fullPlan.days.find(d => d.id === id) || null;
      const dayItems = itemsFor(day).map(n => { const old = draft.items.find(o => o.id === n.id && logged(o)); return old ? { ...old, extra: false } : n; });
      const extras = draft.items.filter(o => logged(o) && !dayItems.some(n => n.id === o.id)).map(o => ({ ...o, extra: true }));
      draft = { ...draft, dayId: id, items: [...dayItems, ...extras] };
      pickMsg = extras.length ? t('Showing this day’s exercises. What you already did today is kept underneath.', '而家顯示呢日嘅動作。今日已經做咗嘅就放喺下面。') : '';
      keep(); draw(); popAfter(`[data-pick="${id || ''}"]`);
    });

    $app().querySelectorAll('.ex').forEach(card => {
      const it = draft.items[+card.dataset.i];
      card.querySelectorAll('select[data-f]').forEach(sel => sel.onchange = () => { const s = it.sets[+sel.closest('.set').dataset.j]; s.kg = +sel.value; s.touched = true; keep(); });
      card.querySelectorAll('input').forEach(inp => inp.oninput = () => {
        const s = it.sets[+inp.closest('.set').dataset.j];
        s[inp.dataset.f] = inp.value === '' ? null : Number(inp.value.replace(',', '.'));
        keep();
      });
      card.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
        const act = b.dataset.act;
        if (act === 'more') return optionsSheet(+card.dataset.i);
        if (act === 'kind') return setSheet(it, +b.closest('.set').dataset.j);
        if (act === 'addwarm') { const k = +it.sets[0]?.kg || 0; it.sets.unshift({ kg: k ? Math.round(k * 0.5 / 2.5) * 2.5 : null, reps: isTimed(it.id) ? 10 : 8, kind: 'warm', ...(it.fromSave ? { done: true } : {}) }); }
        if (act === 'addset') { const l = it.sets.at(-1) || {}; it.sets.push(isClimb(it.id) ? { kg: l.kg ?? climbStart(it.id), reps: 0 } : { kg: l.kg ?? null, reps: l.reps ?? null }); }
        if (act === 'top') { const j = +b.closest('.set').dataset.j, x = it.sets[j]; x.reps = x.reps >= 1 ? 0 : 1; x.done = x.reps >= 1; if (x.done) lastTicked = it.id; if (x.done) popAfter(`.ex[data-i="${card.dataset.i}"] .set[data-j="${j}"] .tick`, 1.2); }
        if (act === 'unset') it.sets.splice(+b.closest('.set').dataset.j, 1);
        if (act === 'fold') { it.fold = isOpen(it, +card.dataset.i); }
        if (act === 'tick') {
          const j = +b.closest('.set').dataset.j, x = it.sets[j]; x.done = !x.done;
          const mi = mateOf(+card.dataset.i), ms = mi >= 0 ? draft.items[mi].sets[j] : null, next = it.sets[j + 1];
          if (x.done && ms && !ms.done && !draft.items[mi].fromSave) { stopRest(); toast(t(`No rest: ${exName(draft.items[mi].id)} now`, `唔使休息，即刻做${exName(draft.items[mi].id)}`)); }
          else if (x.done && next?.kind === 'drop' && !next.done) { stopRest(); toast(t('Drop the weight and go again', '減重量，即刻再做')); }
          else if (x.done) startRest(restSec);
          if (x.done) { lastTicked = it.id; popAfter(`.ex[data-i="${card.dataset.i}"] .set[data-j="${j}"] .tick`, 1.2); }
          // last set ticked: this one folds and the next unfinished one opens
          if (x.done && exDone(it)) { delete it.fold; foldedNow = +card.dataset.i; }
        }
        if (act === 'hold') {
          const j = +b.closest('.set').dataset.j;
          if (hold && hold.i === +card.dataset.i && hold.j === j) {   // stop: write the seconds, tick the set
            const x = it.sets[j]; x.reps = holdSecs(); x.done = true; lastTicked = it.id; stopHold(); startRest(restSec);
            if (exDone(it)) { delete it.fold; foldedNow = +card.dataset.i; }
          } else { stopHold(); hold = { i: +card.dataset.i, j, t0: Date.now() }; holdTick = setInterval(() => { const el = $app().querySelector('.hold.on'); if (el) el.textContent = holdSecs() + 's'; else stopHold(); }, 250); }
        }
        if (act === 'usecoach') { const c = coach(it.id); if (c) { const w = workSets(it); while (c.sets && w.length < c.sets) { const x = {}; it.sets.push(x); w.push(x); } while (c.easy && w.length > c.sets && !w.at(-1).done) it.sets.splice(it.sets.indexOf(w.pop()), 1); w.forEach(x => { if (!x.done) { x.kg = c.kg; x.reps = c.reps; } }); } }
        // back to what you did last time
        if (act === 'uselast') { const l = past(it.id).at(-1)?.sets || []; if (l.length) workSets(it).forEach((x, j) => { const s = l[j] || l.at(-1); x.kg = s.kg; x.reps = s.reps; }); }
        keep(); draw();
        if (act === 'fold' && !it.fold) $app().querySelector(`.ex[data-i="${card.dataset.i}"]`)?.scrollIntoView({ block: 'nearest' });
        // after a fold, bring the next open exercise into view
        if (foldedNow !== null) {
          const next = $app().querySelector('.ex.open');
          if (next && +next.dataset.i > foldedNow) next.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          popAfter(`.ex[data-i="${foldedNow}"] .ex-badge`, 1.3); foldedNow = null;
        }
      });
    });
    $app().querySelectorAll('[data-open]').forEach(b => b.onclick = () => openExercise(user, b.dataset.open, 'how'));
    const addEx = id => {
      const last = past(id).at(-1);
      if (isClimb(id)) draft.items.push({ id, sets: [{ kg: climbStart(id), reps: 0 }] });
      else draft.items.push({ id, sets: last ? last.sets.map(s => ({ kg: s.kg, reps: s.reps })) : [{ kg: null, reps: null }] });
      keep(); draw();
    };
    $app().querySelector('#skipEasy')?.addEventListener('click', async () => {
      fullPlan.easy.skip = [...(fullPlan.easy.skip || []), easyMonday(today)];
      try { await api.savePlan(user.id, cleanPlan(fullPlan)); } catch (err) { return showError(err); }
      // nothing done yet: put the normal numbers back
      if (!draft.items.some(it => it.fromSave || it.sets.some(s => s.done))) { draft = { ...draft, items: itemsFor(pickedDay()) }; keep(); }
      draw();
    });
    $app().querySelector('#addex').onclick = () => picker(addEx);
    $app().querySelectorAll('[data-recent]').forEach(b => b.onclick = () => { addEx(b.dataset.recent); popAfter(`.ex:last-of-type`); });
    $app().querySelector('#freeMode').onchange = async e => {
      const on = e.target.checked;
      fullPlan.free = on || undefined; if (!on) delete fullPlan.free;
      try { await api.savePlan(user.id, cleanPlan({ ...fullPlan, free: on })); toast(on ? t('Free workout from now on', '以後一開就係自由訓練') : t('Back to your plan', '轉返用課表')); }
      catch (err) { e.target.checked = !on; showError(err); }
      if (on && !draft.saved && !draft.items.some(it => it.sets.some(x => x.done))) { draft = { ...draft, dayId: null, items: [] }; keep(); }
      draw();
    };
  }

  // what kind of set this is, how many reps you had left, and the plates for each side
  function setSheet(it, j) {
    const s = it.sets[j], box = document.createElement('div'); box.className = 'sheet';
    const paint = () => {
      const pl = platesFor(it.id, +s.kg), rir = !s.kind || s.kind === 'drop';
      box.innerHTML = `<div class="sheet-in" role="dialog" aria-label="${t(`Set ${j + 1}`, `第 ${j + 1} 組`)}"><div class="ex-head"><h3>${t(`Set ${j + 1}`, `第 ${j + 1} 組`)}</h3><button class="ghost x" data-close aria-label="${t('Close', '關閉')}">✕</button></div>
        <div class="kinds">${Object.entries(KINDS).map(([k, x]) => `<button data-kind="${k}" class="${(s.kind || '') === k ? 'on' : ''}" aria-pressed="${(s.kind || '') === k}"><b>${t(x[0], x[1])}</b><small>${t(x[2], x[3])}</small></button>`).join('')}</div>
        ${rir && !isTimed(it.id) ? `<div><p><b>${t('How many more could you do?', '仲做到幾多下？')}</b> <span class="muted small">${t('optional', '可以唔填')}</span></p>
          <div class="seg four">${[0, 1, 2, 3].map(n => `<button data-rir="${n}" class="${s.rir === n ? 'on' : ''}" aria-pressed="${s.rir === n}">${n === 3 ? '3+' : n}</button>`).join('')}</div></div>` : ''}
        ${pl ? `<p><b>${t('Each side', '每邊鐵片')}: ${pl}</b><br><span class="muted small">${t('On a 20 kg bar', '以 20 kg 槓計')}</span></p>` : ''}</div>`;
      box.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { s.kind = b.dataset.kind || undefined; if (s.kind === 'warm' || s.kind === 'fail') delete s.rir; keep(); draw(); paint(); });
      box.querySelectorAll('[data-rir]').forEach(b => b.onclick = () => { const n = +b.dataset.rir; if (s.rir === n) delete s.rir; else s.rir = n; keep(); draw(); paint(); });
    };
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
    paint(); document.body.append(box);
  }
  // the ⋯ on an exercise: a note that comes back every time, supersets, and taking it off the list
  function optionsSheet(i) {
    const it = draft.items[i], below = draft.items[i + 1], box = document.createElement('div'); box.className = 'sheet';
    // pairs only: not with something already in another pair
    const can = it.ss || (below && !isClimb(it.id) && !isClimb(below.id) && mateOf(i) < 0 && mateOf(i + 1) < 0);
    box.innerHTML = `<form class="sheet-in" role="dialog" aria-label="${esc(exName(it.id))}"><div class="ex-head"><h3>${esc(exName(it.id))}</h3><button type="button" class="ghost x" data-close aria-label="${t('Close', '關閉')}">✕</button></div>
      <label class="field">${t('Note (you see it every time)', '筆記（每次做都會見到）')}<input id="exNote" maxlength="200" value="${esc(notes[it.id] || '')}" placeholder="${t('e.g. seat on 4', '例如：座椅較 4 格')}" autocomplete="off"></label>
      <button>${t('Save note', '儲存筆記')}</button>
      ${can ? `<button type="button" class="ghost" id="ssBtn">${it.ss ? t('Undo the superset', '取消超級組') : t(`Superset with ${esc(exName(below.id))}`, `同「${esc(exName(below.id))}」做超級組`)}</button>` : ''}
      ${canRule(it.id) ? `<button type="button" class="ghost" id="ruleBtn">${t('How the next weight is worked out', '下次重量點計')}</button>` : ''}
      <button type="button" class="ghost danger" id="dropEx">${t('Take it off today', '今日唔做，移除')}</button></form>`;
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const v = box.querySelector('#exNote').value.trim(), btn = box.querySelector('button:not([type])'); btn.disabled = true;
      try { await api.setExerciseNote(user.id, it.id, v); if (v) notes[it.id] = v; else delete notes[it.id]; box.remove(); draw(); } catch (err) { btn.disabled = false; toast(err.message); }
    };
    box.querySelector('#ssBtn')?.addEventListener('click', () => {
      it.ss = !it.ss; if (!it.ss) delete it.ss;
      // in a workout day, remember it for next time
      const list = pickedDay()?.items, k = list ? list.findIndex(x => x.id === it.id) : -1;
      if (k >= 0 && list[k + 1]?.id === below?.id) { if (it.ss) list[k].ss = true; else delete list[k].ss; api.savePlan(user.id, cleanPlan(fullPlan)).catch(showError); }
      box.remove(); keep(); draw();
    });
    box.querySelector('#ruleBtn')?.addEventListener('click', () => { box.remove(); ruleSheet(user, it.id, exName(it.id), fullPlan, planRange(it.id), draw); });
    box.querySelector('#dropEx').onclick = () => { if (draft.items[i - 1]) delete draft.items[i - 1].ss; draft.items.splice(i, 1); box.remove(); keep(); draw(); };
    document.body.append(box);
  }

  // ---- saving: automatic. A few seconds after you tick (or change) sets, today's ticked sets are
  // written to the database (replacing today's record, so saving again is harmless). Unticked rows
  // stay on this phone only; climbing rows count once ticked or once you've picked their grade.
  function rowsToSave() {
    const rows = [], warm = [];
    for (const it of draft.items) {
      let n = 0;
      for (const s of it.sets) {
        const counts = it.fromSave ? true : isClimb(it.id) ? (s.done || s.touched) : s.done;
        if (!counts) continue;
        if (isClimb(it.id) ? s.kg == null : !(s.reps >= 1) && !(s.kg > 0)) continue;
        if (!(+s.kg >= 0) || !(Number.isInteger(+s.reps) && +s.reps >= 0)) return { bad: it.id };
        if (s.kind === 'warm') { warm.push({ e: it.id, kg: +s.kg || 0, reps: +s.reps }); continue; }
        rows.push({ exercise_id: it.id, set_no: ++n, weight_kg: +s.kg || 0, reps: +s.reps, kind: s.kind || null, rir: s.rir ?? null });
      }
    }
    return { rows, warm };
  }
  let saveTimer = 0, saving = false, again = false, lastSaved = draft.savedKey || null;
  const announced = new Set(draft.announced || []);
  function saveStateText() {
    if (saveState === 'saving') return t('Saving…', '儲存緊…');
    if (saveState === 'offline') return t('Not saved yet, no signal. Retrying…', '未儲存，冇網，會再試…');
    if (saveState === 'bad') return t('Check the numbers to save', '檢查吓啲數字先儲存到');
    return lastSaved ? t('✓ Ticked sets saved', '✓ 已剔嘅組已自動儲存') : t('Ticked sets save by themselves', '剔咗嘅組會自動儲存');
  }
  let saveState = 'idle';
  const showState = s => { saveState = s; const el = $app().querySelector('#saveState'); if (el) el.textContent = saveStateText(); };
  function autosave(delay = 2500) { clearTimeout(saveTimer); saveTimer = setTimeout(doSave, delay); }
  async function doSave() {
    if (saving) { again = true; return; }
    const { rows, warm, bad } = rowsToSave();
    if (bad) { showState('bad'); return; }
    const key = JSON.stringify([rows, warm]);
    if (key === lastSaved) return showState('idle');
    if (!rows.length && !lastSaved) return;              // nothing ticked yet: don't make an empty workout
    saving = true; showState('saving');
    try {
      await api.saveWorkout(user.id, rows, warm);
      lastSaved = key; draft.savedKey = key;
      // new bests, once each
      const prs = [...new Set(rows.map(r => r.exercise_id))]
        .map(id => ({ id, now: Math.max(...rows.filter(r => r.exercise_id === id && r.reps >= 1).map(r => r.weight_kg), 0), before: prOf(past(id)).kg }))
        .filter(p => p.before > 0 && p.now > p.before && !announced.has(`${p.id}:${p.now}`));
      prs.forEach(p => announced.add(`${p.id}:${p.now}`));
      // rep PRs: no heavier weight, but your best estimated one-rep max (more reps at a weight) — counts on a plateau too
      const e1 = (w, r) => (r <= 1 ? w : w * (1 + r / 30));
      const repPrs = [...new Set(rows.map(r => r.exercise_id))].filter(id => !isClimb(id) && !isTimed(id) && !prs.some(p => p.id === id)).map(id => {
        const mine = rows.filter(r => r.exercise_id === id && r.reps >= 1 && r.reps <= 30 && r.weight_kg > 0);
        if (!mine.length) return null;
        const best = mine.reduce((a, r) => (e1(r.weight_kg, r.reps) > e1(a.weight_kg, a.reps) ? r : a));
        const before = Math.max(0, ...past(id).flatMap(s => s.sets).filter(x => x.reps >= 1 && x.reps <= 30 && x.kg > 0).map(x => e1(x.kg, x.reps)));
        return before > 0 && e1(best.weight_kg, best.reps) > before + 0.01 ? { id, kg: best.weight_kg, reps: best.reps } : null;
      }).filter(p => p && !announced.has(`rep:${p.id}:${p.kg}x${p.reps}`));
      repPrs.forEach(p => announced.add(`rep:${p.id}:${p.kg}x${p.reps}`));
      draft.announced = [...announced];
      saveDraft(user.id, draft);
      if (repPrs.length && !prs.length) toast(t(`Rep PR: ${repPrs.map(p => `${exName(p.id)} ${kg(p.kg)} × ${p.reps}`).join(', ')} 💪${gameOn() ? ' +10 💧' : ''}`, `次數 PR：${repPrs.map(p => `${exName(p.id)} ${kg(p.kg)} × ${p.reps}`).join('、')} 💪${gameOn() ? ' +10 💧' : ''}`));
      if (prs.length) toast(t(`New PR: ${prs.map(p => `${exName(p.id)} ${amt(p.id, p.now)}`).join(', ')} 🏆${gameOn() ? ` +${prs.length * 10} 💧` : ''}`, `破咗 PR：${prs.map(p => `${exName(p.id)} ${amt(p.id, p.now)}`).join('、')} 🏆${gameOn() ? ` +${prs.length * 10} 💧` : ''}`));
      showState('idle');
    } catch { showState('offline'); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, 20000); }
    saving = false;
    if (again) { again = false; doSave(); }
  }
  addEventListener('online', () => { if (saveState === 'offline') doSave(); }, { once: true });

  draw();
}

// Bottom sheet to pick an exercise: search + body part filter. Also used by the Me page.
export function picker(onPick, only) {
  const box = document.createElement('div');
  box.className = 'sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('Add exercise', '加動作'));
  let cat = '', q = '';
  const pool = only ? EXERCISES.filter(([id]) => only.includes(id)) : EXERCISES;
  const list = () => pool.filter(([id, en, zh, c]) => (!cat || c === cat) && (!q || searchText(id).includes(q)));
  function draw() {
    box.innerHTML = `<div class="sheet-in">
      <div class="ex-head"><h3>${t('Pick an exercise', '揀動作')}</h3><button class="ghost x" id="close" aria-label="${t('Close', '關閉')}">✕</button></div>
      <input id="q" placeholder="${t('Search, e.g. bench', '搜尋，例如 臥推')}" value="${esc(q)}" autocomplete="off" aria-label="${t('Search', '搜尋')}">
      <div class="chips"><button data-c="" class="${cat ? '' : 'on'}">${t('All', '全部')}</button>${Object.keys(CATS).map(k => `<button data-c="${k}" class="${cat === k ? 'on' : ''}">${esc(catName(k))}</button>`).join('')}</div>
      <ul class="pick">${list().map(([id, , , , equip]) => `<li><button data-id="${id}"><b>${esc(exName(id))}</b> <span class="muted">${EX[id].custom ? esc(EX[id].mine ? t('Added by you', '你加嘅') : t('Added by your group', 'Group 加嘅')) : `${esc(exSub(id))} · ${esc(equipName(equip))}`}</span></button></li>`).join('') || `<li class="muted">${t('No match', '搵唔到')}</li>`}
        <li><button class="add-own" id="addown">+ ${q ? t(`Add “${esc(q)}” as your own exercise`, `將「${esc(q)}」加做自己嘅動作`) : t('Add your own exercise', '加自己嘅動作')}</button></li>
        <li><button class="add-own quiet" id="askex">${t('Request it with a 3D demo', '請求加入動作庫（連 3D 示範）')}</button></li></ul>
    </div>`;
    box.querySelector('#close').onclick = () => box.remove();
    const qi = box.querySelector('#q');
    qi.oninput = () => { q = qi.value.trim().toLowerCase(); const pos = qi.selectionStart; draw(); const n = box.querySelector('#q'); n.focus(); n.setSelectionRange(pos, pos); };
    box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = b.dataset.c; draw(); });
    box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { box.remove(); onPick(b.dataset.id); });
    box.querySelector('#askex').onclick = async () => {
      box.hidden = true;
      const sent = await requestSheet({ name: box.querySelector('#q').value.trim() });
      box.hidden = false;
      if (sent) { box.remove(); note(t('Request sent. Check the library to see when it’s added.', '請求已送出。加咗之後喺動作庫睇得到。')); }
    };
    box.querySelector('#addown').onclick = async () => {
      const user = await api.currentUser(); if (!user) return;
      const raw = box.querySelector('#q').value.trim();
      box.hidden = true;
      const made = await addCustomSheet(user, { name: raw });
      if (!made) { box.hidden = false; return; }
      box.remove();
      if (made.kind !== 'minutes') onPick(made.id);
      else { window.dispatchEvent(new HashChangeEvent('hashchange')); setTimeout(() => note(t('Added. Log it in the Cardio card below.', '加咗。喺下面嘅有氧卡記錄。')), 400); }
    };
  }
  draw();
  document.body.append(box);
  box.querySelector('#q').focus();
}

// ---------- progress ----------
export function spark(values, label) {
  const pts = values.filter(k => k > 0);
  if (pts.length < 2) return '';
  const W = 300, H = 64, lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const xy = pts.map((k, i) => [8 + i * (W - 16) / (pts.length - 1), H - 8 - (k - lo) / span * (H - 16)]);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    <polyline points="${xy.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2"/>
    ${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="var(--accent)"/>`).join('')}</svg>`;
}

// a groupmate's lifts (your own are on the Progress tab, progress.js)
export async function progressScreen(user, who) {
  const uid = who, weekStart = api.ukWeekStart();
  const [profile, rows] = await Promise.all([api.getProfile(uid), api.liftHistory(uid)]);
  const sessions = bySession(rows);
  const order = Object.keys(sessions).sort((a, b) => sessions[b].at(-1).date.localeCompare(sessions[a].at(-1).date));
  const total = BIG_FOUR.reduce((s, id) => s + prOf(sessions[id] || []).kg, 0);
  const days = new Set(rows.map(r => r.performed_on)).size;
  $app().innerHTML = `
    <header class="page-head"><div><h2>${t(`${esc(profile.display_name)}’s progress`, `${esc(profile.display_name)} 嘅進度`)}</h2>
      <p class="muted">${t(`${days} workout${days === 1 ? '' : 's'} logged`, `記錄咗 ${days} 次訓練`)}</p></div></header>
    <section class="card" id="teamCard" hidden></section>
    ${coverageHtml(coverage(rows, weekStart))}
    <section class="card"><h3>${t('Personal bests', '個人最佳')}</h3>
      <div class="pbs">${BIG_FOUR.map(id => { const p = prOf(sessions[id] || []); return `<div><span class="muted">${esc(exName(id))}</span><b>${p.kg ? kg(p.kg) : '—'}</b></div>`; }).join('')}
        <div class="total"><span class="muted">${t('Total', '總和')}</span><b>${total ? kg(total) : '—'}</b></div></div></section>
    ${order.length ? order.map(id => {
      const list = sessions[id], pr = prOf(list), last = list.at(-1);
      const series = list.map(s => bestKg(s.sets));
      return `<section class="card"><div class="ex-head"><button class="ex-name" data-open="${id}"><h3>${esc(exName(id))}</h3><span class="muted">${esc(exSub(id))} · ${t('details', '詳情')} ›</span></button>
          <div class="pr"><span class="muted">${isClimb(id) ? t('Hardest', '最難') : 'PR'}</span><b>${pr.kg || (isClimb(id) && pr.date) ? amt(id, pr.kg) : '—'}</b></div></div>
        ${spark(series, isClimb(id) ? t(`Hardest topped per session, ${vGrade(series[0])} to ${vGrade(series.at(-1))}`, `每次頂到最難，由 ${vGrade(series[0])} 到 ${vGrade(series.at(-1))}`) : t(`Best set per session, ${kg(series[0])} to ${kg(series.at(-1))}`, `每次最重一組，由 ${kg(series[0])} 到 ${kg(series.at(-1))}`))}
        <p class="muted">${t('Last', '上次')} (${esc(fmtDay(last.date))}): ${esc(setsText(last.sets, id))} · ${t(`${list.length} session${list.length === 1 ? '' : 's'}`, `${list.length} 次`)}</p></section>`;
    }).join('') : `<section class="card empty"><p class="muted">${t('Nothing logged yet.', '仲未有記錄。')}</p></section>`}`;
  $app().querySelectorAll('[data-open]').forEach(b => b.onclick = () => openExercise(user, b.dataset.open, 'prog', uid));
  const tc = $app().querySelector('#teamCard'); if (tc && gameOn()) mountTeamCard(tc, uid, false);
}

