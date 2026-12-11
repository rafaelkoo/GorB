// Christmas event card (migration 067): countdown, today's present, the boosts and the event quests.
// On the group page in full and on the tower page short. Hidden once the event is over and nothing is left to claim.
import * as api from './supa.js';
import { t } from './i18n.js';
import { toast, showError } from './ui.js';
import { drawBoss } from './pixel.js';

// the picture at the top of the event card
const EVENT_ART = 'assets/art/christmas-banner.webp';   // Rafael's Christmas art

const ITEMS = {
  ball: ['Protein Ball', '蛋白球'], great_ball: ['Mass Gainer Ball', '增肌球'], ultra_ball: ['Creatine Ball', '肌酸球'],
  protein_bar: ['Protein Bar', '蛋白棒'], steak: ['Steak', '牛扒'], streak_shield: ['Streak Shield', '連續保護盾'],
  xmas_ticket: ['Christmas Ticket', '聖誕飛'],
};
const QUESTS = {
  catch3: ['Catch 3 December or Christmas monsters', '捉 3 隻十二月或者聖誕新怪物'],
  days12: ['12 gym days', '去 12 日 gym'],
  tower10: ['Win 10 tower fights', '喺塔打贏 10 場'],
  raid5: ['Hit the group boss 5 times', '攻擊 group 魔王 5 次'],
};
const DAILY = { checkin: ['Check in today', '今日打卡'], tower: ['Win a tower fight today', '今日喺塔打贏一場'] };
const itemsText = items => Object.entries(items || {}).map(([k, n]) => `${n} × ${t(...(ITEMS[k] || [k, k]))}`).join(', ');
const prize = r => [r.coins ? `+${r.coins} 💧` : '', r.xp ? `+${r.xp} ${t('XP', '經驗')}` : '', itemsText(r.items)].filter(Boolean).join(' · ');

