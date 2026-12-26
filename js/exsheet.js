// Exercise page, like FitTrack's exercise sheet: How to (3D demo, phases, cues, common mistakes),
// Progress (trend + PR + e1RM), History (every session), Add to plan.
// The 3D viewer, body model and Three.js load only when the How to tab opens.
import * as api from './supa.js';
import { EX as FT, bodyParts, muscleZh, equipZh } from './ftdata.js';
import { MOVES } from './moves.js';
import { EXERCISES, CATS, EX as LIB, CUSTOM_CARDIO, searchText, isClimb, vGrade } from './exercises.js';
import { addCustomSheet, renameCustom, deleteCustom, requestSheet, setCustomKind, setCustomCat } from './custom.js';
import { t, getLang, fmtDay } from './i18n.js';
import { exName, kg, spark, bySession, prOf, setsText } from './tracker.js';
import { cleanPlan, dayName, findItem } from './plan.js';
import { suggest, holdNext } from './coach.js';
import { ruleSheet, ruleName, canRule } from './progression.js';
import { trendOf, volumeOf } from './trend.js';
import { lineChart, wireCharts, fitLine, trendText } from './chart.js';
import { esc, showError, toast, render } from './ui.js';

const e1rm = (w, r) => (r <= 1 ? w : w * (1 + r / 30));   // Epley, as FitTrack
let viewer = null, box = null;
const dispose = () => { if (viewer) { viewer.dispose(); viewer = null; } };

export function closeExercise() {
  dispose();
  if (box) { box.remove(); box = null; document.body.style.overflow = ''; }
}

