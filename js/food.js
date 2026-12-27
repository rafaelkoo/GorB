// The Food tab: what you ate, against your own daily targets. Private, no AI: search, your usual foods,
// your own foods, or just a number of calories.
import * as api from './supa.js';
import { t, fmtDay } from './i18n.js';
import { esc, render, showError, toast } from './ui.js';
import { FOODS, ukFoods, searchFoods } from './fooddata.js';
import { foodTargets } from './me.js';
import { gymDays, LIFE } from './energy.js';
import { setFoodState } from './gamestate.js';
import { shrinkPhoto } from './camera.js';
import { foodCam } from './foodcam.js';
import { ICON } from './icons.js';

import { getKey, saveKey, dropKey, askOwn } from './gemini.js';


// Android can close the page while the gallery or camera app is open. This note survives that, so the person comes
// back to the photo sheet and an explanation, not to a page that seems to have ignored them.
const AWAY = 'gob_photo_away', away = {
  set(meal) { try { sessionStorage.setItem(AWAY, JSON.stringify({ meal, at: Date.now() })); } catch { /* no reminder then */ } },
  clear() { try { sessionStorage.removeItem(AWAY); } catch { /* same */ } },
  take() { try { const x = JSON.parse(sessionStorage.getItem(AWAY)); away.clear(); return x && MEALS[x.meal] && Date.now() - x.at < 6e5 ? x.meal : null; } catch { return null; } }
};

let photoOn = null;   // may this person use the photo estimate? asked once per visit

