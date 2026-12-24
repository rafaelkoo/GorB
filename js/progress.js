// The Progress tab, yours only: how each lift is going, what you did on which day, and your body.
// Groupmates see your lifts on #/p/<you> (tracker.js); weight, measurements and photos stay private.
import * as api from './supa.js';
import { t, getLang, fmtDay } from './i18n.js';
import { esc, render, showError, toast, openPhoto } from './ui.js';
import { EX, BIG_FOUR, WD } from './exercises.js';
import { exName, kg, bySession, prOf, setsText } from './tracker.js';
import { openExercise } from './exsheet.js';
import { coverage, coverageHtml } from './score.js';
import { reviewDue } from './review.js';
import { strengthCardHtml, maintenance } from './me.js';
import { bodyAdvice } from './coach.js';
import { trendOf, volumeOf } from './trend.js';
import { lineChart, wireCharts, miniLine } from './chart.js';
import { shrinkPhoto } from './camera.js';
import { ICON } from './icons.js';

const iso = d => d.toISOString().slice(0, 10);
const plus = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const DAY_ZH = { Mon: '一', Tue: '二', Wed: '三', Thu: '四', Fri: '五', Sat: '六', Sun: '日' };
const PARTS = { waist: ['Waist', '腰'], chest: ['Chest', '胸'], arm: ['Arm', '手臂'], thigh: ['Thigh', '大腿'], hips: ['Hips', '臀'], shoulders: ['Shoulders', '肩'] };
const partName = p => t(...PARTS[p]);
const num = v => Number(String(v).trim().replace(',', '.'));
let month = null, picked = null, part = 'waist';   // remembered while the app is open

export async function progScreen(user, view) {
  const body = view === 'body';
  const head = `<header class="page-head"><div><h2>${t('Progress', '進度')}</h2>
      <p class="muted">${body ? t('Only you see this page', '呢頁得你自己睇到') : t('Your lifts and training days', '你嘅動作同訓練日')}</p></div></header>
    <nav class="seg two" aria-label="${t('Progress', '進度')}"><a href="#/prog" class="${body ? '' : 'on'}" ${body ? '' : 'aria-current="page"'}>${t('Training', '訓練')}</a><a href="#/prog/body" class="${body ? 'on' : ''}" ${body ? 'aria-current="page"' : ''}>${t('Body', '身體')}</a></nav>`;
  return body ? bodyView(user, head) : trainView(user, head);
}

