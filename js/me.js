// "Me" page: weekly target, lift targets, body details + goal, daily numbers, settings.
// Body details are private unless "Show to my groups" is on (the database enforces this).
import * as api from './supa.js';
import { avatarCardHtml, mountAvatarEditor } from './gym.js';
import { gameOn, setGameState, foodOn, setFoodState } from './gamestate.js';
import { exportSheet } from './export.js';
import { BIG_FOUR } from './exercises.js';
import { GQS, STD } from './ftdata.js';
import { theme, setTheme } from './theme.js';
import { APP_VERSION } from './config.js';
import { dropKey } from './gemini.js';
import { t, getLang, setLang, langSwitchHtml, fmtDay } from './i18n.js';
import { exName, kg, picker, bySession, prOf } from './tracker.js';
import { pushSupported, pushState, enablePush, disablePush, testNotification } from './push.js';
import { esc, render, busy, showError, toast, wireLangSwitch } from './ui.js';
import { importFitTrack } from './importer.js';
import { pop, popAfter } from './motion.js';
import { targetStatus, targetAdvice, e1rm } from './coach.js';
import { PLAN, energy, gymDays, forecast } from './energy.js';

// FitTrack goals (same ids)
export const GOALS = [
  { id: 'lose_weight', en: 'Lose weight', zh: '減重瘦身' },
  { id: 'build_muscle', en: 'Build muscle', zh: '增肌健體' },
  { id: 'recomp', en: 'Body recomp', zh: '增肌減脂' },
  { id: 'strength', en: 'Strength & power', zh: '增強力量' },
  { id: 'endurance', en: 'Cardio & endurance', zh: '心肺耐力' },
  { id: 'wellness', en: 'General wellness', zh: '健康保持' }
];
const bmi = (w, h) => +(w / ((h / 100) ** 2)).toFixed(1);
// same bands as FitTrack
const bmiLabel = b => b < 18.5 ? t('Underweight', '過輕') : b < 23 ? t('Healthy', '正常') : b < 27.5 ? t('Overweight', '過重') : t('Obese', '肥胖');
// protein a day needs only a weight; the goal sets how much per kg. Well above a healthy weight, a per-kg
// figure overshoots, so the weight that counts stops at BMI 30 when we know the height.
export function proteinFor(b, w) {
  if (!w) return null;
  const per = PLAN[b?.goal_id]?.protein ?? 1.6, cap = b?.height_cm ? 30 * (b.height_cm / 100) ** 2 : Infinity, kg = Math.min(w, cap);
  return { g: Math.round(kg * per), per, kg: Math.round(kg * 10) / 10, capped: w > cap, goal: GOALS.find(g => g.id === b?.goal_id) || null };
}
// daily calories and protein for the Food tab: your own numbers first, otherwise worked out (energy.js).
// Under 18 there is no calorie target at all.
export function foodTargets(b, w, s, gym, today) {
  const minor = b.age != null && b.age < 18, pro = minor ? null : proteinFor(b, w), e = energy(b, w, s, gym, today), auto = { kcal: e?.eat || null, protein: pro?.g || null };
  return { minor, pro, auto, e, kcal: minor ? null : s.kcal_target || auto.kcal, protein: s.protein_target || auto.protein };
}

// the follow-up questions for the chosen goal (FitTrack's GQS)
function goalQuestionsHtml(b, profile) {
  const qs = GQS[b.goal_id]; if (!qs?.length) return '';
  const ans = b.goal_answers || {};
  const cur = q => (q.id === 'gym_days' ? ans.gym_days ?? profile.days_per_week : ans[q.id]);
  return `<div class="goal-qs">${qs.map(q => q.type === 'choice'
    ? `<div class="gq"><span class="gq-q">${esc(t(q.en, q.zh))}</span><div class="chips wrap">${q.opts.map(o => `<button type="button" data-gq="${q.id}" data-gq-opt="${o.id}" class="${cur(q) === o.id ? 'on' : ''}" aria-pressed="${cur(q) === o.id}">${esc(t(o.en, o.zh))}</button>`).join('')}</div></div>`
    : `<label class="gq"><span class="gq-q">${esc(t(q.en, q.zh))}</span><input data-gq="${q.id}" inputmode="decimal" min="${q.min ?? ''}" max="${q.max ?? ''}" step="${q.step ?? 1}" value="${cur(q) ?? ''}" placeholder="${q.def ?? ''}"></label>`).join('')}
    <p class="muted small">${t('Your answers tune the training guide (rep ranges, sets for your focus area, cardio minutes, gym days).', '你嘅答案會調整訓練指南（次數範圍、重點部位嘅組數、cardio 分鐘、去 gym 日數）。')}</p></div>`;
}