const MEALS = { breakfast: ['Breakfast', '早餐'], lunch: ['Lunch', '午餐'], dinner: ['Dinner', '晚餐'], snack: ['Snacks', '小食'] };
let lostPhoto = away.take();   // read once, when the app loads
const mealName = m => t(...MEALS[m]);
const plus = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nowMeal = () => { const h = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }).format(new Date()); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h >= 17 && h < 23 ? 'dinner' : 'snack'; };
const num = v => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? null : Number(s); };
const r0 = n => Math.round(n).toLocaleString('en-GB'), r1 = n => Math.round(n * 10) / 10;
const sum = list => list.reduce((a, e) => ({ kcal: a.kcal + +e.kcal, protein: a.protein + +e.protein, carbs: a.carbs + +e.carbs, fat: a.fat + +e.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
const foodName = f => (f.own ? f.zh : t(f.en, f.zh));
const forGrams = (f, g) => ({ kcal: r1(f.kcal * g / 100), protein: r1(f.p * g / 100), carbs: r1(f.c * g / 100), fat: r1(f.f * g / 100) });
// your own foods are stored per serving; everything else on this page works per 100 g
const ownFood = m => ({ id: `my_${m.id}`, own: m, zh: m.name, en: m.name, kcal: m.kcal / m.serving_g * 100, p: m.protein / m.serving_g * 100, c: m.carbs / m.serving_g * 100, f: m.fat / m.serving_g * 100, portions: [{ unit: ['serving', '份'], g: +m.serving_g }], hay: m.name.toLowerCase() });

function sheet(label, html) {
  const box = document.createElement('div'); box.className = 'sheet';
  box.innerHTML = `<div class="sheet-in tall" role="dialog" aria-label="${esc(label)}">${html}</div>`;
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  document.body.append(box); return box;
}
const head = (title, sub = '') => `<div class="ex-head"><div><h3>${title}</h3>${sub ? `<span class="muted small">${sub}</span>` : ''}</div><button type="button" class="ghost x" data-close aria-label="${t('Close', '關閉')}">✕</button></div>`;

export async function foodScreen(user, dayArg) {
  const today = api.ukToday(), day = /^\d{4}-\d\d-\d\d$/.test(dayArg || '') && dayArg <= today ? dayArg : today;
  const from = plus(day < plus(today, -30) ? day : today, -30);
  let entries, mine, settings, body, weights, visits, prof;
  try { [entries, mine, settings, body, weights, visits, prof] = await Promise.all([api.foodEntries(user.id, from), api.myFoods(user.id), api.foodSettings(user.id), api.bodyProfile(user.id), api.weights(user.id), api.checkinDates(user.id).catch(() => []), api.getProfile(user.id).catch(() => null)]); }
  catch (err) { render(`<section class="card"><p>${t('The food log couldn’t load. Check your signal and try again.', '載入唔到飲食記錄。檢查吓網絡再試。')}</p></section>`); showError(err); return; }
  const weight = weights.at(-1) ? +weights.at(-1).weight_kg : null, tg = foodTargets(body || {}, weight, settings || {}, gymDays(visits, prof?.days_per_week, today), today);
  const goal = tg.pro?.goal, why = settings?.protein_target ? `<p class="muted small">${t('Your own target', '你自己定嘅目標')}</p>`
    : tg.pro ? `<p class="muted small">${tg.pro.kg} kg${tg.pro.capped ? t(' (weight at BMI 30)', '（BMI 30 嘅體重）') : ''} × ${tg.pro.per} g${goal ? t(`, for: ${goal.en.toLowerCase()}`, `，目標：${goal.zh}`) : ` · <a class="link" href="#/me">${t('Pick a goal to fine-tune it', '揀返個目標會準啲')} ›</a>`}</p>` : '';
  const own = mine.map(ownFood), isToday = day === today, addTo = nowMeal();
  const again = async (d = day) => { const y = scrollY; await foodScreen(user, d); scrollTo(0, y); };

  // a new row for an entry; the numbers go in with it
  const add = async (rows, msg) => { try { await api.addFood(rows.map(r => ({ user_id: user.id, day, ...r }))); await again(); toast(msg); return true; } catch (err) { showError(err); return false; } };

  // eaten most often in the last month, newest amount
  const usual = () => {
    const by = new Map();
    for (const e of entries) { const k = `${e.name}|${e.grams || ''}`; const x = by.get(k) || { n: 0, e }; x.n++; x.e = e; by.set(k, x); }
    return [...by.values()].sort((a, b) => b.n - a.n || b.e.created_at.localeCompare(a.e.created_at)).slice(0, 8).map(x => x.e);
  };
  const list = entries.filter(e => e.day === day), tot = sum(list), left = tg.kcal ? tg.kcal - tot.kcal : null;
  const bar = (v, max, cls = '') => `<span class="bar food-bar ${cls}" role="img" aria-label="${Math.round(v)} / ${max}"><i style="width:${Math.min(100, Math.round(v / max * 100))}%"></i></span>`;
  const week = Array.from({ length: 7 }, (_, i) => { const d = plus(day < plus(today, -6) ? day : today, i - 6); return { d, k: sum(entries.filter(e => e.day === d)).kcal }; });
  const logged = week.filter(w => w.k > 0 && w.d !== today), top = Math.max(tg.kcal || 0, ...week.map(w => w.k), 1);
  const wd = d => t(new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2), '日一二三四五六'[new Date(`${d}T12:00:00Z`).getUTCDay()]);
  const freq = usual();

  const el = render(`
    <header class="page-head"><div><h2>${t('Food', '飲食')}</h2><p class="muted">${t('Only you see this page', '呢頁得你自己睇到')}</p></div>
      <nav class="cal-nav" aria-label="${t('Day', '日子')}"><a class="icon-btn" href="#/food/${plus(day, -1)}" aria-label="${t('Day before', '前一日')}">‹</a><button class="icon-btn" id="calBtn" aria-label="${t('Choose a day on the calendar', '喺月曆揀日子')}">${ICON.cal(20)}</button>${isToday ? '' : `<a class="icon-btn" href="#/food/${plus(day, 1)}" aria-label="${t('Day after', '後一日')}">›</a>`}</nav></header>
    <section class="card food-sum">
      <div class="card-head"><h3>${isToday ? t('Today', '今日') : esc(fmtDay(day))}</h3><button class="link-btn" id="targets">${t('Targets', '每日目標')} ›</button></div>
      ${tg.kcal ? `<p class="big-num"><span data-count="${Math.round(Math.abs(left))}">${r0(Math.abs(left))}</span><small>kcal ${left >= 0 ? t('left', '剩返') : t('over', '多咗')}<br>${r0(tot.kcal)} / ${r0(tg.kcal)}</small></p>${bar(tot.kcal, tg.kcal)}<button class="link-btn how" id="how">${!tg.e || tg.e.asked ? t('How this is worked out', '點計出嚟') : t('Two quick questions make this fit you', '答兩條問題，個目標會準啲')} ›</button>`
        : `<p class="big-num"><span>${r0(tot.kcal)}</span><small>kcal</small></p>${tg.minor ? '' : `<p class="muted small">${t('Add your height, age and weight for a daily target, or set your own.', '填埋身高、年齡同體重就計到每日目標，或者自己定。')} <a class="link" href="#/me">${t('My details', '我嘅資料')} ›</a></p>`}`}
      ${!weight && !tg.minor && !settings?.protein_target ? `<form id="kgForm" class="kg-form"><p><b>${t('How much protein do you need?', '你一日要幾多蛋白質？')}</b></p><div class="kg-row"><input id="kg" inputmode="decimal" placeholder="${t('Your weight, kg', '你嘅體重 kg')}" aria-label="${t('Your weight in kg', '你嘅體重 kg')}"><button class="ghost">${t('Work it out', '計吓')}</button></div></form>` : ''}
      ${tg.protein ? `<div class="card-head"><b>${t('Protein', '蛋白質')} ${r0(tot.protein)} g</b><span class="muted small">${tot.protein >= tg.protein ? t('Target hit', '夠喇') : t(`${r0(tg.protein - tot.protein)} g to go`, `仲差 ${r0(tg.protein - tot.protein)} g`)}</span></div>${bar(tot.protein, tg.protein, 'pro')}${why}` : `<p><b>${t('Protein', '蛋白質')} ${r0(tot.protein)} g</b></p>`}
      <p class="muted small">${t('Carbs', '碳水')} ${r0(tot.carbs)} g · ${t('Fat', '脂肪')} ${r0(tot.fat)} g</p>
      <button id="find">${t('Add food', '加食物')}</button>
      <button class="ghost" id="shot" ${tg.minor ? 'hidden' : ''}>${ICON.camera(20)} ${t('Estimate from a photo', '影相估熱量')}</button>
    </section>
    ${freq.length ? `<section class="card"><h3>${t('Usual', '成日食')}</h3><p class="muted small">${t(`One tap adds it to ${mealName(addTo).toLowerCase()}`, `一撳就加入${mealName(addTo)}`)}</p>
      <div class="chips wrap">${freq.map((e, i) => `<button data-usual="${i}">+ ${esc(e.name)}${e.grams ? ` ${+e.grams}g` : ''}</button>`).join('')}</div></section>` : ''}
    ${Object.keys(MEALS).map(m => { const rows = list.filter(e => e.meal === m), y = entries.filter(e => e.day === plus(day, -1) && e.meal === m);
      return `<section class="card meal"><div class="card-head"><h3>${mealName(m)}</h3><span class="muted small">${rows.length ? `${r0(sum(rows).kcal)} kcal · ${t('protein', '蛋白質')} ${r0(sum(rows).protein)} g` : ''}</span><button class="ghost x" data-add="${m}" aria-label="${t(`Add to ${mealName(m)}`, `加入${mealName(m)}`)}">+</button></div>
        ${rows.map(e => `<button class="food-row" data-edit="${e.id}"><span><b>${esc(e.name)}</b><small class="muted">${e.grams ? `${+e.grams} g · ` : ''}${t('protein', '蛋白質')} ${r0(e.protein)} g</small></span><span>${r0(e.kcal)}<small class="muted"> kcal</small></span></button>`).join('')}
        ${!rows.length && y.length ? `<button class="ghost" data-copy="${m}">${t(`Same as the day before (${r0(sum(y).kcal)} kcal)`, `同前一日一樣（${r0(sum(y).kcal)} kcal）`)}</button>` : ''}</section>`; }).join('')}
    <section class="card"><div class="card-head"><h3>${t('Last 7 days', '最近 7 日')}</h3>${logged.length ? `<span class="muted small">${t(`Average ${r0(logged.reduce((a, w) => a + w.k, 0) / logged.length)} kcal`, `平均 ${r0(logged.reduce((a, w) => a + w.k, 0) / logged.length)} kcal`)}</span>` : ''}</div>
      <div class="food-week">${week.map(w => `<a href="#/food/${w.d}" class="${w.d === day ? 'on' : ''}" aria-label="${esc(fmtDay(w.d))}: ${r0(w.k)} kcal"><b>${w.k ? r0(w.k) : ''}</b><i style="height:${Math.round(w.k / top * 70) + 2}px"></i><span>${wd(w.d)}</span></a>`).join('')}</div>
      <p class="muted small">${t('The average leaves out today and days with nothing logged.', '平均數唔計今日同冇記錄嘅日子。')}</p></section>
    <p class="muted small">${t('Numbers are approximate. A general guide, not medical advice.', '數字係約數，一般參考，唔係醫療建議。')}</p>`);

  el.querySelector('#find').onclick = () => finder(isToday ? addTo : 'lunch');
  el.querySelector('#targets').onclick = targetSheet;
  if (lostPhoto) { const back = lostPhoto; lostPhoto = null; if (getKey(user.id)) setTimeout(() => photoSheet(back, true)); }   // after the rest of this page is set up
  el.querySelector('#calBtn').onclick = calSheet;
  el.querySelector('#how')?.addEventListener('click', howSheet);
  el.querySelector('#shot').onclick = () => openPhoto(isToday ? addTo : 'lunch');
  if (photoOn === null) { photoOn = false; api.foodPhotoOn().then(v => { photoOn = v; }); }
  el.querySelector('#kgForm')?.addEventListener('submit', async e => {
    e.preventDefault(); const v = num(el.querySelector('#kg').value);
    if (!(v >= 30 && v <= 300)) return toast(t('Pick 30 to 300 kg.', '請填 30 至 300 kg。'));
    try { await api.logWeight(user.id, v); await again(); toast(t('Weight logged. Only you see it unless you share it.', '記錄咗體重。除非你分享，否則得你睇到。')); } catch (err) { showError(err); }
  });
  el.querySelectorAll('[data-add]').forEach(b => b.onclick = () => finder(b.dataset.add));
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editSheet(list.find(e => e.id === b.dataset.edit)));
  const copyOf = (e, meal) => ({ meal, name: e.name, food_id: e.food_id, grams: e.grams, kcal: +e.kcal, protein: +e.protein, carbs: +e.carbs, fat: +e.fat, source: e.source });
  el.querySelectorAll('[data-usual]').forEach(b => b.onclick = async () => { b.disabled = true; const e = freq[+b.dataset.usual], m = isToday ? addTo : e.meal; if (!await add([copyOf(e, m)], t(`Added to ${mealName(m).toLowerCase()}`, `加咗入${mealName(m)}`))) b.disabled = false; });
  el.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { b.disabled = true; const m = b.dataset.copy; if (!await add(entries.filter(e => e.day === plus(day, -1) && e.meal === m).map(e => copyOf(e, m)), t('Copied', '抄咗過嚟'))) b.disabled = false; });

  // ---------- search ----------
  function finder(meal) {
    let uk = [];
    const box = sheet(t('Add food', '加食物'), `${head(t(`Add to ${mealName(meal).toLowerCase()}`, `加入${mealName(meal)}`))}
      <input id="fq" type="search" placeholder="${t('Search, e.g. rice, char siu', '搜尋，例如：白飯、叉燒')}" aria-label="${t('Search foods', '搜尋食物')}" autocomplete="off">
      <div class="row"><button class="ghost" id="newOwn">${t('My own food', '自己加食物')}</button><button class="ghost" id="quick">${t('Just calories', '淨係入熱量')}</button></div>
      <div id="fl"></div>`);
    const q = box.querySelector('#fq'), fl = box.querySelector('#fl');
    const row = (f, i) => `<button class="food-row" data-i="${i}"><span><b>${esc(foodName(f))}</b><small class="muted">${f.own ? t('Your food', '你加嘅') : f.uk ? t('UK food table', '英國官方資料') : t('Approximate', '約數')} · ${t('protein', '蛋白質')} ${r0(f.p)} g</small></span><span>${r0(f.kcal)}<small class="muted"> kcal/100g</small></span></button>`;
    const draw = () => {
      const hits = q.value.trim() ? searchFoods(q.value, [own, FOODS, uk]) : own;
      fl.innerHTML = hits.map(row).join('') || (q.value.trim() ? `<p class="muted">${t('No match. Add it as your own food, or just put in the calories.', '搵唔到。可以自己加，或者淨係入熱量。')}</p>` : '');
      fl.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { box.remove(); amountSheet(hits[+b.dataset.i], meal); });
    };
    q.oninput = draw; draw(); q.focus();
    ukFoods().then(x => { uk = x; if (document.body.contains(box) && q.value.trim()) draw(); });
    box.querySelector('#newOwn').onclick = () => { box.remove(); ownSheet(meal, q.value.trim()); };
    box.querySelector('#quick').onclick = () => { box.remove(); quickSheet(meal, q.value.trim()); };
  }

  const mealChips = m => `<div class="chips wrap" role="group" aria-label="${t('Meal', '邊餐')}">${Object.keys(MEALS).map(k => `<button type="button" data-meal="${k}" class="${k === m ? 'on' : ''}" aria-pressed="${k === m}">${mealName(k)}</button>`).join('')}</div>`;
  const wireMeal = (box, get, set) => box.querySelectorAll('[data-meal]').forEach(b => b.onclick = () => { set(b.dataset.meal); box.querySelectorAll('[data-meal]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });

  // ---------- how much ----------
  function amountSheet(f, meal, entry = null) {
    let g = entry ? +entry.grams : f.portions[0]?.g || 100, m = meal;
    const box = sheet(foodName(f), `${head(esc(entry?.name || foodName(f)))}
      ${f.portions.length ? `<div class="chips wrap">${f.portions.flatMap(p => [p, ...(f.portions.length === 1 ? [{ ...p, n: 2 }] : [])]).map(p => `<button type="button" data-g="${p.g * (p.n || 1)}">${p.n || 1} ${esc(t(...p.unit))} · ${p.g * (p.n || 1)} g</button>`).join('')}</div>` : ''}
      <div class="gram-row"><button type="button" class="ghost" data-step="-1" aria-label="${t('Less', '少啲')}">−</button><label><input id="g" inputmode="decimal" aria-label="${t('Grams', '克數')}"><span>g</span></label><button type="button" class="ghost" data-step="1" aria-label="${t('More', '多啲')}">+</button></div>
      <p class="food-live" id="live" aria-live="polite"></p>${mealChips(m)}
      <button id="save">${entry ? t('Save', '儲存') : t('Add', '加入')}</button>${entry ? `<button class="ghost danger" id="del">${t('Delete', '刪除')}</button>` : ''}
      ${f.own && !entry ? `<button class="ghost danger" id="delOwn">${t('Delete this food from my list', '喺我嘅清單刪除呢樣食物')}</button>` : ''}`);
    const inp = box.querySelector('#g'), live = () => { const x = forGrams(f, g || 0); box.querySelector('#live').innerHTML = `<b>${r0(x.kcal)}</b> kcal · ${t('protein', '蛋白質')} ${r0(x.protein)} g · ${t('carbs', '碳水')} ${r0(x.carbs)} g · ${t('fat', '脂肪')} ${r0(x.fat)} g`; box.querySelectorAll('[data-g]').forEach(b => b.classList.toggle('on', +b.dataset.g === g)); box.querySelector('#save').disabled = !(g > 0 && g <= 5000); };
    const set = v => { g = v; inp.value = v; live(); };
    set(g); inp.oninput = () => { g = num(inp.value) || 0; live(); };
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => set(+b.dataset.g));
    box.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const st = g < 30 ? 1 : g < 100 ? 5 : 10; set(Math.max(1, Math.round(g / st) * st + st * +b.dataset.step)); });
    wireMeal(box, () => m, v => { m = v; });
    box.querySelector('#save').onclick = async e => {
      e.currentTarget.disabled = true; const n = { meal: m, grams: r1(g), ...forGrams(f, g) };
      if (entry) return change(box, () => api.updateFood(entry.id, n), t('Saved', '儲存咗'));
      if (await add([{ ...n, name: foodName(f).slice(0, 80), food_id: f.id, source: f.own ? 'own' : 'search' }], t(`Added to ${mealName(m).toLowerCase()}`, `加咗入${mealName(m)}`))) box.remove(); else live();
    };
    box.querySelector('#del')?.addEventListener('click', () => change(box, () => api.deleteFood(entry.id), t('Deleted', '刪除咗')));
    box.querySelector('#delOwn')?.addEventListener('click', e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('Tap again to delete. Past days keep their numbers.', '再撳一次就刪除，以前嘅記錄會留低。'); return; } change(box, () => api.deleteMyFood(f.own.id), t('Deleted', '刪除咗')); });
  }
  const change = async (box, act, msg) => { try { await act(); box.remove(); await again(); toast(msg); } catch (err) { box.remove(); showError(err); } };

  // an entry on the page: change the amount, the meal, or take it off
  function editSheet(e) {
    if (e.grams) { const k = 100 / e.grams; const base = [...own, ...FOODS].find(f => f.id === e.food_id); return amountSheet({ zh: e.name, en: e.name, kcal: e.kcal * k, p: e.protein * k, c: e.carbs * k, f: e.fat * k, portions: base?.portions || [] }, e.meal, e); }
    quickSheet(e.meal, e.name, e);
  }

  const field = (id, label, v = '', extra = '') => `<label class="field">${label}<input id="${id}" value="${esc(v)}" autocomplete="off" ${extra}></label>`;
  const dec = 'inputmode="decimal"';
  // ---------- just a number ----------
  function quickSheet(meal, name = '', entry = null) {
    let m = meal;
    const box = sheet(t('Just calories', '淨係入熱量'), `<form>${head(entry ? esc(entry.name) : t('Just calories', '淨係入熱量'))}
      ${field('qn', t('What was it? (optional)', '係咩嚟？（可以唔填）'), entry?.name ?? name, 'maxlength="80"')}<div class="grid2">${field('qk', 'kcal', entry ? +entry.kcal : '', dec + ' required')}${field('qp', t('Protein g (optional)', '蛋白質 g（可以唔填）'), entry ? +entry.protein : '', dec)}</div>
      ${mealChips(m)}<button>${entry ? t('Save', '儲存') : t('Add', '加入')}</button>${entry ? `<button type="button" class="ghost danger" id="del">${t('Delete', '刪除')}</button>` : ''}</form>`);
    wireMeal(box, () => m, v => { m = v; });
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const k = num(box.querySelector('#qk').value), p = num(box.querySelector('#qp').value) ?? 0;
      if (!(k >= 0 && k <= 10000) || !(p >= 0 && p <= 500)) return bad(box, t('Check the numbers: calories 0–10,000, protein 0–500 g.', '檢查吓數字：熱量 0 至 10,000，蛋白質 0 至 500 g。'));
      const n = { meal: m, name: box.querySelector('#qn').value.trim() || t('Quick add', '快速記錄'), kcal: r1(k), protein: r1(p) };
      if (entry) return change(box, () => api.updateFood(entry.id, n), t('Saved', '儲存咗'));
      if (await add([{ ...n, carbs: 0, fat: 0, grams: null, food_id: null, source: 'quick' }], t(`Added to ${mealName(m).toLowerCase()}`, `加咗入${mealName(m)}`))) box.remove();
    };
    box.querySelector('#del')?.addEventListener('click', () => change(box, () => api.deleteFood(entry.id), t('Deleted', '刪除咗')));
  }
  const bad = (box, msg) => { box.querySelector('.error')?.remove(); const p = document.createElement('p'); p.className = 'error'; p.setAttribute('role', 'alert'); p.textContent = msg; box.querySelector('.ex-head').after(p); };

  // ---------- your own food, from the label ----------
  function ownSheet(meal, name = '') {
    const box = sheet(t('My own food', '自己加食物'), `<form>${head(t('My own food', '自己加食物'), t('Copy one serving from the label', '跟包裝抄一份嘅數字'))}
      ${field('on', t('Name', '名'), name, 'maxlength="80" required')}<div class="grid2">${field('og', t('One serving, g or ml', '一份幾多 g 或者 ml'), '', dec + ' required')}${field('ok', 'kcal', '', dec + ' required')}${field('op', t('Protein g', '蛋白質 g'), '', dec)}${field('oc', t('Carbs g', '碳水 g'), '', dec)}${field('of', t('Fat g', '脂肪 g'), '', dec)}</div>
      <button>${t('Save and choose the amount', '儲存，再揀份量')}</button></form>`);
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const v = id => num(box.querySelector('#' + id).value) ?? 0, f = { name: box.querySelector('#on').value.trim(), serving_g: r1(v('og')), kcal: r1(v('ok')), protein: r1(v('op')), carbs: r1(v('oc')), fat: r1(v('of')) };
      if (!f.name || !(f.serving_g > 0 && f.serving_g <= 3000) || !(f.kcal >= 0 && f.kcal <= 5000) || ![f.protein, f.carbs, f.fat].every(x => x >= 0 && x <= 500)) return bad(box, t('Check the numbers: a serving is 1–3,000 g and calories 0–5,000.', '檢查吓數字：一份係 1 至 3,000 g，熱量 0 至 5,000。'));
      // fat has the most energy, 9 kcal a gram: anything past that is a slip (usually kJ copied as kcal)
      if (f.kcal > f.serving_g * 9.3) return bad(box, t('That’s more calories than pure fat. Did you copy the kJ number?', '熱量高過純脂肪，係咪抄咗 kJ 嗰個數？'));
      const btn = box.querySelector('form > button'); btn.disabled = true;
      try { const row = await api.addMyFood({ user_id: user.id, ...f }); own.unshift(ownFood(row)); box.remove(); amountSheet(own[0], meal); } catch (err) { btn.disabled = false; bad(box, err.message); }
    };
  }

  // ---------- from a photo ----------
  // your own Gemini key first; otherwise the app's own estimator, for the people it is switched on for
  const openPhoto = meal => (getKey(user.id) || photoOn ? photoSheet(meal) : keySheet(meal));
  const KEYWHY = { key: ['Google didn’t accept that key. Copy the whole key and try again.', 'Google 唔接受呢條 key。複製成條再試。'], refused: ['Google turned that key down.', 'Google 拒絕咗呢條 key。'], busy: ['Google is busy. Try again in a minute.', 'Google 太忙，等一分鐘再試。'], net: ['No connection. Check your signal and try again.', '連唔到線，檢查吓網絡再試。'], store: ['This phone wouldn’t save the key. Private browsing may be on.', '部電話儲存唔到條 key，可能開咗私密瀏覽。'], quota: ['Google says this key is over its limit. Try again later.', 'Google 話呢條 key 用爆咗額度，遲啲再試。'] };
  function keySheet(meal) {
    const has = !!getKey(user.id), old = !(body?.age >= 18);
    const box = sheet(t('Your Gemini key', '你嘅 Gemini key'), `<form>${head(t('Photo estimates', '影相估熱量'), t('Uses your own Google Gemini key', '用你自己嘅 Google Gemini key'))}
      ${old ? `<p>${t('This is for 18 and over. Fill in your age on the Me page first.', '要滿 18 歲先用得，請先喺「我」頁填年齡。')} <a class="link" href="#/me" data-close>${t('My details', '我嘅資料')} ›</a></p>` : `
      ${has ? `<p>${t('A key is saved on this phone.', '呢部電話已經儲存咗一條 key。')}</p>` : ''}
      <ol class="key-steps"><li>${t('Open', '開')} <a class="link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>${t(' and sign in.', '，登入 Google。')}</li><li>${t('Tap Create API key and copy it.', '撳 Create API key，複製條 key。')}</li><li>${t('Paste it here.', '貼喺呢度。')}</li></ol>
      <label class="field">${has ? t('New key', '新 key') : t('API key', 'API key')}<input id="gk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
      <button>${t('Check and save', '檢查同儲存')}</button>${has ? `<button type="button" class="ghost danger" id="gkDel">${t('Remove key from this phone', '喺呢部電話刪除條 key')}</button>` : ''}
      <p class="muted small">${t('Like a password: never send it to anyone. It stays on this phone, goes only to Google, and is removed when you sign out. Our server never sees it.', '當密碼咁保管，唔好傳畀人。條 key 只留喺呢部電話，只會傳去 Google，登出就會刪除，我哋嘅伺服器睇唔到。')}</p>
      <p class="muted small">${t('Your Google account, its limits, any cost and', '你嘅 Google 帳戶、用量上限、費用同')} <a class="link" href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noopener">${t('Google’s terms', 'Google 條款')}</a> ${t('are between you and Google. For UK users, those terms ask apps to use the paid service.', '係你同 Google 之間嘅事。條款要求畀英國用戶用嘅 app 行付費服務。')}</p>`}</form>`);
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const inp = box.querySelector('#gk'), b = box.querySelector('form > button'); if (!inp) return;
      const label = b.textContent; b.disabled = true; b.textContent = t('Checking…', '檢查緊…');
      try { await saveKey(user.id, inp.value); box.remove(); toast(t('Key saved on this phone', '條 key 已儲存喺呢部電話')); photoSheet(meal); }
      catch (err) { b.disabled = false; b.textContent = label; bad(box, t(...(KEYWHY[err.code] || KEYWHY.net))); }
    };
    box.querySelector('#gkDel')?.addEventListener('click', () => { dropKey(user.id); box.remove(); toast(t('Key removed', 'Key 已刪除')); });
  }
  function photoSheet(meal, lost = false) {
    let m = meal, main = null, left = null, items = [], ate = 1, unsure = null, busy = false, goes = null;
    const box = sheet(t('Estimate from a photo', '影相估熱量'), `${head(t('Estimate from a photo', '影相估熱量'))}<div id="ps" class="photo-est"></div>`), ps = box.querySelector('#ps');
    const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
    const pick = (id, label, cam) => `<label class="file-btn">${label}<input type="file" id="${id}" accept="image/*" ${cam ? 'capture="environment"' : ''}></label>`, shoot = (id, label) => `<button type="button" class="ghost" id="${id}">${ICON.camera(20)} ${label}</button>`;
    let noCam = false;   // the in-app camera can't be used here: offer the phone's own camera instead
    const say = msg => bad(box, msg), clear = () => box.querySelector('.error')?.remove();
    const use = async (file, set, lab) => {
      clear(); ps.setAttribute('aria-busy', 'true'); if (lab) lab.dataset.wait = t('Opening…', '開緊…');
      try { const { full } = await shrinkPhoto(file); set({ data: await b64(full), url: URL.createObjectURL(full) }); start(); } catch (err) { say(err.message); }
      finally { ps.removeAttribute('aria-busy'); if (lab) delete lab.dataset.wait; }
    };
    const take = async (e, set) => { away.clear(); const f = e.target.files[0]; if (f) await use(f, set, e.target.closest('label')); e.target.value = ''; };
    const cam = async set => {
      clear();
      try { const shot = await foodCam(); if (shot && box.isConnected) await use(shot, set); }
      catch (err) { noCam = true; start(); say(err.code === 'blocked' ? t('The camera is blocked for this app. Allow it in Chrome’s site settings, or use the phone’s camera or a saved photo.', '相機俾 Chrome 封鎖咗。去 Chrome 網站設定允許，或者用電話相機、揀相。') : t('No camera could be opened here. Use the phone’s camera or a saved photo.', '開唔到相機。可以用電話相機，或者揀相。')); }
    };
    const WHY = { day: ['That’s your 5 photos for today. Search or type it in instead.', '今日 5 張用晒，可以改用搜尋或者自己入。'], month: ['The group’s photos for this month are used up.', '今個月嘅相片額度用晒。'], age: ['Photo estimates are for 18 and over. Fill in your age on the Me page.', '影相估算要滿 18 歲先用得，請喺「我」頁填年齡。'],
      key: ['Google no longer accepts your key. Tap “My key” to change it.', 'Google 唔再接受你條 key。撳「我條 key」更換。'], quota: ['Your Gemini key is over its limit for now. Try later, or search instead.', '你條 Gemini key 暫時用爆咗額度。遲啲再試，或者改用搜尋。'],
      off: ['Photo estimates aren’t turned on for you.', '你未開通影相估算。'], ai: ['The AI didn’t answer. Try again in a minute; it didn’t use up a go.', 'AI 冇回應，等一分鐘再試，唔會扣次數。'],
      busy: ['Google is busy right now, and so was the backup. Try again in a few minutes, or search instead.', 'Google 而家太忙，後備都係。過幾分鐘再試，或者改用搜尋。'], slow: ['Google took too long to answer. Try again, or search instead.', 'Google 等太耐都未答。再試，或者改用搜尋。'],
      refused: ['Google turned the request down. Send Rafael the line below.', 'Google 拒絕咗呢個請求。將下面嗰行傳畀 Rafael。'], gone: ['That Gemini model isn’t available to your key. Send Rafael the line below.', '你條 key 用唔到呢個 Gemini 模型。將下面嗰行傳畀 Rafael。'], unread: ['Gemini’s answer couldn’t be read. Try again, or take the photo from another angle.', '讀唔到 Gemini 嘅答案。再試，或者換個角度影。'], net: ['No connection. Check your signal and try again.', '連唔到線，檢查吓網絡再試。'], photo: ['That photo couldn’t be used. Try another one.', '呢張相用唔到，試吓第二張。'] };
    function start() {
      ps.innerHTML = main ? `<div class="shots"><img src="${main.url}" alt="${t('Your meal', '你嗰餐')}">${left ? `<img src="${left.url}" alt="${t('What was left', '食剩嘅')}">` : ''}</div>
          ${field('pn', t('Anything the photo can’t show? (optional)', '有咩影唔到？（可以唔填）'), box.dataset.note || '', `maxlength="300" placeholder="${t('e.g. half the rice, no sauce', '例如：飯得半碗、走汁')}"`)}
          <button id="go">${t('Estimate', '估吓')}</button><div class="row">${(noCam ? pick : shoot)('left', left ? t('Change leftovers photo', '換食剩嘅相') : t('Add leftovers photo', '加食剩嘅相'), true)}<button class="ghost" id="other">${t('Different photo', '換第二張')}</button></div>`
        : `<div class="row">${noCam ? pick('cam', t('Phone’s camera', '電話相機'), true) : shoot('cam', t('Take photo', '影相'))}${pick('lib', t('Choose photo', '揀相'), false)}</div>
          <p class="muted small">${t('Put a fork, spoon or your hand next to the plate so the size is easier to judge.', '擺隻匙羹、叉或者隻手喺碟邊，份量會估得準啲。')}</p>`;
      ps.insertAdjacentHTML('beforeend', `<p class="muted small">${t('The photo is sent to Google Gemini to estimate it. This app doesn’t keep it. Leave people out of the picture.', '張相會傳去 Google Gemini 估算，本 app 唔會儲存。唔好影到人。')}${getKey(user.id) ? ` <button type="button" class="link-btn" id="myKey">${t('My key', '我條 key')} ›</button>` : ''}</p>`);
      ps.querySelector('#myKey')?.addEventListener('click', () => { box.remove(); keySheet(meal); });
      const setMain = x => { main = x; }, setLeft = x => { left = x; }, keep = () => { const n = ps.querySelector('#pn'); if (n) box.dataset.note = n.value; };
      ps.querySelector('button#cam')?.addEventListener('click', () => cam(setMain)); ps.querySelector('button#left')?.addEventListener('click', () => { keep(); cam(setLeft); });
      ps.querySelectorAll('input[type=file]').forEach(i => {
        i.addEventListener('click', () => away.set(m)); i.addEventListener('cancel', away.clear);
        i.addEventListener('change', e => { keep(); take(e, i.id === 'left' ? setLeft : setMain); });
      });
      ps.querySelector('#other')?.addEventListener('click', () => { main = left = null; clear(); start(); });
      ps.querySelector('#go')?.addEventListener('click', go);
    }
    async function go() {
      if (busy) return; busy = true; clear(); box.dataset.note = ps.querySelector('#pn').value.trim();
      const btn = ps.querySelector('#go'); btn.disabled = true; btn.textContent = t('Looking at your food…', '睇緊你食乜…');
      try {
        const ask = { photo: main.data, left: left?.data, note: box.dataset.note };
        if (getKey(user.id) && !(body?.age >= 18)) throw Object.assign(new Error('age'), { code: 'age' });
        const r = getKey(user.id) ? await askOwn(user.id, ask) : await api.foodPhoto(ask); goes = r.left ?? null;
        if (!r.food) { say(t('No food found in that photo.', '張相搵唔到食物。')); start(); }
        else { items = r.items.map(i => ({ ...i, g: i.grams })); unsure = r.unsure; ate = 1; result(); }
      } catch (err) { start(); say(t(...(WHY[err.code] || WHY.ai))); if (err.why) { const s = document.createElement('small'); s.className = 'why'; s.textContent = err.why; box.querySelector('.error')?.append(s); } }
      busy = false;
    }
    const at = i => { const k = i.g / i.grams * ate; return { kcal: i.kcal * k, protein: i.protein * k, carbs: i.carbs * k, fat: i.fat * k }; };
    function result() {
      const total = () => { const s = sum(items.map(at)), lo = items.reduce((a, i) => a + (i.g === i.grams ? i.kcal * i.low / i.grams : i.kcal * i.g / i.grams) * ate, 0), hi = items.reduce((a, i) => a + (i.g === i.grams ? i.kcal * i.high / i.grams : i.kcal * i.g / i.grams) * ate, 0);
        ps.querySelector('#tot').innerHTML = `<b>${r0(s.kcal)}</b> kcal · ${t('protein', '蛋白質')} ${r0(s.protein)} g${hi - lo > 20 ? `<br><span class="muted small">${t('Could be', '可能係')} ${r0(lo)}–${r0(hi)} kcal</span>` : ''}`;
        ps.querySelectorAll('[data-k]').forEach(x => { x.textContent = `${r0(at(items[+x.dataset.k]).kcal)} kcal`; }); ps.querySelector('#save').disabled = !items.length || items.some(i => !(i.g > 0 && i.g <= 3000)); };
      ps.innerHTML = `<p class="muted small">${t('A guess from one photo. Check the weights before you save.', '呢個係睇相估，儲存之前睇吓克數啱唔啱。')}${t(unsure.en, unsure.zh) ? ` ${esc(t(unsure.en, unsure.zh))}` : ''}</p>
        ${items.map((i, n) => `<div class="est-row"><span><b>${esc(t(i.en, i.zh))}</b><small class="muted" data-k="${n}"></small></span><label><input inputmode="decimal" value="${i.g}" data-n="${n}" aria-label="${esc(t(`${i.en}, grams`, `${i.zh}，克數`))}"><span>g</span></label><button type="button" class="ghost x" data-rm="${n}" aria-label="${esc(t(`Remove ${i.en}`, `刪除${i.zh}`))}">✕</button></div>`).join('')}
        ${left ? '' : `<p><b>${t('How much did you eat?', '你食咗幾多？')}</b></p><div class="chips wrap">${[[1, t('All', '食晒')], [.75, '¾'], [.5, t('Half', '一半')], [.25, '¼']].map(([v, l]) => `<button type="button" data-ate="${v}" class="${ate === v ? 'on' : ''}" aria-pressed="${ate === v}">${l}</button>`).join('')}</div>`}
        <p class="food-live" id="tot" aria-live="polite"></p>${mealChips(m)}<button id="save">${t('Add', '加入')}</button>
        <button class="ghost" id="redo">${t('Something’s wrong, estimate again', '估錯咗，補充再估')}${goes != null ? ` (${t(`${goes} left today`, `今日仲有 ${goes} 次`)})` : ''}</button>`;
      total(); wireMeal(ps, () => m, v => { m = v; });
      ps.querySelectorAll('[data-n]').forEach(x => x.oninput = () => { items[+x.dataset.n].g = num(x.value) || 0; total(); });
      ps.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { items.splice(+x.dataset.rm, 1); result(); });
      ps.querySelectorAll('[data-ate]').forEach(x => x.onclick = () => { ate = +x.dataset.ate; result(); });
      ps.querySelector('#redo').onclick = () => { start(); ps.querySelector('#pn').focus(); };
      ps.querySelector('#save').onclick = async e => {
        e.currentTarget.disabled = true;
        const rows = items.map(i => { const x = at(i); return { meal: m, name: t(i.en, i.zh).slice(0, 80), food_id: null, grams: Math.max(0.1, r1(i.g * ate)), kcal: r1(x.kcal), protein: r1(x.protein), carbs: r1(x.carbs), fat: r1(x.fat), source: 'photo' }; });
        if (await add(rows, t(`Added to ${mealName(m).toLowerCase()}`, `加咗入${mealName(m)}`))) box.remove(); else total();
      };
    }
    start();
    if (lost) say(t('Your phone ran short of memory and closed the app while you were choosing. “Take photo” here uses less, or close a few other apps and try again.', '部電話記憶體唔夠，揀相嗰陣關咗個 app。用呢度嘅「影相」會慳啲，或者閂咗其他 app 再試。'));
  }

  // ---------- month calendar: what each day came to, tap one to open it ----------
  function calSheet() {
    let month = day.slice(0, 7), show = 'kcal', turn = 0; const seen = new Map();   // months already fetched while it is open
    const box = sheet(t('Calendar', '月曆'), `${head(t('Calendar', '月曆'), t('Tap a day to open it', '撳一日就跳過去'))}
      <div class="seg two" role="group" aria-label="${t('Show', '顯示')}">${[['kcal', t('Calories', '熱量')], ['protein', t('Protein', '蛋白質')]].map(([k, l]) => `<button type="button" data-show="${k}" class="${k === show ? 'on' : ''}" aria-pressed="${k === show}">${l}</button>`).join('')}</div>
      <div class="fcal-head"><button type="button" class="icon-btn" data-mv="-1" aria-label="${t('Month before', '上個月')}">‹</button><b id="fcalM" aria-live="polite"></b><button type="button" class="icon-btn" data-mv="1" aria-label="${t('Month after', '下個月')}">›</button></div>
      <div id="fcal"></div>`);
    const out = box.querySelector('#fcal'), step = (m, n) => { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
    const draw = by => {
      const first = `${month}-01`, days = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate(), lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
      const max = show === 'kcal' ? tg.kcal : tg.protein, unit = show === 'kcal' ? 'kcal' : 'g', all = [...by.entries()].filter(([, s]) => s.kcal > 0 || s.protein > 0), done = all.filter(([d]) => d !== today), top = max || Math.max(1, ...all.map(([, s]) => s[show]));
      const cells = Array.from({ length: days }, (_, i) => {
        const d = `${month}-${String(i + 1).padStart(2, '0')}`, s = by.get(d), v = s ? s[show] : 0;
        return d > today ? `<i>${i + 1}</i>` : `<a href="#/food/${d}" class="${d === day ? 'on' : ''} ${d === today ? 'today' : ''} ${s ? 'has' : ''}" ${d === day ? 'aria-current="date"' : ''} aria-label="${esc(fmtDay(d))}: ${s ? `${r0(v)} ${unit}` : t('nothing logged', '冇記錄')}"><b>${i + 1}</b><small>${s ? r0(v) : ''}</small><u style="width:${s ? Math.max(6, Math.min(100, Math.round(v / top * 100))) : 0}%"></u></a>`;
      });
      out.innerHTML = `<div class="fcal">${(t('Mo Tu We Th Fr Sa Su', '一 二 三 四 五 六 日')).split(' ').map(x => `<span>${x}</span>`).join('')}${'<s></s>'.repeat(lead)}${cells.join('')}</div>
        <p class="muted small">${done.length ? t(`${all.length} day${all.length === 1 ? '' : 's'} logged. Average ${r0(done.reduce((a, [, s]) => a + s[show], 0) / done.length)} ${unit} a day, today not counted.`, `記錄咗 ${all.length} 日。每日平均 ${r0(done.reduce((a, [, s]) => a + s[show], 0) / done.length)} ${unit}，今日唔計。`) : all.length ? t('Only today is logged so far.', '暫時得今日有記錄。') : t('Nothing logged this month.', '呢個月冇記錄。')}${max ? ` ${t(`The line under a day fills up at your target, ${r0(max)} ${unit}.`, `日子下面條線填滿 = 到目標 ${r0(max)} ${unit}。`)}` : ''}</p>`;
    };
    const load = async () => {
      const m = month, mine = ++turn;
      box.querySelector('#fcalM').textContent = t(new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), `${m.slice(0, 4)}年${+m.slice(5)}月`);
      box.querySelector('[data-mv="1"]').disabled = m >= today.slice(0, 7);
      if (!seen.has(m)) {
        out.setAttribute('aria-busy', 'true');
        try { const by = new Map(); for (const e of await api.foodEntries(user.id, `${m}-01`, plus(`${step(m, 1)}-01`, -1))) by.set(e.day, sum([by.get(e.day) || { kcal: 0, protein: 0, carbs: 0, fat: 0 }, e])); seen.set(m, by); }
        catch { if (mine === turn) out.innerHTML = `<p class="muted">${t('Couldn’t load this month. Check your signal and try again.', '載入唔到呢個月。檢查吓網絡再試。')}</p>`; return; }
        finally { if (mine === turn) out.removeAttribute('aria-busy'); }
      }
      if (mine === turn) draw(seen.get(m));   // a quick second tap has already moved on
    };
    box.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { month = step(month, +b.dataset.mv); load(); });
    box.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { show = b.dataset.show; box.querySelectorAll('[data-show]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); if (seen.has(month)) draw(seen.get(month)); });
    out.onclick = e => { if (e.target.closest('a')) box.remove(); };   // the link itself changes the page
    load();
  }

  // ---------- how the calorie target is worked out, and the two answers it needs ----------
  function howSheet() {
    let act = settings?.activity || null, mins = settings?.gym_minutes || 60;
    const box = sheet(t('How this is worked out', '點計出嚟'), `${head(t('How your daily target is worked out', '每日目標點計出嚟'))}<div id="hw" class="how-box"></div>`), hw = box.querySelector('#hw');
    const ACT = { sit: ['Mostly sitting', '多數坐'], feet: ['Mostly on your feet', '多數企或者行'], labour: ['Physical work', '體力勞動'] };
    const chips = (name, list, on) => `<div class="chips wrap" role="group">${list.map(([v, l]) => `<button type="button" data-${name}="${v}" class="${v === on ? 'on' : ''}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`;
    const draw = () => {
      const x = foodTargets(body || {}, weight, { ...(settings || {}), activity: act, gym_minutes: mins, kcal_target: null }, gymDays(visits, prof?.days_per_week, today), today).e;
      const line = (l, v, sub = '', cls = '') => `<div class="how-row ${cls}"><span>${l}${sub ? `<small class="muted">${sub}</small>` : ''}</span><b>${v}</b></div>`, sign = v => `${v < 0 ? '−' : '+'}${r0(Math.abs(v))}`;
      const why = x && { lose: t(`Goal ${x.goal} kg: about ${Math.abs(x.perWeek).toFixed(2)} kg less a week`, `目標 ${x.goal} kg：每星期減約 ${Math.abs(x.perWeek).toFixed(2)} kg`), gain: t(`Goal ${x.goal} kg: about ${Math.abs(x.perWeek).toFixed(2)} kg more a week`, `目標 ${x.goal} kg：每星期增約 ${Math.abs(x.perWeek).toFixed(2)} kg`), there: t('You are at your goal weight', '已經喺目標體重'),
        plan: goal ? t(goal.en, goal.zh) : '', none: t('No goal set', '未定目標'), low: t('No cut: that would take you under a healthy weight', '唔減：會低過健康體重') }[x.why];
      hw.innerHTML = `<p><b>${t('Away from the gym, your days are', '除咗做 gym，你平日')}</b></p>${chips('act', Object.keys(LIFE).map(k => [k, t(...ACT[k])]), act)}
        <p><b>${t('A gym visit usually lasts', '每次做 gym 大約')}</b></p>${chips('min', [[30, 30], [45, 45], [60, 60], [90, 90], [120, 120]].map(([v]) => [v, t(`${v} min`, `${v} 分鐘`)]), mins)}
        ${x ? `<div class="how-list">${line(t('Everyday life', '日常消耗'), r0(x.life), act ? '' : t('Using a middle guess until you answer', '未答之前用中間數'))}
          ${line(t('Gym, spread over the week', '做 gym，平均落每日'), sign(x.gymDay), x.gym.from === 'real' ? t(`${x.gym.n} days a week, from your check-ins over the last 4 weeks`, `每星期 ${x.gym.n} 日，跟你最近 4 星期打卡`) : t(`${x.gym.n} days a week, your target until there are 2 weeks of check-ins`, `每星期 ${x.gym.n} 日，未夠兩星期打卡，先用你嘅目標`))}
          ${line(t('You use about', '你每日大約用'), r0(x.maint), '', 'sum')}
          ${x.delta || why ? line(t('For your goal', '為咗目標'), x.delta ? sign(x.delta) : '0', why) : ''}
          ${line(t('Eat about', '每日食約'), `${r0(x.eat)} kcal`, x.floor ? t('This is the lowest we suggest', '呢個係建議嘅最低食量') : '', 'sum')}</div>
          ${x.tooFast ? `<p class="advice">${t(`Your date would need ${x.needWeek.toFixed(1)} kg a week, which is too fast. At this pace you get there around ${new Date(`${x.eta}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}.`, `照你定嘅日期，每星期要${x.why === 'lose' ? '減' : '增'} ${x.needWeek.toFixed(1)} kg，太快。照呢個速度，大約 ${x.eta?.slice(0, 4)} 年 ${+(x.eta || '').slice(5, 7)} 月到。`)}</p>` : ''}
          ${settings?.kcal_target ? `<p class="advice">${t(`You set your own target of ${r0(settings.kcal_target)} kcal, so the page uses that. Clear it under Targets to use this one.`, `你自己定咗 ${r0(settings.kcal_target)} kcal，所以頁面用緊嗰個。想用呢個，去「每日目標」清空。`)}</p>` : ''}`
          : `<p class="muted">${t('Fill in your height, age and weight first.', '請先填身高、年齡同體重。')} <a class="link" href="#/me" data-close>${t('My details', '我嘅資料')} ›</a></p>`}
        <button id="hwSave" ${act ? '' : 'disabled'}>${t('Save', '儲存')}</button>
        <p class="muted small">${t('Gym days are already in here, so don’t eat extra on the days you train. The formula can easily be 10% out for one person: go by how your weight moves over a few weeks. Pregnant, breastfeeding, or have a health condition or an eating problem? Ask a doctor or dietitian instead.', '做 gym 已經計咗入去，所以練嗰日唔使食多。條式對個別人好易差 10%，要睇幾星期嘅體重變化。懷孕、餵母乳、有健康問題或者飲食問題，請問醫生或者營養師。')}</p>`;
      hw.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { act = b.dataset.act; draw(); }); hw.querySelectorAll('[data-min]').forEach(b => b.onclick = () => { mins = +b.dataset.min; draw(); });
      hw.querySelector('#hwSave').onclick = e => { e.currentTarget.disabled = true; change(box, () => api.saveFoodSettings(user.id, { show_tab: true, activity: act, gym_minutes: mins }), t('Target updated', '目標已更新')); };
    };
    draw();
  }

  // ---------- targets ----------
  function targetSheet() {
    const box = sheet(t('Daily targets', '每日目標'), `<form>${head(t('Daily targets', '每日目標'))}
      <p class="muted small">${tg.minor ? t('Under 18 there’s no calorie target: growing bodies need enough food. You can still track protein.', '未滿 18 歲唔會設熱量目標，發育期要食得夠。蛋白質仍然可以記。') : tg.auto.protein ? t(`From your details and goal: about ${tg.auto.kcal ? `${r0(tg.auto.kcal)} kcal and ` : ''}${r0(tg.auto.protein)} g protein. Leave blank to use that.`, `按你嘅資料同目標計：大約 ${tg.auto.kcal ? `${r0(tg.auto.kcal)} kcal、` : ''}${r0(tg.auto.protein)} g 蛋白質。留空就用呢個。`) : t('Set your own, or fill in height, age and weight on the Me and Progress pages to have it worked out.', '自己定，或者喺「我」同「進度」填埋身高、年齡同體重，就會自動計。')}</p>
      <div class="grid2">${tg.minor ? '' : field('tk', 'kcal', settings?.kcal_target ?? '', `inputmode="numeric" placeholder="${tg.auto.kcal || ''}"`)}${field('tp', t('Protein g', '蛋白質 g'), settings?.protein_target ?? '', `inputmode="numeric" placeholder="${tg.auto.protein || ''}"`)}</div>
      <p class="muted small">${t('Pregnant, or have kidney problems? Ask your doctor how much protein is right for you.', '懷孕或者腎有問題，就要問醫生你適合食幾多蛋白質。')}</p>
      <button>${t('Save', '儲存')}</button><button type="button" class="ghost" id="hide">${t('Hide the Food tab', '收埋飲食分頁')}</button></form>`);
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const k = tg.minor ? null : num(box.querySelector('#tk').value), p = num(box.querySelector('#tp').value);
      if (k != null && !(k >= 1200 && k <= 6000)) return bad(box, t('Pick 1,200 to 6,000 kcal. Going lower needs a doctor or dietitian.', '請填 1,200 至 6,000 kcal。想再低就要問醫生或者營養師。'));
      if (p != null && !(p >= 30 && p <= 400)) return bad(box, t('Pick 30 to 400 g of protein.', '蛋白質請填 30 至 400 g。'));
      change(box, () => api.saveFoodSettings(user.id, { show_tab: true, kcal_target: k == null ? null : Math.round(k), protein_target: p == null ? null : Math.round(p) }), t('Targets saved', '目標已儲存'));
    };
    box.querySelector('#hide').onclick = async () => {
      try { await api.saveFoodSettings(user.id, { show_tab: false }); setFoodState(false); box.remove(); location.hash = '#/me'; toast(t('Hidden. Turn it back on here any time; your log is kept.', '收埋咗。喺呢頁隨時開返，記錄會留低。')); } catch (err) { box.remove(); showError(err); }
    };
  }
}