// ---------- training ----------
async function trainView(user, head) {
  const today = api.ukToday(), weekStart = api.ukWeekStart();
  const [rows, ci, profile, weights, bp] = await Promise.all([api.liftHistory(user.id), api.checkinDates(user.id), api.getProfile(user.id), api.weights(user.id), api.bodyProfile(user.id)]);
  const sessions = bySession(rows), gym = new Set(ci), logged = new Set(rows.map(r => r.performed_on));
  const ids = Object.keys(sessions).filter(id => EX[id]).sort((a, b) => sessions[b].at(-1).date.localeCompare(sessions[a].at(-1).date) || sessions[b].length - sessions[a].length);
  const since = plus(today, -45), now = ids.filter(id => sessions[id].at(-1).date >= since), old = ids.filter(id => sessions[id].at(-1).date < since);
  const line = id => {
    const list = sessions[id], tr = trendOf(id, list);
    return `<button class="lift" data-open="${id}"><span class="lift-t"><b>${esc(exName(id))}</b><small class="muted">${esc(fmtDay(list.at(-1).date))} · ${esc(setsText(list.at(-1).sets, id))}</small></span>${miniLine(tr.values, tr.state)}<span class="trend ${tr.state}">${tr.label}</span></button>`;
  };
  // the last 30 days against the 30 before
  const sum = (from, to) => {
    const s = { vol: 0, sets: 0, prs: 0 };
    for (const id of ids) { let best = 0; for (const x of sessions[id]) {
      const top = Math.max(0, ...x.sets.filter(y => y.reps >= 1).map(y => y.kg)), isPr = best > 0 && top > best; best = Math.max(best, top);
      if (x.date > from && x.date <= to) { s.vol += volumeOf(id, x.sets); s.sets += x.sets.filter(y => y.reps >= 1).length; if (isPr) s.prs++; } } }
    return s;
  };
  const a = sum(plus(today, -30), today), b = sum(plus(today, -60), plus(today, -30)), change = b.vol > 0 ? Math.round((a.vol / b.vol - 1) * 100) : null;
  // gym days a week, last 8 weeks
  const target = profile.days_per_week, weeks = Array.from({ length: 8 }, (_, i) => { const from = plus(weekStart, -7 * (7 - i)), to = plus(from, 6); return [...gym].filter(d => d >= from && d <= to).length; });
  const latest = weights.at(-1) ? +weights.at(-1).weight_kg : null;
  const pbs = BIG_FOUR.map(id => [id, prOf(sessions[id] || []).kg]), total = pbs.reduce((s, x) => s + x[1], 0);
  month ||= today.slice(0, 7);

  const el = render(`${head}
    ${reviewDue(user.id) ? `<a class="card review-due" href="#/review"><b>${t('Your weekly review is ready', '你嘅每週回顧準備好')}</b><span class="muted small">${t('See how the week went and what to lift next week', '睇吓呢個星期點，同下星期練幾重')} ›</span></a>` : ''}
    <section class="card"><h3>${t('What you’re doing now', '你而家做緊嘅動作')}</h3>
      ${now.length ? `<p class="muted small">${t('Tap one for its charts and full history', '撳一個睇圖同全部歷史')}</p><div class="lifts">${now.map(line).join('')}</div>`
        : `<p class="muted">${ids.length ? t('Nothing logged in the last 45 days.', '最近 45 日冇記錄。') : t('Log your first workout and it shows up here.', '記低第一次訓練，呢度就會有。')} <a class="link" href="#/log">${t('Log', '記錄')} ›</a></p>`}
      ${old.length ? `<details class="fold-in"><summary>${t(`Done before (${old.length})`, `以前做過（${old.length}）`)}</summary><div class="lifts">${old.map(line).join('')}</div></details>` : ''}</section>
    <section class="card" id="cal"></section>
    <section class="card"><div class="card-head"><h3>${t('Gym days a week', '每週去 gym')}</h3><span class="muted small">${target ? t(`Target ${target}`, `目標 ${target} 日`) : `<a class="link" href="#/me">${t('Set a target', '定目標')} ›</a>`}</span></div>
      <div class="wkbars" role="img" aria-label="${t('Gym days in each of the last 8 weeks', '最近 8 個星期每週日數')}: ${weeks.join(', ')}">${weeks.map(n => `<div><b>${n}</b><i class="${target && n >= target ? 'hit' : ''}" style="height:${Math.round(n / 7 * 64) + 2}px"></i></div>`).join('')}</div>
      <div class="card-head muted small"><span>${t('7 weeks ago', '7 個星期前')}</span><span>${t('This week', '今個星期')}</span></div>
      <a class="link" href="#/review">${t('Weekly review', '每週回顧')} ›</a></section>
    ${rows.length ? coverageHtml(coverage(rows, weekStart)) : ''}
    ${a.sets || b.sets ? `<section class="card"><div class="card-head"><h3>${t('Last 30 days', '最近 30 日')}</h3>${change == null ? '' : `<span class="small ${change >= 0 ? 'trend up' : 'muted'}">${t(`${change >= 0 ? '+' : ''}${change}% volume vs the 30 before`, `總容量比之前 30 日${change >= 0 ? '多' : '少'} ${Math.abs(change)}%`)}</span>`}</div>
      <div class="stats"><div><span class="muted">${t('Volume', '總容量')}</span><b>${a.vol >= 10000 ? t(`${(a.vol / 1000).toFixed(1)} t`, `${(a.vol / 1000).toFixed(1)} 噸`) : `${Math.round(a.vol).toLocaleString()} kg`}</b></div>
        <div><span class="muted">${t('Sets', '組數')}</span><b>${a.sets}</b></div><div><span class="muted">PR</span><b>${a.prs}</b></div></div></section>` : ''}
    ${total ? `<section class="card"><h3>${t('Personal bests', '個人最佳')}</h3><div class="pbs">${pbs.map(([id, v]) => `<div><span class="muted">${esc(exName(id))}</span><b>${v ? kg(v) : '—'}</b></div>`).join('')}
      <div class="total"><span class="muted">${t('Total', '總和')}</span><b>${kg(total)}</b></div></div></section>` : ''}
    ${strengthCardHtml(rows, latest, bp || {})}`);
  el.querySelectorAll('[data-open]').forEach(x => x.onclick = () => openExercise(user, x.dataset.open, 'prog'));

  const cal = el.querySelector('#cal');
  const drawCal = () => {
    const [y, m] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    const days = Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`), on = days.filter(d => gym.has(d) || logged.has(d));
    if (!picked || !picked.startsWith(month)) picked = on.at(-1) || null;
    const did = picked ? ids.filter(id => sessions[id].some(s => s.date === picked)) : [];
    const title = new Date(`${month}-15T12:00:00Z`).toLocaleDateString(getLang() === 'zh' ? 'zh-HK' : 'en-GB', { month: 'long', year: 'numeric' });
    cal.innerHTML = `<div class="card-head"><h3>${esc(title)}</h3><span class="cal-nav"><button class="ghost x" data-mv="-1" aria-label="${t('Previous month', '上個月')}">‹</button><button class="ghost x" data-mv="1" ${month >= today.slice(0, 7) ? 'disabled' : ''} aria-label="${t('Next month', '下個月')}">›</button></span></div>
      <div class="cal">${WD.map(d => `<span>${t(d.slice(0, 1), DAY_ZH[d])}</span>`).join('')}${'<i></i>'.repeat(lead)}${days.map((d, i) => (gym.has(d) || logged.has(d)
        ? `<button data-day="${d}" class="${gym.has(d) ? 'gym' : 'only'} ${d === picked ? 'on' : ''}" aria-pressed="${d === picked}" aria-label="${esc(fmtDay(d))}">${i + 1}</button>` : `<i class="${d === today ? 'today' : ''}">${i + 1}</i>`)).join('')}</div>
      <p class="muted small">${t(`${days.filter(d => gym.has(d)).length} gym days`, `打咗卡 ${days.filter(d => gym.has(d)).length} 日`)}${on.some(d => !gym.has(d)) ? t(' · outlined = logged without a check-in', ' · 淨係有框 = 有記錄但冇打卡') : ''}</p>
      ${picked ? `<div class="cal-day"><b>${esc(fmtDay(picked))}</b>${did.length ? did.map(id => `<button class="cal-ex" data-open="${id}"><span>${esc(exName(id))}</span><small class="muted">${esc(setsText(sessions[id].find(s => s.date === picked).sets, id))}</small></button>`).join('') : `<p class="muted">${t('Checked in, no lifts logged.', '打咗卡，冇記錄舉重。')}</p>`}</div>` : ''}`;
    cal.querySelectorAll('[data-mv]').forEach(x => x.onclick = () => { const d = new Date(Date.UTC(y, m - 1 + +x.dataset.mv, 1)); month = iso(d).slice(0, 7); picked = null; drawCal(); });
    cal.querySelectorAll('[data-day]').forEach(x => x.onclick = () => { picked = x.dataset.day; drawCal(); });
    cal.querySelectorAll('[data-open]').forEach(x => x.onclick = () => openExercise(user, x.dataset.open, 'hist'));
  };
  drawCal();
}

// ---------- body (private) ----------
async function bodyView(user, head) {
  const today = api.ukToday();
  // measurements and photos arrive with migration 070; the page still works without them
  const [weights, bp, all, photos] = await Promise.all([api.weights(user.id), api.bodyProfile(user.id), api.measures(user.id).catch(() => []), api.progressPhotos(user.id).catch(() => [])]);
  const b = bp || {}, latest = weights.at(-1) ? +weights.at(-1).weight_kg : null, first = weights[0] ? +weights[0].weight_kg : null, goalW = b.goal_weight_kg != null ? +b.goal_weight_kg : null;
  const again = () => bodyView(user, head).catch(showError);
  const list = all.filter(x => x.part === part), last = list.at(-1);
  const adv = bodyAdvice(weights, goalW, b.goal_date, maintenance(b, latest), today);
  const firstP = photos[0], lastP = photos.length > 1 ? photos.at(-1) : null;
  const urls = photos.length ? await api.progressLinks([firstP, lastP].filter(Boolean).map(p => p.path)).catch(() => ({})) : {};
  const pic = p => (p ? `<button class="pp" data-pp="${p.id}" aria-label="${esc(t(`Photo from ${fmtDay(p.taken_on)}`, `${fmtDay(p.taken_on)} 嘅相`))}">${urls[p.path] ? `<img src="${esc(urls[p.path])}" alt="">` : ''}<span>${esc(fmtDay(p.taken_on))}</span></button>` : `<div class="pp empty muted small">${t('Your next photo goes here', '下一張相會擺喺度')}</div>`);

  const el = render(`${head}
    <section class="card"><div class="card-head"><h3>${t('Body weight', '體重')}</h3>${b.share_body ? `<span class="pill on">${t('Shown to groups', 'Group 睇到')}</span>` : ''}</div>
      <div class="stats"><div><span class="muted">${t('Now', '而家')}</span><b>${latest ? kg(latest) : '—'}</b></div><div><span class="muted">${t('Goal', '目標')}</span><b>${goalW ? kg(goalW) : '—'}</b></div>
        <div><span class="muted">${t('Change', '變化')}</span><b>${weights.length > 1 ? `${latest - first > 0 ? '+' : ''}${+(latest - first).toFixed(1)} kg` : '—'}</b></div></div>
      ${lineChart(weights.map(w => ({ v: +w.weight_kg, label: fmtDay(w.logged_on) })), { fmt: kg, goal: goalW, label: t('Body weight', '體重') })}
      ${adv ? `<p class="advice ${adv.state}">${esc(t(adv.en, adv.zh))}</p>` : ''}
      <form id="wlog" class="inline"><input id="w" inputmode="decimal" placeholder="${t('Today’s weight (kg)', '今日體重（kg）')}" aria-label="${t('Today’s weight in kg', '今日體重 kg')}"><button>${t('Log', '記錄')}</button></form></section>
    <section class="card"><div class="card-head"><h3>${t('Measurements', '身體尺寸')}</h3><span class="muted small">${t('Once a month is plenty', '每月量一次就夠')}</span></div>
      <div class="chips scroll">${Object.keys(PARTS).map(p => `<button data-part="${p}" class="${p === part ? 'on' : ''}" aria-pressed="${p === part}">${partName(p)}</button>`).join('')}</div>
      ${lineChart(list.map(x => ({ v: +x.cm, label: fmtDay(x.logged_on) })), { fmt: v => `${v} cm`, label: partName(part) }) || `<p class="muted">${last ? t(`${+last.cm} cm on ${fmtDay(last.logged_on)}. One more and you’ll see a line.`, `${fmtDay(last.logged_on)} 係 ${+last.cm} cm。再量多一次就有圖。`) : t('Not measured yet.', '未量過。')}</p>`}
      <form id="mlog" class="inline"><input id="cm" inputmode="decimal" placeholder="${esc(t(`${partName(part)} (cm)`, `${partName(part)}（cm）`))}" aria-label="${esc(partName(part))} cm"><button>${t('Log', '記錄')}</button></form></section>
    <section class="card"><div class="card-head"><h3>${t('Progress photos', '進度相')}</h3>${photos.length ? `<span class="muted small">${t(`${photos.length} photo${photos.length === 1 ? '' : 's'}`, `${photos.length} 張`)}</span>` : ''}</div>
      ${photos.length ? `<p class="muted small">${t('First and latest, side by side', '最早同最新擺埋一齊')}</p><div class="pps">${pic(firstP)}${pic(lastP)}</div>${photos.length > 2 ? `<details class="fold-in" id="ppAll"><summary>${t('All photos', '全部相')}</summary><div class="pp-list"></div></details>` : ''}`
        : `<p class="muted">${t('Take one now and another in a month. Same spot, same light.', '而家影一張，一個月後再影。同一個位、同一個光。')}</p>`}
      <label class="file-btn">${ICON.camera(20)} ${t('Add a photo', '加相')}<input type="file" id="pp" accept="image/*"></label>
      <p class="muted small">${t('Nobody in your groups can open these.', 'Group 入面冇人睇到呢啲相。')}</p></section>`);
  wireCharts(el);
  const wire = root => root.querySelectorAll('[data-pp]').forEach(x => x.onclick = () => photoSheet(photos.find(p => p.id === x.dataset.pp), again));
  wire(el);
  el.querySelector('#ppAll')?.addEventListener('toggle', async e => {
    const slot = e.target.querySelector('.pp-list'); if (!e.target.open || slot.childElementCount) return;
    try { const u = await api.progressLinks(photos.map(p => p.path)); slot.innerHTML = [...photos].reverse().map(p => `<button class="pp" data-pp="${p.id}"><img src="${esc(u[p.path] || '')}" alt="" loading="lazy"><span>${esc(fmtDay(p.taken_on))}</span></button>`).join(''); wire(slot); } catch (err) { showError(err); }
  });
  el.querySelectorAll('[data-part]').forEach(x => x.onclick = () => { part = x.dataset.part; const y = scrollY; again().then(() => scrollTo(0, y)); });
  el.querySelector('#wlog').onsubmit = async e => {
    e.preventDefault(); const v = num(el.querySelector('#w').value);
    if (!(v >= 30 && v <= 300)) return showError({ message: t('Enter a weight between 30 and 300 kg.', '輸入 30 至 300 kg 之間嘅體重。') });
    try { await api.logWeight(user.id, v); await again(); toast(t('Weight logged.', '體重已記錄。')); } catch (err) { showError(err); }
  };
  el.querySelector('#mlog').onsubmit = async e => {
    e.preventDefault(); const v = Math.round(num(el.querySelector('#cm').value) * 10) / 10;
    if (!(v >= 10 && v <= 250)) return showError({ message: t('Enter a measurement between 10 and 250 cm.', '輸入 10 至 250 cm 之間嘅尺寸。') });
    try { await api.logMeasure(user.id, part, v); await again(); toast(t('Measurement logged.', '尺寸已記錄。')); } catch (err) { showError(err); }
  };
  el.querySelector('#pp').onchange = async e => {
    const file = e.target.files?.[0]; if (!file) return;
    const lab = e.target.closest('label'); lab.classList.add('busy'); e.target.disabled = true;
    try { await api.addProgressPhoto(user.id, (await shrinkPhoto(file)).full); await again(); toast(t('Photo added. Only you can see it.', '加咗相，得你自己睇到。')); }
    catch (err) { lab.classList.remove('busy'); e.target.disabled = false; showError(err); }
  };
}

function photoSheet(p, again) {
  if (!p) return;
  const box = document.createElement('div'); box.className = 'sheet';
  box.innerHTML = `<div class="sheet-in" role="dialog" aria-label="${t('Progress photo', '進度相')}"><h3>${esc(fmtDay(p.taken_on))}</h3>
    <button id="see">${t('Open full size', '睇大圖')}</button><button class="ghost danger" id="del">${t('Delete photo', '刪除相')}</button><button class="ghost" data-close>${t('Close', '關閉')}</button></div>`;
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  box.querySelector('#see').onclick = () => { box.remove(); openPhoto(p.path, null, async x => (await api.progressLinks([x]))[x]); };
  box.querySelector('#del').onclick = async e => {
    const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('Tap again to delete for good', '再撳一次就永久刪除'); return; }
    b.disabled = true; try { await api.deleteProgressPhoto(p); box.remove(); again(); } catch (err) { b.disabled = false; showError(err); }
  };
  document.body.append(box);
}