// strength level against your body weight (FitTrack's standards: novice / intermediate / advanced)
const LEVELS = [['Starting out', '入門'], ['Novice', '新手'], ['Intermediate', '中級'], ['Advanced', '進階']];
const LIFT_ORDER = { all3: ['squat', 'bench_press', 'deadlift'], squat: ['squat'], bench: ['bench_press'], deadlift: ['deadlift'] };
export function strengthCardHtml(history, bw, b) {
  const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), best = {};
  for (const r of history || []) if (STD[r.exercise_id] && r.performed_on >= since && r.reps >= 1 && r.reps <= 30 && r.weight_kg > 0)
    best[r.exercise_id] = Math.max(best[r.exercise_id] || 0, e1rm(+r.weight_kg, r.reps));
  let ids = Object.keys(best);
  if (!ids.length) return '';
  const first = b.goal_id === 'strength' ? LIFT_ORDER[b.goal_answers?.lift] || [] : [];
  ids.sort((x, y) => (first.includes(y) - first.includes(x)) || best[y] / STD[y][1] - best[x] / STD[x][1]);
  return `<section class="card str-card"><div class="card-head"><h3>${t('Strength level', '力量等級')}</h3><span class="muted small">${t('vs body weight, last 90 days', '對比體重 · 最近 90 日')}</span></div>
    ${bw ? `<ul class="str-list">${ids.slice(0, 8).map(id => {
      const r = best[id] / bw, s = STD[id], lv = r < s[0] ? 0 : r < s[1] ? 1 : r < s[2] ? 2 : 3;
      const lo = lv === 0 ? 0 : s[lv - 1], hi = lv === 3 ? s[2] : s[lv], pct = lv === 3 ? 100 : Math.round((r - lo) / (hi - lo) * 100);
      const nextKg = lv < 3 ? Math.ceil(hi * bw / 2.5) * 2.5 : null;
      return `<li class="${first.includes(id) ? 'focus' : ''}"><div class="str-top"><b>${esc(exName(id))}</b><span class="str-lv lv${lv}">${t(...LEVELS[lv])}</span></div>
        <span class="q-bar" aria-hidden="true"><i style="width:${Math.max(4, Math.min(100, pct))}%"></i></span>
        <span class="muted small">${t(`${kg(Math.round(best[id]))} (${r.toFixed(2)}× body weight)${nextKg ? ` · ${LEVELS[lv + 1][0]} at about ${kg(nextKg)}` : ''}`, `${kg(Math.round(best[id]))}（${r.toFixed(2)} 倍體重）${nextKg ? ` · 大約 ${kg(nextKg)} 到${LEVELS[lv + 1][1]}` : ''}`)}</span></li>`;
    }).join('')}</ul>
    <p class="muted small">${t('Estimated one-rep max from your best sets. Dumbbell lifts are per dumbbell. A rough guide, not a test.', '用你最好嗰組估算一次最大重量。啞鈴動作計單隻。只係大概參考。')}</p>`
    : `<p class="muted">${t('Log your body weight under Body to see your level for each lift.', '喺「身體」記錄體重，就會見到每個動作嘅等級。')}</p>`}</section>`;
}

const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));

// bottom sheet for a lift target: kg × reps, optional deadline; resolves null when cancelled
function askTarget(title, hint, value) {
  return new Promise(done => {
    const box = document.createElement('div');
    box.className = 'sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title);
    box.innerHTML = `<form class="sheet-in"><div class="ex-head"><h3>${esc(title)}</h3><button type="button" class="ghost x" id="close" aria-label="${t('Close', '關閉')}">✕</button></div>
      <p class="muted">${esc(hint)}</p>
      <div class="grid2"><label class="field">kg<input id="kg" inputmode="decimal" value="${value.kg ?? ''}" required></label>
        <label class="field">${t('Reps', '次數')}<input id="reps" inputmode="numeric" value="${value.reps ?? 1}" required></label>
        <label class="field full">${t('By (optional)', '期限（可以唔填）')}<input id="by" type="date" value="${value.by ?? ''}"></label></div>
      <p class="muted small">${t('Progress is measured with est. 1RM, so 100 kg × 5 counts lighter sets with more reps too.', '進度用估算 1RM 計，所以 100 kg × 5 都會計埋輕啲但多次嘅組。')}</p>
      <button>${t('Save target', '儲存目標')}</button></form>`;
    const end = v => { box.remove(); done(v); };
    box.querySelector('#close').onclick = () => end(null);
    box.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const kg = num(box.querySelector('#kg').value), reps = parseInt(box.querySelector('#reps').value);
      if (!(kg > 0) || !(reps >= 1 && reps <= 30)) return;
      end({ kg, reps, by: box.querySelector('#by').value || null });
    };
    document.body.append(box);
    box.querySelector('#kg').select();
  });
}