function daysLeft(ends) {
  const ms = new Date(ends) - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

// minimised (remembered on this phone): a one-line card, so the boss card below stays in view
const MIN_KEY = 'gob_xmas_min';
const isMin = () => { try { return localStorage.getItem(MIN_KEY) === '1'; } catch { return false; } };
const setMin = on => { try { on ? localStorage.setItem(MIN_KEY, '1') : localStorage.removeItem(MIN_KEY); } catch {} };

function miniHtml(x, left) {
  const ready = (x.quests || []).filter(q => q.have >= q.need && !q.claimed).length + (x.daily || []).filter(q => q.have >= q.need && !q.claimed).length;
  const bits = [
    x.live && x.checked_in && !x.gift ? `<span class="xm-chip hot">🎁 ${t('Present ready', '有禮物拆')}</span>` : '',
    ready ? `<span class="xm-chip hot">${t(`${ready} to claim`, `${ready} 個獎未領`)}</span>` : '',
    x.live ? `<span class="xm-chip">🎟️ ${x.tickets ?? 0}</span>` : '',
  ].join('');
  return `<section class="card xmas-card mini" id="xmasCard">
    <button type="button" class="xm-mini-row" id="xmToggle" aria-expanded="false">
      <span class="xm-mini-head"><b>🎄 ${t('Christmas event', '聖誕活動')}</b> <span class="muted small">${x.live ? t(`${left} day${left === 1 ? '' : 's'} left`, `仲有 ${left} 日`) : t('over: claim your rewards', '完咗：領返獎勵')}</span></span>
      <span class="xm-chips">${bits}</span><span class="xm-caret" aria-hidden="true">⌄</span>
      <span class="sr-only">${t('Show the Christmas event', '打開聖誕活動')}</span>
    </button>
  </section>`;
}

function cardHtml(x, short) {
  const left = daysLeft(x.ends);
  const head = x.live
    ? t(`🎄 Christmas event · ends 1 Jan · ${left} day${left === 1 ? '' : 's'} left`, `🎄 聖誕活動 · 1 月 1 日完 · 仲有 ${left} 日`)
    : t('🎄 Christmas event is over: claim what you finished this week', '🎄 聖誕活動完咗：今個星期內領返完成咗嘅獎勵');
  const boosts = `<p class="small xm-boosts">${t('December monsters turn up on 30% of wild tower fights; December and Christmas monsters are 1.5× easier to catch; tower coins +50%. Christmas week (21–27 Dec): Santa-Couch Krampus is every group’s boss.', '十二月新怪物會喺 30% 普通塔層戰鬥出現；十二月同聖誕怪物捉嘅機會 ×1.5；塔金幣 +50%。聖誕週（12 月 21–27 日）：每個 group 嘅魔王都係聖誕懶鬼坎卜斯。')}</p>`;
  if (short) return `<section class="card xmas-card short"><b>${head}</b>${x.live ? boosts : ''}</section>`;
  if (isMin()) return miniHtml(x, left);
  const g = x.gift;
  const gift = !x.live ? ''
    : g ? `<p class="xm-gift done">🎁 ${t('Today’s present', '今日禮物')}: <b>${prize(g)}</b></p>`
    : x.checked_in ? `<button type="button" id="xmGift" class="xm-gift-btn">🎁 ${t('Open today’s present', '拆今日禮物')}</button>`
    : `<p class="muted small xm-gift">🎁 ${t('Check in today to open a present (a big one on Christmas Day).', '今日打卡就可以拆禮物（聖誕節嗰日有大禮）。')}</p>`;
  const qs = x.quests.map(q => {
    const done = q.have >= q.need, pct = Math.min(100, Math.round(100 * q.have / q.need));
    return `<li class="xm-q ${q.claimed ? 'claimed' : ''}">
      <div class="xm-q-top"><b>${t(...QUESTS[q.id])}</b><span class="muted small">${Math.min(q.have, q.need)} / ${q.need}</span></div>
      <div class="xm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${q.need}" aria-valuenow="${Math.min(q.have, q.need)}"><i style="width:${pct}%"></i></div>
      <div class="xm-q-bot"><span class="small">${prize(q)}</span>
        ${q.claimed ? `<span class="small">✓ ${t('Claimed', '已領')}</span>` : done ? `<button type="button" class="small-btn" data-xq="${q.id}">${t('Claim', '領獎')}</button>` : ''}</div></li>`;
  }).join('');
  // event art: Rafael's banner (swap EVENT_ART for the Christmas piece when it's ready)
  return `<section class="card xmas-card" id="xmasCard">
    <button type="button" class="xm-min-btn" id="xmToggle" aria-expanded="true">⌃ ${t('Minimise', '收埋')}</button>
    <figure class="xm-art"><img src="${EVENT_ART}" width="1031" height="490" loading="lazy" decoding="async" alt="${t('A lifter with a candy-cane barbell faces Santa-Couch Krampus, a gingerbread man, a gift box with teeth, an elf in fairy lights and a snowman', '一個人揸住拐杖糖槓鈴，對住聖誕懶鬼坎卜斯、薑餅人、有牙嘅禮物盒、纏住燈串嘅精靈同雪人')}"></figure>
    <span class="xm-pill">🎄 ${t('Limited event · 1 Dec – 1 Jan', '限時活動 · 12 月 1 日 – 1 月 1 日')}</span>
    <h3 class="xm-title">${t('Defeat Santa-Couch Krampus. Catch ’em before 1 Jan.', '打敗聖誕懶鬼坎卜斯。1 月 1 日前捉晒佢哋。')}</h3>
    <p class="muted small xm-lead">${t('Every group faces Krampus in Christmas week (21–27 Dec), while 4 festive excuse-monsters roam the Tower. Miss the window and they’re gone until next year.', '聖誕週（12 月 21–27 日）每個 group 都要對付坎卜斯，另外有 4 隻聖誕藉口怪喺塔入面出沒。錯過咗就要等明年。')}</p>
    ${x.live ? `<p class="small xm-left">${t(`${left} day${left === 1 ? '' : 's'} left`, `仲有 ${left} 日`)}</p>` : `<div class="card-head"><h3>${head}</h3></div>`}
    ${gift}${x.live ? boosts : ''}
    ${x.live ? `<h4 class="xm-sub">${t('Christmas monsters', '聖誕怪物')} · 🎟️ ${x.tickets ?? 0} ${t(`ticket${x.tickets === 1 ? '' : 's'}`, '張聖誕飛')}</h4>
    <p class="muted small xm-lead">${t('Finish a Christmas quest to get tickets. A ticket = a fight against the one you pick; bring balls to catch it.', '完成聖誕任務就有聖誕飛。一張飛 = 揀一隻嚟打；帶定球捉佢。')}</p>
    <ul class="xm-mons">${(x.monsters || []).map(m => `<li><canvas data-xsp="${m.idx}" width="96" height="80" aria-hidden="true"></canvas>
      <b class="small">${t(m.en, m.zh)}</b>${m.have ? `<span class="small">✓ ${t('Caught', '捉咗')}</span>` : ''}
      <button type="button" class="small-btn" data-xf="${m.idx}" ${(x.tickets ?? 0) < 1 ? 'disabled' : ''}>${t('Fight · 1 🎟️', '打 · 1 🎟️')}</button></li>`).join('')}</ul>
    <h4 class="xm-sub">${t('Today’s Christmas quests', '今日聖誕任務')}</h4>
    <ul class="xm-quests">${(x.daily || []).map(q => `<li class="xm-q ${q.claimed ? 'claimed' : ''}"><div class="xm-q-bot"><span><b class="small">${t(...DAILY[q.id])}</b> · <span class="small">+1 🎟️</span></span>
      ${q.claimed ? `<span class="small">✓ ${t('Claimed', '已領')}</span>` : q.have >= q.need ? `<button type="button" class="small-btn" data-xd="${q.id}">${t('Claim', '領獎')}</button>` : `<span class="muted small">${t('Not yet', '未做')}</span>`}</div></li>`).join('')}</ul>
    <h4 class="xm-sub">${t('Event quests', '活動任務')}</h4>` : ''}
    <ul class="xm-quests">${qs}</ul>
  </section>`;
}

// put the card into `slot` (an empty element); short = the tower page's one-liner
export async function mountXmas(slot, short = false) {
  if (!slot) return;
  let x;
  try { x = await api.xmasStatus(); } catch { return; }   // older database or offline: no card
  const left = x.quests.some(q => q.have >= q.need && !q.claimed);
  if (!x.live && (short || !left)) { slot.innerHTML = ''; return; }
  slot.innerHTML = cardHtml(x, short);
  if (short) return;
  slot.querySelector('#xmToggle')?.addEventListener('click', () => {
    setMin(!isMin()); slot.innerHTML = cardHtml(x, false); mountXmas(slot);
  });
  slot.querySelector('#xmGift')?.addEventListener('click', async e => {
    e.currentTarget.disabled = true;
    try { const g = await api.xmasGift(); toast(`🎁 ${prize(g)}`); } catch (err) { showError(err); }
    mountXmas(slot);
  });
  slot.querySelectorAll('canvas[data-xsp]').forEach(c => drawBoss(c, +c.dataset.xsp, 0, 'idle', false));
  slot.querySelectorAll('[data-xd]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { const r = await api.xmasClaimDaily(b.dataset.xd); toast(`🎄 ${prize(r)}`); } catch (err) { showError(err); }
    mountXmas(slot);
  });
  slot.querySelectorAll('[data-xf]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { const id = await api.xmasFight(+b.dataset.xf); location.hash = `#/battle/${id}`; } catch (err) { showError(err); b.disabled = false; }
  });
  slot.querySelectorAll('[data-xq]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { const r = await api.xmasClaim(b.dataset.xq); toast(`🎄 ${prize(r)}`); } catch (err) { showError(err); }
    mountXmas(slot);
  });
}