export async function openExercise(user, id, tab = 'how', who = user.id) {
  // your own exercises have no 3D demo: the sheet opens on Progress
  const climb = isClimb(id), own = LIB[id]?.custom || climb ? LIB[id] : null;
  const ex = FT[id] || (own && { en: own.en, zh: own.zh, equip: 'Other', muscles: [], move: null }); if (!ex) return;
  if (own && tab === 'how') tab = 'prog';
  let metric = null, range = 0, allHist = false;
  closeExercise();
  box = document.createElement('div');
  box.className = 'sheet exsheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', exName(id));
  document.body.append(box); document.body.style.overflow = 'hidden';
  const esc_ = e => { if (e.key === 'Escape') { closeExercise(); document.removeEventListener('keydown', esc_); } };
  document.addEventListener('keydown', esc_);

  const mine = who === user.id;
  const [rows, plan, weights] = await Promise.all([api.liftHistory(who), mine ? api.getPlan(user.id) : null, mine ? api.weights(user.id).catch(() => []) : []]);
  // your body weight on a day: the last weigh-in up to then (or the first one ever)
  const bwOn = d => { const w = weights.filter(x => x.logged_on <= d).at(-1) || weights[0]; return w ? +w.weight_kg : null; };
  const sessions = (bySession(rows)[id] || []);
  let planObj = cleanPlan(plan || {});

  function draw() {
    dispose();
    const tabs = [...(own ? [] : [['how', t('How to', '教學')]]), ['prog', t('Progress', '進度')], ['hist', t('History', '記錄')]];
    box.innerHTML = `<div class="sheet-in tall">
      <div class="ex-head"><div><h3>${esc(exName(id))}</h3><span class="muted small">${climb ? esc(t('Bouldering grades V0–V17 · no 3D demo', '抱石級數 V0–V17 · 冇 3D 示範')) : own ? esc(own.mine ? t('Added by you · no 3D demo', '你加嘅 · 冇 3D 示範') : t('Added by your group · no 3D demo', 'Group 加嘅 · 冇 3D 示範')) : `${esc(getLang() === 'zh' ? ex.en : ex.zh)} · ${esc(t(ex.equip, equipZh(ex.equip)))}`}</span></div>
        <button class="ghost x" id="close" aria-label="${t('Close', '關閉')}">✕</button></div>
      <div class="seg wide" role="tablist">${tabs.map(([v, l]) => `<button role="tab" data-tab="${v}" aria-selected="${v === tab}" class="${v === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="body">${tab === 'how' ? howHtml() : tab === 'prog' ? progHtml() : histHtml()}</div>
    </div>`;
    box.querySelector('#close').onclick = closeExercise;
    box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
    if (tab === 'how' && ex.move) mount();
    const view = `${id}|${tab}|${metric}|${range}`; wireCharts(box, box.dataset.view === view); box.dataset.view = view;
    box.querySelectorAll('[data-met]').forEach(b => b.onclick = () => { metric = b.dataset.met; draw(); });
    box.querySelectorAll('[data-rng]').forEach(b => b.onclick = () => { range = +b.dataset.rng; draw(); });
    box.querySelector('#ruleBtn')?.addEventListener('click', () => { const it = findItem(planObj, id); ruleSheet(user, id, exName(id), planObj, it ? [it.lo || it.reps, it.reps] : [], () => { if (box) draw(); }); });
    box.querySelector('#histAll')?.addEventListener('click', () => { allHist = true; draw(); });
    box.querySelectorAll('[data-plan]').forEach(b => b.onclick = async () => {
      const day = planObj.days.find(x => x.id === b.dataset.plan); if (!day) return;
      const list = day.items, at = list.findIndex(e => e.id === id), nm = dayName(day);
      if (at >= 0) list.splice(at, 1); else list.push({ id, sets: 3, reps: 10 });
      try { await api.savePlan(user.id, planObj); b.classList.toggle('on', at < 0); b.setAttribute('aria-pressed', at < 0); toast(at < 0 ? t(`Added to ${nm}`, `已加入${nm}`) : t(`Removed from ${nm}`, `已由${nm}移除`)); }
      catch (err) { showError(err); }
    });
  }

  function howHtml() {
    const mv = MOVES[ex.move] || {}, ph = mv.phases || [];
    const prim = ex.muscles.slice(0, 1).map(m => t(m, muscleZh(m))), sec = ex.muscles.slice(1).map(m => t(m, muscleZh(m)));
    // no 3D demo for this one: the key points still explain it
    return `${!ex.move ? '' : `<div class="stage"><div class="cv" id="cv"></div><p class="cv-load" id="cvLoad">${t('Loading 3D model…', '載入 3D 模型…')}</p>
        <div class="stage-top"><span class="pill on" id="phName">${esc(ph[0] ? t(ph[0].en, ph[0].zh) : '')}</span><span class="pill">${t('Drag to rotate', '拖動旋轉')}</span></div>
        <div class="stage-bad" id="badTag" hidden><span class="pill bad">${t('Red = wrong form', '紅色 = 錯誤動作')}</span></div></div>
      <div class="ctrls"><button class="icon-btn" id="play" aria-label="${t('Pause', '暫停')}">❚❚</button>
        <div class="phases" id="phBar" style="grid-template-columns:repeat(${Math.max(1, ph.length)},1fr)">${ph.map((p, i) => `<div class="${i ? '' : 'on'}"><i></i><span>${esc(t(p.en, p.zh))}</span></div>`).join('')}</div></div>
      <div class="row-between">
        <div class="seg" role="group" aria-label="${t('View', '角度')}">${[['side', t('Side', '側面')], ['front', t('Front', '正面')], ['q', '3/4']].map(([v, l]) => `<button data-view="${v}" class="${(mv.cam?.view || 'q') === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="${t('Speed', '速度')}"><button data-speed="0.5">0.5×</button><button data-speed="1" class="on">1×</button></div></div>
      <label class="switch"><input type="checkbox" id="slow" checked><span>${t('Slow down at key moments', '重點位置自動慢鏡')}</span></label>
      <div class="cue" aria-live="polite"><b id="cueN">1</b><p id="cueT"><strong>${esc(ph[0] ? t(ph[0].en, ph[0].zh) : '')}</strong> ${esc(ph[0] ? t(ph[0].cen, ph[0].czh) : '')}</p></div>`}
      ${ex.approx ? `<p class="muted small">${t('The demo shows a representative movement.', '示範用咗代表性嘅動作。')}</p>` : ''}
      <section class="card"><h3>${t('Key points', '要點')}</h3><p>${esc(t(ex.dEn, ex.dZh))}</p>
        <p class="muted small">${t('Primary', '主要')}: ${esc(prim.join(', '))}${sec.length ? ` · ${t('Secondary', '次要')}: ${esc(sec.join(', '))}` : ''}</p></section>
      ${mv.mistakes ? `<section class="card"><h3>${t('Common mistakes', '常見錯誤')}</h3><p class="muted small">${t('Tap “Show me” and a red figure plays the wrong way over the right one.', '撳「睇錯誤」，紅色公仔會重疊示範錯誤做法。')}</p>
        <ul class="mistakes">${mv.mistakes.map((m, i) => `<li><span>${esc(t(m.en, m.zh))}</span><button class="ghost small-btn" data-mistake="${i}" hidden>${t('Show me', '睇錯誤')}</button></li>`).join('')}</ul></section>` : ''}
      ${mine ? planHtml() : ''}`;
  }
  function planHtml() {
    return `<section class="card"><h3>${t('Add to plan', '加入計劃')}</h3>
      ${planObj.days.length ? `<div class="chips wrap">${planObj.days.map(d => { const on = d.items.some(e => e.id === id); return `<button data-plan="${d.id}" aria-pressed="${on}" class="${on ? 'on' : ''}">${esc(dayName(d))}</button>`; }).join('')}</div>`
        : `<p class="muted small">${t('Make a workout day first.', '要先整一個訓練日。')} <a class="link" href="#/plan">${t('Workout days', '訓練日')} ›</a></p>`}</section>`;
  }
  function progHtml() {
    if (!sessions.length) return `<section class="card empty"><p class="muted">${t('Save a workout with this exercise to see your trend here.', '儲存一次有呢個動作嘅訓練，就會見到走勢。')}</p></section>${mine ? planHtml() : ''}`;
    if (climb) return climbProg();
    const pr = prOf(sessions), timed = LIB[id]?.timed, real = s => s.sets.filter(x => x.reps >= 1);
    const weighted = sessions.some(s => s.sets.some(x => x.kg > 0)), tr = trendOf(id, sessions);
    const best1 = Math.max(0, ...sessions.flatMap(s => real(s).map(x => e1rm(x.kg, x.reps)))), most = Math.max(0, ...sessions.flatMap(s => real(s).map(x => x.reps)));
    // what the chart can show: weights get est. 1RM, heaviest and volume; bodyweight reps; holds seconds
    const M = {
      ...(weighted && !timed ? { e1: [t('Est. 1RM', '估算 1RM'), s => Math.round(Math.max(0, ...real(s).map(x => e1rm(x.kg, x.reps))) * 10) / 10, kg] } : {}),
      ...(weighted ? { top: [t('Heaviest set', '最重一組'), s => Math.max(0, ...real(s).map(x => x.kg)), kg] } : {}),
      ...(weighted && !timed ? { vol: [t('Volume', '總容量'), s => Math.round(volumeOf(id, s.sets)), v => `${v.toLocaleString()} kg`] } : {}),
      ...(weighted && !timed && weights.length ? { rel: [t('× body weight', '相對體重'), s => Math.round(Math.max(0, ...real(s).map(x => e1rm(x.kg, x.reps))) / bwOn(s.date) * 100) / 100, v => `${(+v).toFixed(2)}×`] } : {}),
      ...(!weighted || timed ? { reps: [timed ? t('Longest hold', '最長') : t('Most reps', '最多次數'), s => Math.max(0, ...real(s).map(x => x.reps)), v => (timed ? `${v}s` : t(`${v} reps`, `${v} 次`))],
        sum: [timed ? t('Total time', '總時間') : t('Total reps', '總次數'), s => real(s).reduce((a, x) => a + x.reps, 0), v => (timed ? `${v}s` : t(`${v} reps`, `${v} 次`))] } : {})
    };
    const mk = M[metric] ? metric : Object.keys(M)[0], [mName, mOf, mFmt] = M[mk];
    const from = range ? new Date(Date.now() - range * 864e5).toISOString().slice(0, 10) : '', list = sessions.filter(s => s.date >= from && real(s).length), vals = list.map(mOf);
    // the same next step the Log page suggests
    const it = mine ? findItem(planObj, id) : null, today = api.ukToday(), lo = it ? it.lo || it.reps : null, hi = it ? it.reps : null;
    const nx = !mine ? null : timed ? holdNext(id, sessions, today, lo, hi, !!it) : suggest(id, sessions, today, { lo, hi, sets: it?.sets, rule: planObj.rules?.[id], easy: planObj.easy });
    // your best weight for at least this many reps
    const byReps = weighted && !timed ? [1, 3, 5, 8, 10, 12].map(n => { let b = null; for (const s of sessions) for (const x of s.sets) if (x.reps >= n && x.kg > 0 && x.kg > (b?.kg || 0)) b = { n, kg: x.kg, date: s.date }; return b; }).filter(Boolean) : [];
    return `<section class="card"><div class="stats">
        ${timed || !weighted ? `<div><span class="muted">${timed ? t('Longest hold', '最長') : t('Most reps', '最多次數')}</span><b>${most}${timed ? 's' : ''}</b></div>` : `<div><span class="muted">${t('Est. 1RM', '估算 1RM')}</span><b>${kg(Math.round(best1 * 10) / 10)}</b><span class="muted small">${t('best', '最好')}</span></div>`}
        <div><span class="muted">PR</span><b>${pr.kg ? kg(pr.kg) : '—'}</b><span class="muted small">${pr.kg && pr.date ? esc(fmtDay(pr.date)) : ''}</span></div>
        <div><span class="muted">${t('Sessions', '次數')}</span><b>${sessions.length}</b><span class="trend ${tr.state}">${tr.label}</span></div></div></section>
      <section class="card"><div class="chips scroll">${Object.entries(M).map(([k, x]) => `<button data-met="${k}" class="${k === mk ? 'on' : ''}" aria-pressed="${k === mk}">${x[0]}</button>`).join('')}</div>
        ${lineChart(list.map((s, i) => ({ v: vals[i], label: fmtDay(s.date), sub: setsText(s.sets, id), day: s.date })), { fmt: mFmt, label: mName, trend: true }) || `<p class="muted small">${list.length ? t('One session so far. Two and you’ll see a line.', '暫時得一次，做多一次就有圖。') : t('Nothing in this period.', '呢段時間冇記錄。')}</p>`}
        ${(() => { const f = fitLine(list.map((s, i) => ({ v: vals[i], day: s.date }))), r = v => mFmt(mk === 'rel' ? Math.round(v * 100) / 100 : mk === 'vol' ? Math.round(v) : Math.round(v * 10) / 10); return f ? `<p class="small trend ${f.flat ? 'flat' : f.month > 0 ? 'up' : 'down'}">${trendText(f, r)}</p>` : ''; })()}
        <div class="seg four">${[[30, t('1 month', '1 個月')], [90, t('3 months', '3 個月')], [365, t('1 year', '1 年')], [0, t('All', '全部')]].map(([n, l]) => `<button data-rng="${n}" class="${range === n ? 'on' : ''}" aria-pressed="${range === n}">${l}</button>`).join('')}</div></section>
      ${nx || (mine && canRule(id)) ? `<section class="card"><div class="card-head"><h3>${t('Next time', '下次點做')}</h3>${mine && canRule(id) ? `<button class="link-btn" id="ruleBtn">${ruleName(planObj.rules?.[id])} ›</button>` : ''}</div>
        <p>${nx ? `<b>${nx.kg ? kg(nx.kg) + ' × ' : ''}${nx.reps}${timed ? 's' : ''}${nx.sets ? t(` · ${nx.sets} sets`, ` · ${nx.sets} 組`) : ''}</b> ${esc(t(nx.en, nx.zh))}` : t('No suggestions for this one. You choose.', '呢個動作冇建議，你自己揀。')}</p></section>` : ''}
      ${byReps.length ? `<section class="card"><h3>${t('Best weight by reps', '各次數最佳重量')}</h3><div class="reps-pr">${byReps.map(b => `<div><span class="muted small">${t(`${b.n}+ reps`, `${b.n} 次以上`)}</span><b>${kg(b.kg)}</b><span class="muted small">${esc(fmtDay(b.date))}</span></div>`).join('')}</div></section>` : ''}
      ${mine ? planHtml() : ''}`;
  }
  function histHtml() {
    if (!sessions.length) return `<section class="card empty"><p class="muted">${t('Nothing logged yet.', '仲未有記錄。')}</p></section>`;
    if (climb) return climbHist();
    let run = 0;
    const withPr = sessions.map(s => { const h = Math.max(0, ...s.sets.filter(x => x.reps >= 1).map(x => x.kg)); const isPr = h > run && run > 0; run = Math.max(run, h); return { ...s, isPr }; });
    const shown = withPr.reverse(), KIND = { fail: t('to failure', '力竭'), drop: t('drop set', '遞減') };
    const extra = x => [KIND[x.kind], x.rir != null ? t(`${x.rir === 3 ? '3+' : x.rir} left`, `仲有 ${x.rir === 3 ? '3+' : x.rir} 下`) : ''].filter(Boolean).map(y => ` · ${y}`).join('');
    return shown.slice(0, allHist ? undefined : 20).map(s => `<section class="card"><div class="card-head"><h3>${esc(fmtDay(s.date))}</h3>${s.isPr ? '<span class="pill gold">🏆 PR</span>' : ''}</div>
      <ol class="hist">${s.sets.map(x => LIB[id]?.timed ? `<li><span>${+x.kg} kg × ${x.reps}s</span></li>` : `<li><span>${+x.kg} kg × ${x.reps}<small class="muted">${extra(x)}</small></span><span class="muted small">1RM ${Math.round(e1rm(x.kg, x.reps))}</span></li>`).join('')}</ol>
      ${LIB[id]?.timed ? `<p class="muted small">${t('Total', '總共')} ${s.sets.reduce((a, x) => a + x.reps, 0)}s</p>` : `<p class="muted small">${t('Volume', '總容量')} ${Math.round(s.sets.reduce((a, x) => a + x.kg * x.reps, 0)).toLocaleString()} kg</p>`}</section>`).join('') + (shown.length > 20 && !allHist ? `<button class="ghost" id="histAll">${t(`Show all ${shown.length}`, `睇晒 ${shown.length} 次`)}</button>` : '');
  }

  // climbing: hardest grade topped, how many tops, per session
  const tops = s => s.sets.filter(x => x.reps >= 1);
  const hardest = s => Math.max(-1, ...tops(s).map(x => x.kg));
  function climbProg() {
    const best = Math.max(-1, ...sessions.map(hardest)), bestS = sessions.find(s => hardest(s) === best);
    const nTops = sessions.reduce((a, s) => a + tops(s).length, 0);
    const series = sessions.map(s => Math.max(0, hardest(s))), counts = sessions.map(s => tops(s).length);
    return `<section class="card"><div class="stats">
        <div><span class="muted">${t('Hardest topped', '頂過最難')}</span><b>${best >= 0 ? vGrade(best) : '—'}</b><span class="muted small">${bestS && best >= 0 ? esc(fmtDay(bestS.date)) : ''}</span></div>
        <div><span class="muted">${t('Climbs topped', '頂咗幾多條')}</span><b>${nTops}</b></div>
        <div><span class="muted">${t('Sessions', '次數')}</span><b>${sessions.length}</b></div></div></section>
      <section class="card"><h3>${t('Hardest topped per session', '每次頂到最難')}</h3>${spark(series, t('V grade per session', '每次嘅 V 級')) || `<p class="muted small">${t('One session so far.', '暫時得一次。')}</p>`}
        <p class="muted small">${t(`Last: ${vGrade(series.at(-1))}`, `上次：${vGrade(series.at(-1))}`)}</p></section>
      <section class="card"><h3>${t('Climbs topped per session', '每次頂咗幾多條')}</h3>${spark(counts, t('Tops per session', '每次頂咗幾多條')) || ''}</section>
      ${mine ? planHtml() : ''}`;
  }
  function climbHist() {
    let run = -1;
    const withPr = sessions.map(s => { const h = hardest(s); const isPr = h > run && run >= 0; run = Math.max(run, h); return { ...s, isPr }; });
    return withPr.reverse().map(s => `<section class="card"><div class="card-head"><h3>${esc(fmtDay(s.date))}</h3>${s.isPr ? `<span class="pill gold">🏆 ${t('New hardest', '新高')}</span>` : ''}</div>
      <ol class="hist">${s.sets.map(x => `<li><span>${vGrade(x.kg)}</span><span class="muted small">${x.reps >= 1 ? t('topped', '頂咗') : t('attempt', '試咗')}</span></li>`).join('')}</ol>
      <p class="muted small">${t(`${tops(s).length} of ${s.sets.length} topped`, `${s.sets.length} 條頂咗 ${tops(s).length} 條`)}</p></section>`).join('');
  }

  async function mount() {
    const el = box.querySelector('#cv'); if (!el) return;
    try {
      const { createViewer } = await import('./viewer3d.js');
      if (!box || !box.contains(el)) return;
      const v = await createViewer(el, { accent: '#e0342f' });
      if (!box || !box.contains(el)) { v.dispose(); return; }
      viewer = v; box.querySelector('#cvLoad')?.remove();
      v.onPhase((i, p) => {
        const n = box?.querySelector('#phName'); if (!n) return;
        n.textContent = t(p.en, p.zh);
        box.querySelector('#cueN').textContent = i + 1;
        box.querySelector('#cueT').innerHTML = `<strong>${esc(t(p.en, p.zh))}</strong> ${esc(t(p.cen, p.czh))}`;
        box.querySelectorAll('#phBar > div').forEach((d, j) => d.classList.toggle('on', j <= i));
      });
      v.setMove(ex.move, bodyParts(ex));
      // show "Show me" only for mistakes that have a red-figure demo
      for (const m of v.mistakes()) if (m.demo) box.querySelector(`[data-mistake="${m.i}"]`)?.removeAttribute('hidden');
      box.querySelector('#play').onclick = e => { const playing = v.toggle(); e.currentTarget.textContent = playing ? '❚❚' : '▶'; e.currentTarget.setAttribute('aria-label', playing ? t('Pause', '暫停') : t('Play', '播放')); };
      box.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { v.setView(b.dataset.view); box.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b)); });
      box.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => { v.setSpeed(+b.dataset.speed); box.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); });
      box.querySelector('#slow').onchange = e => v.setSlowmo(e.target.checked);
      let shown = -1;
      box.querySelectorAll('[data-mistake]').forEach(b => b.onclick = () => {
        const i = +b.dataset.mistake, on = shown !== i && v.setMistake(i);
        if (!on) v.setMistake(-1);
        shown = on ? i : -1;
        box.querySelectorAll('[data-mistake]').forEach(x => { const me = +x.dataset.mistake === shown; x.classList.toggle('on', me); x.textContent = me ? t('Stop', '停止') : t('Show me', '睇錯誤'); });
        box.querySelector('#badTag').hidden = shown < 0;
      });
    } catch (err) {
      console.error(err);
      const l = box?.querySelector('#cvLoad'); if (l) l.textContent = t('This phone can’t show 3D (WebGL needed).', '呢部手機顯示唔到 3D（需要 WebGL）。');
    }
  }

  draw();
}