export async function meScreen(user) {
  const [profile, body, weights, targets, history, weekDays, fset, visits] = await Promise.all([
    api.getProfile(user.id), api.bodyProfile(user.id), api.weights(user.id), api.liftTargets(user.id),
    api.liftHistory(user.id), api.daysThisWeek(user.id), api.foodSettings(user.id).catch(() => null), api.checkinDates(user.id).catch(() => [])
  ]);
  const b = body || {};
  const sessions = bySession(history);
  const latest = weights.at(-1)?.weight_kg != null ? +weights.at(-1).weight_kg : null;
  const target = profile.days_per_week;
  const canCalc = latest && b.height_cm && b.age;
  const eat = canCalc ? foodTargets(b, latest, fset || {}, gymDays(visits, target, api.ukToday()), api.ukToday()) : null;

  const el = render(`
    <header class="page-head me-head">
      <div class="avatar" aria-hidden="true">${esc((profile.display_name || '?').slice(0, 1).toUpperCase())}</div>
      <div><h2>${esc(profile.display_name)}</h2><p class="muted">${esc(user.email || '')}</p></div>
    </header>

    <section class="card">
      <div class="card-head"><h3>${t('Gym days this week', '今個星期去 gym')}</h3></div>
      <div class="week">
        <p class="big-num">${weekDays}<small> / ${target || '–'} ${t('days', '日')}</small></p>
        <div class="dots" aria-label="${t(`${weekDays} of ${target || 0} days`, `${target || 0} 日入面去咗 ${weekDays} 日`)}">${Array.from({ length: target || 0 }, (_, i) => `<i class="${i < weekDays ? 'on' : ''}"></i>`).join('')}</div>
      </div>
      <label class="field">${t('My target', '我嘅目標')}
        <select id="days"><option value="">${t('No target', '冇目標')}</option>${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${n === target ? 'selected' : ''}>${t(`${n} day${n === 1 ? '' : 's'} a week`, `每星期 ${n} 日`)}</option>`).join('')}</select></label>
      <p class="muted small">${t('Your groups can see this target.', 'Group 入面嘅人睇到呢個目標。')}</p>
    </section>

    <details class="fold" data-fold="training"><summary class="fold-sum"><span>${t('Lift targets and workout days', '舉重目標同訓練日')}</span><span class="fold-chev" aria-hidden="true">›</span></summary>
    <section class="card">
      <div class="card-head"><h3>${t('Lift targets', '舉重目標')}</h3><button id="addtarget" class="ghost small-btn">+ ${t('Add', '加')}</button></div>
      ${targets.length ? `<ul class="targets">${targets.map(tg => {
        const st = targetStatus(tg, sessions[tg.exercise_id], api.ukToday()), adv = targetAdvice(tg.exercise_id, st);
        const label = { done: t('Reached', '達標'), ontrack: t('On track', '進度良好'), behind: t('Behind', '落後'), late: t('Past date', '過咗期限'), improving: t('Improving', '進步緊'), flat: t('Stalled', '停滯') }[st.state];
        return `<li><div class="t-row"><b>${esc(exName(tg.exercise_id))}</b><span>${kg(tg.target_kg)} × ${tg.target_reps || 1}${tg.by_date ? ` · ${esc(fmtDay(tg.by_date))}` : ''}</span>
          <button class="ghost x" data-drop="${esc(tg.exercise_id)}" aria-label="${t('Remove target', '刪除目標')}">✕</button></div>
          <span class="bar ${st.state === 'done' ? 'hit' : st.state === 'behind' || st.state === 'late' ? 'warn' : ''}"><i style="width:${st.pct}%"></i></span>
          <span class="muted small">${st.pct}%${label ? ` · <b class="state ${st.state}">${label}</b>` : ''}${st.cur ? ` · ${t('best est. 1RM', '最佳估算 1RM')} ${kg(Math.round(st.cur * 10) / 10)} / ${kg(Math.round(st.goal * 10) / 10)}` : ''}</span>
          ${adv ? `<span class="small">${esc(t(adv.en, adv.zh))}</span>` : ''}</li>`;
      }).join('')}</ul>` : `<p class="muted">${t('Set a weight to aim for, e.g. bench 100 kg.', '定個目標重量，例如臥推 100 kg。')}</p>`}
      <label class="switch"><input type="checkbox" id="sharetargets" ${profile.share_targets ? 'checked' : ''}>
        <span>${t('Show my lift targets to my groups', '俾 group 睇我嘅舉重目標')}<small class="muted">${t('Off: only you see them.', '關：得你自己睇到。')}</small></span></label>
    </section>

    <a class="card linkcard" href="#/plan"><div><h3>${t('Workout days', '訓練日')}</h3><p class="muted small">${t('Your days to pick from, like Arms or Legs. The Log page fills in the one you pick.', '你會揀嘅訓練日，例如手臂日、腿日。喺「記錄」頁揀咗就會自動填好。')}</p></div><span aria-hidden="true">›</span></a>
    </details>

    <details class="fold" data-fold="body"><summary class="fold-sum"><span>${t('Training goal and my details', '健身目標同我嘅資料')}</span><span class="fold-chev" aria-hidden="true">›</span></summary>
    <section class="card">
      <div class="card-head"><h3>${t('My goal', '我嘅目標')}</h3></div>
      <div class="chips wrap" id="goals">${GOALS.map(g => `<button data-goal="${g.id}" class="${b.goal_id === g.id ? 'on' : ''}">${esc(t(g.en, g.zh))}</button>`).join('')}</div>
      ${goalQuestionsHtml(b, profile)}
      ${canCalc ? `<div class="stats four">
          <div><span class="muted">BMI</span><b>${bmi(latest, +b.height_cm)}</b><span class="muted small">${bmiLabel(bmi(latest, +b.height_cm))}</span></div>
          <div><span class="muted">${t('Calories', '卡路里')}</span><b>${eat.kcal ? eat.kcal.toLocaleString('en-GB') : '—'}</b><span class="muted small">${eat.kcal ? `kcal / ${t('day', '日')}` : t('18 and over', '18 歲以上')}</span></div>
          <div><span class="muted">${t('Protein', '蛋白質')}</span><b>${proteinFor(b, latest).g} g</b><span class="muted small">/ ${t('day', '日')}</span></div>
          <div><span class="muted">${t('Water', '飲水')}</span><b>${(latest * 0.033).toFixed(1)} L</b><span class="muted small">/ ${t('day', '日')}</span></div>
        </div>
        <p class="muted small">${eat.e ? t(`You use about ${eat.e.maint.toLocaleString('en-GB')} kcal a day.`, `你每日大約用 ${eat.e.maint.toLocaleString('en-GB')} kcal。`) + ' ' : ''}${foodOn() && eat.e ? `<a class="link" href="#/food">${t('How it’s worked out is on the Food page', '點計出嚟，睇「飲食」頁')} ›</a> ` : ''}${t('A rough guide, not medical advice.', '大概估計，唔係醫療建議。')}</p>`
      : `<p class="muted">${t('Fill in your height and age, and log your weight on the Progress tab, to see BMI, calories, protein and water for your goal.', '填埋身高同年齡，再喺「進度」記錄體重，就會計到 BMI、卡路里、蛋白質同飲水量。')} <a class="link" href="#/prog/body">${t('Log weight', '記錄體重')} ›</a></p>`}
    </section>

    <section class="card">
      <div class="card-head"><h3>${t('My details', '我嘅資料')}</h3></div>
      <form id="details" class="grid2">
        <label class="field">${t('Height (cm)', '身高（cm）')}<input name="height_cm" inputmode="decimal" value="${b.height_cm ?? ''}"></label>
        <label class="field">${t('Age', '年齡')}<input name="age" inputmode="numeric" value="${b.age ?? ''}"></label>
        <label class="field">${t('Sex (for calories)', '性別（計卡路里用）')}<select name="sex"><option value="">${t('Not set', '未填')}</option>
          <option value="male" ${b.sex === 'male' ? 'selected' : ''}>${t('Male', '男')}</option><option value="female" ${b.sex === 'female' ? 'selected' : ''}>${t('Female', '女')}</option></select></label>
        <label class="field">${t('Goal weight (kg)', '目標體重（kg）')}<input name="goal_weight_kg" inputmode="decimal" value="${b.goal_weight_kg ?? ''}"></label>
        <label class="field">${t('Goal date (optional)', '目標日期（可以唔填）')}<input name="goal_date" type="date" value="${b.goal_date ?? ''}"></label>
        <div class="full" id="goalHint" aria-live="polite"></div>
        <label class="switch full"><input type="checkbox" name="share_body" ${b.share_body ? 'checked' : ''}>
          <span>${t('Show my body details to my groups', '俾 group 睇我嘅身體資料')}<small class="muted">${t('Off: only you see height, age, weight and goal. On: groupmates see them and you join the weight change ranking.', '關：得你自己睇到身高、年齡、體重同目標。開：group 入面嘅人睇到，你亦會加入體重變化排名。')}</small></span></label>
        <button class="full">${t('Save details', '儲存資料')}</button>
      </form>
    </section>
    </details>

    <section class="card"><label class="switch"><input type="checkbox" id="foodSw" ${foodOn() ? 'checked' : ''}>
        <span><b>${t('Food log', '飲食記錄')}</b><small class="muted">${foodOn() ? t('Calories and protein, only you see them', '熱量同蛋白質，得你自己睇到') : t('Off. Turn on for a Food tab.', '熄咗。開咗就會多個「飲食」分頁。')}</small></span></label></section>
    <section class="card"><label class="switch"><input type="checkbox" id="gameSw" ${gameOn() ? 'checked' : ''}>
        <span><b>${t('Game', '遊戲')}</b><small class="muted">${gameOn() ? t('Boss, tower, pets, quests and season', '魔王、塔、寵物、任務、賽季') : t('Off. Your pets, coins and levels are kept.', '熄咗。寵物、金幣同等級都會留低。')}</small></span></label>
      ${gameOn() ? `<a class="button" href="#/game">${t('Open the game', '打開遊戲')}</a>` : ''}</section>

    <details class="fold" data-fold="avatar"><summary class="fold-sum"><span>${t('My character’s look', '角色外觀')}</span><span class="fold-chev" aria-hidden="true">›</span></summary>
    ${avatarCardHtml()}
    </details>

    <details class="fold" data-fold="settings"><summary class="fold-sum"><span>${t('Settings', '設定')}</span><span class="fold-chev" aria-hidden="true">›</span></summary>
    <section class="card">
      <div class="card-head"><h3>${t('Settings', '設定')}</h3></div>
      <div class="setting"><span>${t('Language', '語言')}</span>${langSwitchHtml()}</div>
      <div class="setting col"><span>${t('Rest between sets', '組間休息')}</span>
        <div class="chips wrap">${[30, 60, 90, 120, 180].map(sec => `<button data-rest="${sec}" class="${(b.rest_sec || 90) === sec ? 'on' : ''}">${sec < 60 ? sec + t('s', ' 秒') : sec / 60 + t(' min', ' 分鐘')}</button>`).join('')}</div></div>
      <div class="setting"><span>${t('Name', '名')}</span><form id="rename" class="inline"><input id="nm" maxlength="40" value="${esc(profile.display_name)}" aria-label="${t('Name', '名')}"><button class="ghost">${t('Save', '儲存')}</button></form></div>
      ${pushSupported() ? `<div class="setting col"><span>${t('Notifications', '通知')}</span><p id="nstate" class="muted small">…</p>
        <div class="row"><button id="non" hidden>${t('Turn on', '開')}</button><button id="ntest" class="ghost" hidden>${t('Send test', '測試')}</button><button id="noff" class="ghost" hidden>${t('Turn off', '關')}</button></div></div>` : ''}
      <div class="setting"><span>${t('Look', '外觀')}</span><div class="seg two" role="group" aria-label="${t('Look', '外觀')}">${[['dark', t('Dark', '深色')], ['light', t('Light', '淺色')]].map(([k, l]) => `<button type="button" data-theme="${k}" class="${theme() === k ? 'on' : ''}" aria-pressed="${theme() === k}">${l}</button>`).join('')}</div></div>
      <div class="setting"><span>${t('My data', '我嘅資料')}</span><button id="exportBtn" class="ghost small-btn">${t('Export CSV', '匯出 CSV')}</button></div>
      <button id="signout" class="ghost danger">${t('Sign out', '登出')}</button>
      <p class="muted small" id="appVer">${t('Version', '版本')}: …</p>
    </section>
    <section class="card">
      <div class="card-head"><h3>${t('Bring over FitTrack', '搬 FitTrack 資料過嚟')}</h3></div>
      <p class="muted small">${t('In FitTrack: Me → Export. Then pick that fittrack-backup file here. Workouts, body weight, details, goal, plan and targets come across; days you already logged here are kept as they are.', '喺 FitTrack：我 → 匯出。然後喺呢度揀嗰個 fittrack-backup 檔。訓練記錄、體重、資料、目標、計劃同舉重目標都會搬過嚟；呢度已經有記錄嘅日子會保持唔變。')}</p>
      <label class="file-btn"><input type="file" id="ftfile" accept="application/json,.json">${t('Choose FitTrack backup', '揀 FitTrack 備份檔')}</label>
      <p id="ftstate" class="muted small" hidden></p>
    </section>
    </details>`);


  const again = () => meScreen(user).catch(showError);

  mountAvatarEditor(el, user, profile);
  el.querySelector('#foodSw').onchange = async e => {
    const v = e.target.checked;
    try { await api.saveFoodSettings(user.id, { show_tab: v }); setFoodState(v); window.dispatchEvent(new Event('tabschange')); const y = scrollY; await again(); scrollTo(0, y); toast(v ? t('Food tab on', '飲食分頁開咗') : t('Food tab off. Your log is kept.', '飲食分頁熄咗，記錄會留低。')); }
    catch (err) { e.target.checked = !v; showError(err); }
  };
  el.querySelector('#gameSw').onchange = async e => {
    const v = e.target.checked;
    try { await api.updateProfile(user.id, { game_on: v }); setGameState(v); const y = scrollY; await again(); scrollTo(0, y); toast(v ? t('Game on', '遊戲開咗') : t('Game off. Everything is kept.', '遊戲熄咗，所有嘢都會留低。')); }
    catch (err) { e.target.checked = !v; showError(err); }
  };
  el.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { setTheme(b.dataset.theme); el.querySelectorAll('[data-theme]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); });
  el.querySelector('#exportBtn').onclick = () => exportSheet(user);
  // the version this page is really running, not the one waiting on the phone
  const ver = el.querySelector('#appVer'); if (ver) ver.textContent = `${t('Version', '版本')}: ${APP_VERSION}`;
  // the folded groups remember whether you left them open
  el.querySelectorAll('details.fold').forEach(d => {
    try { d.open = localStorage.getItem('gob_fold_' + d.dataset.fold) === '1'; } catch {}
    d.addEventListener('toggle', () => { try { localStorage.setItem('gob_fold_' + d.dataset.fold, d.open ? '1' : '0'); } catch {} });
  });
  el.querySelector('#days').onchange = async e => {
    try { await api.updateProfile(user.id, { days_per_week: e.target.value ? +e.target.value : null }); again(); } catch (err) { showError(err); }
  };
  el.querySelector('#addtarget').onclick = () => picker(async id => {
    const pr = prOf(sessions[id] || []).kg;
    const v = await askTarget(t(`Target for ${exName(id)}`, `${exName(id)} 目標`),
      pr ? t(`Your PR is ${kg(pr)}`, `你嘅 PR 係 ${kg(pr)}`) : t('No lifts logged yet', '仲未有記錄'),
      { kg: pr ? Math.ceil((pr * 1.1) / 2.5) * 2.5 : '', reps: 1 });
    if (!v) return;
    const best = Math.max(0, ...(sessions[id] || []).flatMap(x => x.sets.filter(y => y.reps >= 1).map(y => e1rm(y.kg, y.reps))));
    try { await api.upsertTargets([{ user_id: user.id, exercise_id: id, target_kg: v.kg, target_reps: v.reps, by_date: v.by, set_on: api.ukToday(), base_e1rm: best ? Math.round(best * 100) / 100 : null }]); again(); }
    catch (err) { showError(err); }
  }, null);
  el.querySelectorAll('[data-drop]').forEach(btn => btn.onclick = async () => {
    try { await api.dropLiftTarget(user.id, btn.dataset.drop); again(); } catch (err) { showError(err); }
  });
  // goal follow-up answers: saved with the goal; gym days and kilos to lose go into the existing settings
  const saveAnswer = async (q, v) => {
    const ans = { ...(b.goal_answers || {}), [q]: v };
    try {
      await api.saveBodyProfile(user.id, { goal_answers: ans, ...(q === 'target_kg' && latest && v ? { goal_weight_kg: +(latest - v).toFixed(1) } : {}) });
      if (q === 'gym_days' && v) await api.updateProfile(user.id, { days_per_week: v });
      await again(); toast(t('Saved', '儲存咗'));
    } catch (err) { showError(err); }
  };
  el.querySelectorAll('[data-gq-opt]').forEach(btn => btn.onclick = () => saveAnswer(btn.dataset.gq, btn.dataset.gqOpt));
  el.querySelectorAll('input[data-gq]').forEach(inp => inp.onchange = () => { const v = num(inp.value); if (v != null) saveAnswer(inp.dataset.gq, v); });
  el.querySelectorAll('[data-goal]').forEach(btn => btn.onclick = async () => {
    try { await api.saveBodyProfile(user.id, { goal_id: btn.dataset.goal === b.goal_id ? null : btn.dataset.goal }); await again(); popAfter(`[data-goal="${btn.dataset.goal}"]`); } catch (err) { showError(err); }
  });
  // says straight away whether the goal is sensible, while it is being typed
  const form = el.querySelector('#details'), hint = el.querySelector('#goalHint'), month = d => t(new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), `${d.slice(0, 4)} 年 ${+d.slice(5, 7)} 月`);
  const checkGoal = () => {
    const f = new FormData(form), n = k => num(f.get(k)), gw = n('goal_weight_kg'), gd = f.get('goal_date') || null, today = api.ukToday(), h = n('height_cm'), a = n('age');
    if (!gw || gw < 30 || gw > 300) { hint.innerHTML = ''; return; }
    if (!latest) { hint.innerHTML = `<p class="advice">${t('Log your weight first, then this says how long it takes.', '先記錄體重，就會話你知要幾耐。')} <a class="link" href="#/prog/body">${t('Log weight', '記錄體重')} ›</a></p>`; return; }
    const x = forecast({ ...b, goal_weight_kg: gw, goal_date: gd, height_cm: h >= 100 && h <= 250 ? h : null, age: a, sex: f.get('sex') || null }, latest, fset || {}, gymDays(visits, target, today), today);
    const lose = x.why === 'lose', kgw = v => Math.abs(v).toFixed(2), wk = Math.ceil(x.weeks || 0);
    const pace = x.weeks ? t(`About ${kgw(x.perWeek)} kg ${lose ? 'less' : 'more'} a week is sensible: around ${wk} week${wk === 1 ? '' : 's'}, ${month(x.date)}.`, `每星期${lose ? '減' : '增'}約 ${kgw(x.perWeek)} kg 先合理：大約 ${wk} 星期，即 ${month(x.date)}。`) : '';
    const [state, text, offer] = x.why === 'minor' ? ['', t('Under 18 there is no weight plan here. If your weight worries you, talk to a doctor or someone you trust.', '未滿 18 歲，呢度唔會計體重計劃。如果你擔心體重，可以同醫生或者信得過嘅人傾。')]
      : x.why === 'low' ? ['behind', t('That is under the healthy range for your height (BMI 18.5). Please talk to a doctor or dietitian first.', '呢個目標低過你身高嘅健康範圍（BMI 18.5），請先同醫生或者營養師傾。')]
      : x.why === 'there' ? ['done', t('You are already there.', '你已經喺目標體重。')]
      : x.stuck ? ['behind', t('You are already near the lowest amount we suggest eating, so no date is worked out. A dietitian can help.', '你已經接近建議嘅最低食量，所以計唔到日期。可以搵營養師幫手。')]
      : x.past ? ['behind', `${t('That date has passed.', '呢個日期已經過咗。')} ${pace}`, true]
      : x.tooFast ? ['behind', `${t(`Too soon: that needs ${kgw(x.needWeek)} kg a week.`, `太趕：每星期要${lose ? '減' : '增'} ${kgw(x.needWeek)} kg。`)} ${pace}`, true]
      : gd ? ['ontrack', t(`Sensible: about ${kgw(x.perWeek)} kg ${lose ? 'less' : 'more'} a week.`, `合理：每星期${lose ? '減' : '增'}約 ${kgw(x.perWeek)} kg。`)] : ['', pace, true];
    hint.innerHTML = `<p class="advice ${state}">${text}${x.weeks ? ` <small class="muted">${t('It often slows down as you go, so treat this as the early end.', '越後期通常越慢，所以呢個係較快嘅估計。')}</small>` : ''}</p>${offer ? `<button type="button" class="ghost small-btn" id="useDate">${t(`Use ${fmtDay(x.date)} ${x.date.slice(0, 4)}`, `用 ${x.date.slice(0, 4)}年${fmtDay(x.date)}`)}</button>` : ''}`;
    hint.querySelector('#useDate')?.addEventListener('click', () => { form.elements.goal_date.value = x.date; checkGoal(); toast(t('Date filled in. Save to keep it.', '日期填好咗，記得撳儲存。')); });
  };
  form.addEventListener('input', checkGoal); checkGoal();
  el.querySelector('#details').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const fields = { height_cm: num(f.get('height_cm')), age: num(f.get('age')), sex: f.get('sex') || null,
      goal_weight_kg: num(f.get('goal_weight_kg')), goal_date: f.get('goal_date') || null, share_body: f.get('share_body') === 'on' };
    if (fields.height_cm != null && !(fields.height_cm >= 100 && fields.height_cm <= 250)) return showError({ message: t('Height must be 100–250 cm.', '身高要喺 100 至 250 cm 之間。') });
    if (fields.age != null && !(Number.isInteger(fields.age) && fields.age >= 12 && fields.age <= 100)) return showError({ message: t('Age must be a whole number, 12–100.', '年齡要係 12 至 100 嘅整數。') });
    if (fields.goal_weight_kg != null && !(fields.goal_weight_kg >= 30 && fields.goal_weight_kg <= 300)) return showError({ message: t('Goal weight must be 30–300 kg.', '目標體重要喺 30 至 300 kg 之間。') });
    try { await api.saveBodyProfile(user.id, fields); await again(); toast(t('Details saved.', '資料已儲存。')); } catch (err) { showError(err); }
  };
  wireLangSwitch(el, async lang => {
    try { await api.updateProfile(user.id, { lang }); } catch { /* the app still switches */ }
    window.dispatchEvent(new Event('langchange'));
  });
  el.querySelector('#rename').onsubmit = async e => {
    e.preventDefault();
    const v = el.querySelector('#nm').value.trim(); if (!v) return;
    try { await api.setName(user.id, v); await again(); toast(t('Name saved.', '名已儲存。')); } catch (err) { showError(err); }
  };
  el.querySelectorAll('[data-rest]').forEach(btn => btn.onclick = async () => {
    try { await api.saveBodyProfile(user.id, { rest_sec: +btn.dataset.rest }); el.querySelectorAll('[data-rest]').forEach(x => x.classList.toggle('on', x === btn)); pop(btn); } catch (err) { showError(err); }
  });
  el.querySelector('#sharetargets').onchange = async e => {
    try { await api.updateProfile(user.id, { share_targets: e.target.checked }); } catch (err) { showError(err); }
  };
  el.querySelector('#ftfile').onchange = async e => {
    const file = e.target.files?.[0]; if (!file) return;
    const state = el.querySelector('#ftstate'); state.hidden = false;
    e.target.disabled = true;
    try {
      const r = await importFitTrack(user, await file.text(), msg => { state.textContent = msg; });
      await again();
      const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
      toast(t(`Imported ${n(r.workouts, 'workout')} (${n(r.sets, 'set')}), ${n(r.weights, 'weigh-in')}${r.targets ? `, ${n(r.targets, 'target')}` : ''}${r.cardio ? `, ${n(r.cardio, 'cardio session')}` : ''}${r.plan ? ', your plan' : ''}${r.details ? ', your details' : ''}.${r.skippedDays ? ` ${n(r.skippedDays, 'day')} already here kept as they were.` : ''}`,
        `已匯入 ${r.workouts} 次訓練（${r.sets} 組）、${r.weights} 次體重${r.targets ? `、${r.targets} 個目標` : ''}${r.cardio ? `、${r.cardio} 次有氧` : ''}${r.plan ? '、你嘅計劃' : ''}${r.details ? '、你嘅資料' : ''}。${r.skippedDays ? `呢度已有嘅 ${r.skippedDays} 日保持唔變。` : ''}`));
    } catch (err) { state.hidden = true; e.target.disabled = false; showError(err); }
  };
  el.querySelector('#signout').onclick = async () => {
    try { await disablePush(); } catch { /* still sign out */ }
    dropKey(user.id);   // their Gemini key, if they saved one
    await api.signOut(); location.hash = '#/'; location.reload();
  };

  if (pushSupported()) {
    const text = el.querySelector('#nstate'), on = el.querySelector('#non'), off = el.querySelector('#noff'), test = el.querySelector('#ntest');
    const show = async () => {
      const st = await pushState();
      text.textContent = {
        on: t('On. You get a ping the first time each mate checks in each day.', '已開。每個朋友每日第一次打卡會通知你。'),
        off: t('Off. Turn on to get a ping when a mate checks in.', '已關。開咗就會喺朋友打卡時通知你。'),
        blocked: t('Blocked in the browser. ⋮ → Settings → Site settings → Notifications → allow this site.', '瀏覽器封鎖咗。⋮ → 設定 → 網站設定 → 通知 → 允許呢個網站。')
      }[st];
      on.hidden = st !== 'off'; off.hidden = test.hidden = st !== 'on';
    };
    on.onclick = async () => { busy(on, true); try { await enablePush(user.id); } catch (err) { showError(err); } busy(on, false); show(); };
    off.onclick = async () => { busy(off, true); try { await disablePush(); } catch (err) { showError(err); } busy(off, false); show(); };
    test.onclick = () => testNotification().catch(showError);
    show().catch(showError);
  }
}

export { getLang, setLang, BIG_FOUR };