// Library: every exercise, search + body part, tap for the exercise page
const CAT_ZH = { chest: '胸', back: '背', legs: '腿', shoulders: '肩', arms: '手臂', core: '核心', other: '其他' };
export async function libraryScreen(user) {
  let cat = '', q = '', eq = '', reqs = [];
  const EQS = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Kettlebell', 'Band'];
  const STATUS = { open: t('Waiting', '等緊'), added: t('Added', '已加入'), declined: t('Not adding', '唔加') };
  const loadReqs = async () => { try { reqs = await api.myRequests(); } catch { reqs = []; } };
  await loadReqs();
  const draw = () => {
    const list = EXERCISES.filter(([id, en, zh, c, e]) => (!cat || c === cat) && (!eq || e === eq) && (!q || searchText(id).includes(q)));
    const el = render(`
      <header class="page-head"><div><h2>${t('Exercise library', '動作庫')}</h2><p class="muted">${t(`${EXERCISES.filter(([id]) => !LIB[id]?.custom && !LIB[id]?.climb).length} exercises. Find yours by body part or equipment.`, `${EXERCISES.filter(([id]) => !LIB[id]?.custom && !LIB[id]?.climb).length} 個動作，可以按部位或者器材搵`)}</p></div>
        <a class="link" href="#/log">${t('Today', '今日')} ›</a></header>
      <section class="card own-ex"><div class="card-head"><h3>${t('Your own exercises', '自己加嘅動作')}</h3></div>
        ${mineList().length ? `<ul class="own-list">${mineList().map(x => `<li data-own="${x.id}">
            <input value="${esc(x.en)}" maxlength="40" aria-label="${t('Name', '名')}">${x.kind === 'minutes' ? `<span class="muted small">${t('minutes', '分鐘')}</span>`
              : `<select class="cat-own" data-catown="${x.id}" aria-label="${t('Body part', '部位')} ${esc(x.en)}">${Object.keys(CATS).map(k => `<option value="${k}" ${x.cat === k ? 'selected' : ''}>${esc(t(CATS[k], CAT_ZH[k]))}</option>`).join('')}</select>
                <button class="ghost small-btn unit-btn" data-unit="${x.id}" data-to="${x.kind === 'timed' ? 'weight' : 'timed'}" aria-label="${x.kind === 'timed' ? t('Switch to reps', '轉做次數') : t('Switch to seconds', '轉做秒數')}">${x.kind === 'timed' ? t('kg × sec', 'kg × 秒') : t('kg × reps', 'kg × 次')} ⇄</button>`}
            <button class="ghost x" data-del="${x.id}" aria-label="${t('Delete', '刪除')} ${esc(x.en)}">✕</button></li>`).join('')}</ul>
          <p class="muted small">${t('Renaming changes it for your whole group. Deleting hides its past records too.', '改名會連 group 入面嘅人一齊改。刪除之後，以前嘅記錄都會睇唔到。')}</p>`
          : `<p class="muted">${t('Add things the library doesn’t have, like a machine only your gym has.', '加動作庫冇嘅嘢，例如你 gym 獨有嘅機。')}</p>`}
        ${groupList().length ? `<div class="grp-ex"><p class="muted small">${t('Added by your group', 'Group 加嘅')}</p><ul class="own-list">${groupList().map(x => `<li><b>${esc(x.en)}</b><span class="muted small">${x.kind === 'minutes' ? t('minutes · in Cardio on the Log page', '分鐘 · 喺記錄頁有氧卡') : x.kind === 'timed' ? t('weight × seconds', '重量 × 秒數') : t('weight × reps', '重量 × 次數')}</span></li>`).join('')}</ul></div>` : ''}
        <button id="addown">+ ${t('Add your own exercise', '加自己嘅動作')}</button>
        <div class="req"><div class="card-head"><h4>${t('Requests', '請求')}</h4><button class="link-btn" id="askex">${t('Request an exercise', '請求加動作')}</button></div>
          ${reqs.length ? `<ul class="own-list">${reqs.map(r => `<li><b>${esc(r.name)}</b><span class="tag st-${r.status}">${esc(STATUS[r.status])}</span>
            ${r.status === 'open' ? `<button class="ghost x" data-wd="${r.id}" aria-label="${t('Withdraw', '撤回')} ${esc(r.name)}">✕</button>` : ''}</li>`).join('')}</ul>`
            : `<p class="muted small">${t('Want it in the library with a 3D demo? Ask for it here.', '想佢喺動作庫有 3D 示範？喺度請求。')}</p>`}</div></section>
      <input id="q" placeholder="${t('Search, e.g. bench', '搜尋，例如 臥推')}" value="${esc(q)}" autocomplete="off" aria-label="${t('Search', '搜尋')}">
      <div class="chips scroll"><button data-c="" class="${cat ? '' : 'on'}">${t('All', '全部')}</button>${Object.keys(CATS).map(k => `<button data-c="${k}" class="${cat === k ? 'on' : ''}">${esc(t(CATS[k], CAT_ZH[k]))}</button>`).join('')}</div>
      <div class="chips scroll"><button data-eq="" class="${eq ? '' : 'on'}">${t('Any equipment', '全部器材')}</button>${EQS.map(k => `<button data-eq="${k}" class="${eq === k ? 'on' : ''}">${esc(t(k, equipZh(k)))}</button>`).join('')}</div>
      <ul class="pick">${list.map(([id, , , c, equip]) => `<li><button data-id="${id}"><b>${esc(exName(id))}</b> <span class="muted">${esc(t(CATS[c], CAT_ZH[c]))} · ${LIB[id]?.custom ? esc(LIB[id].mine ? t('added by you', '你加嘅') : t('added by your group', 'Group 加嘅')) : esc(t(equip, equipZh(equip)))}</span></button></li>`).join('') || `<li class="muted">${t('No match', '搵唔到')}</li>`}</ul>
`);
    const qi = el.querySelector('#q');
    qi.oninput = () => { q = qi.value.trim().toLowerCase(); const pos = qi.selectionStart; draw(); const n = document.getElementById('q'); n.focus(); n.setSelectionRange(pos, pos); };
    // the chips are near the bottom of the page: redraw without jumping to the top
    const redraw = () => { const y = scrollY, xs = [...document.querySelectorAll('.chips.scroll')].map(c => c.scrollLeft); draw(); document.querySelectorAll('.chips.scroll').forEach((c, i) => { c.scrollLeft = xs[i] || 0; }); scrollTo(0, y); };
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = b.dataset.c; redraw(); });
    el.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { eq = b.dataset.eq; redraw(); });
    el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => openExercise(user, b.dataset.id, 'how'));
    el.querySelector('#askex').onclick = async () => { if (await requestSheet({ name: q })) { await loadReqs(); draw(); toast(t('Request sent.', '請求已送出。')); } };
    el.querySelectorAll('[data-wd]').forEach(b => b.onclick = async () => { try { await api.withdrawRequest(b.dataset.wd); await loadReqs(); draw(); } catch (err) { showError(err); } });
    el.querySelector('#addown').onclick = async () => { const made = await addCustomSheet(user, { name: q }); if (made) { draw(); toast(made.kind !== 'minutes' ? t('Added. It’s in the exercise list now.', '加咗，而家喺動作清單入面。') : t('Added. Log it in the Cardio card on the Log page.', '加咗。喺「記錄」頁嘅有氧卡記錄。')); } };
    el.querySelectorAll('[data-own] input').forEach(inp => inp.onchange = async () => {
      const id = inp.closest('[data-own]').dataset.own, name = inp.value.trim().replace(/\s+/g, ' ');
      if (!name) { draw(); return; }
      try { await renameCustom(user, id, name); toast(t('Renamed.', '改咗名。')); draw(); } catch (err) { showError(err); }
    });
    el.querySelectorAll('[data-catown]').forEach(sel => sel.onchange = async () => {
      try { await setCustomCat(user, sel.dataset.catown, sel.value); toast(t('Body part changed.', '部位改咗。')); draw(); } catch (err) { showError(err); }
    });
    el.querySelectorAll('[data-unit]').forEach(b => b.onclick = async () => {
      try { await setCustomKind(user, b.dataset.unit, b.dataset.to); toast(b.dataset.to === 'timed' ? t('Now logged in seconds. Past sets keep their numbers.', '而家用秒數記錄。以前嘅記錄數字不變。') : t('Now logged in reps. Past sets keep their numbers.', '而家用次數記錄。以前嘅記錄數字不變。')); draw(); } catch (err) { showError(err); }
    });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = t('Delete?', '刪除？'); b.classList.add('danger-text'); return; }
      try { await deleteCustom(user, b.dataset.del); toast(t('Deleted.', '刪除咗。')); draw(); } catch (err) { showError(err); }
    });
  };
  // added by groupmates, both kinds
  const groupList = () => [...EXERCISES.filter(([id]) => LIB[id]?.custom && !LIB[id].mine).map(([id]) => ({ ...LIB[id], kind: LIB[id].timed ? 'timed' : 'weight' })),
    ...CUSTOM_CARDIO.filter(c => !c.mine).map(c => ({ ...c, kind: 'minutes' }))];
  // your own, both kinds
  const mineList = () => [...EXERCISES.filter(([id]) => LIB[id]?.custom && LIB[id].mine).map(([id]) => ({ ...LIB[id], kind: LIB[id].timed ? 'timed' : 'weight' })),
    ...CUSTOM_CARDIO.filter(c => c.mine).map(c => ({ ...c, kind: 'minutes' }))];
  draw();
}
