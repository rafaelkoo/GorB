// Boot + hash router.
// Routes: #/all  #/g/<group>  #/h/<group> (history)  #/gym/<group>  #/checkin/<group>  #/join/<code>  #/log  #/food[/<day>]  #/prog[/body]  #/game  #/p/<user>  #/r/<group>[/<measure>]  #/me
import { configured, sb, currentUser, getProfile, updateProfile } from './supa.js';
import * as ui from './ui.js';
import { logScreen, progressScreen } from './tracker.js';
import { meScreen } from './me.js';
import { ranksScreen } from './ranks.js';
import { planScreen } from './plan.js';
import { libraryScreen, closeExercise } from './exsheet.js';
import { reviewScreen } from './review.js';
import { stopGym } from './gym.js';
import { historyScreen } from './history.js';
import { progScreen } from './progress.js';
import { gameScreen } from './game.js';
import { foodScreen } from './food.js';
import { gameOn, setGameState, foodOn, setFoodState } from './gamestate.js';
import { startPxSwap } from './pxswap.js';

startPxSwap();   // game emoji → pixel icons
import { chatScreen, closeChat } from './chat.js';
import { towerScreen, battleScreen, closeBattle, movesScreen } from './battle.js';
import { shopScreen, petsScreen, lairScreen, dexScreen } from './pets.js';
import { groupsHome, joinPreview, groupSettings } from './groups.js';
import { applyTheme } from './theme.js';
import { t, getLang, setLang, hasChosenLang } from './i18n.js';
import { ICON } from './icons.js';
import { dockSlide, initMotion, markRoute } from './motion.js';
import { registerCustom } from './exercises.js';
import { customExercises, chatUnread, foodSettings } from './supa.js';

// exercises people added (yours + groupmates'), refreshed at most once a minute or when told to
let customAt = 0;
async function loadCustom(user) {
  if (Date.now() - customAt < 5000) return;
  try { registerCustom(await customExercises(), user.id); customAt = Date.now(); } catch { /* keep what we had */ }
}
window.addEventListener('customchange', () => { customAt = 0; });
window.addEventListener('chatread', () => chatDot());
// coming back to the app (switching from another app or tab) picks up what groupmates added meanwhile
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { customAt = 0; } });

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller, t0 = performance.now(); let touched = false, told = false;
  addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true });
  navigator.serviceWorker.register('sw.js').then(reg => {
    // coming back to the app counts as opening it: look for a new version (at most every 10 minutes)
    let last = Date.now(); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 6e5) { last = Date.now(); reg.update().catch(() => {}); } });
  }).catch(() => {});
  // A new version has arrived but this page still runs the old one. Just opened and untouched: swap now.
  // Otherwise ask, so nobody loses what they are typing or a photo they are picking.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || told) return; told = true;
    if (!touched && performance.now() - t0 < 8000) { location.reload(); return; }
    const b = document.createElement('button'); b.className = 'new-ver'; b.type = 'button'; b.textContent = t('New version ready. Tap to update', '有新版本，撳呢度更新'); b.onclick = () => location.reload(); document.body.append(b);
  });
}

const PENDING_JOIN = 'gob_pending_join';
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// bottom tabs: Group (last group opened) · Log · Food (if you use it) · Progress · Me
const GAME_PAGES = new Set(['game', 'tower', 'pets', 'shop', 'lair', 'dex', 'moves', 'battle']);
function drawTabs(page) {
  const g = store.get('gob_last_group');
  const on = GAME_PAGES.has(page) ? 'me' : { log: 'log', plan: 'log', lib: 'log', food: 'food', prog: 'chart', review: 'chart', me: 'me' }[page] || 'group';
  const tab = (id, href, label) => `<a href="${href}" class="${on === id ? 'on' : ''}" ${on === id ? 'aria-current="page"' : ''}><i class="ti">${ICON[id](22)}</i><span>${label}</span></a>`;
  const bar = document.getElementById('tabs'), was = bar.querySelector('a.on .ti')?.getBoundingClientRect();
  bar.innerHTML =
    tab('group', g ? `#/g/${g}` : '#/all', t('Group', 'Group')) +
    tab('log', '#/log', t('Log', '記錄')) +
    (foodOn() ? tab('food', '#/food', t('Food', '飲食')) : '') +
    tab('chart', '#/prog', t('Progress', '進度')) +
    tab('me', '#/me', t('Me', '我'));
  dockSlide(bar, was);
  chatDot();
}
// red dot on the Group tab when any of your group chats has unread messages
async function chatDot() {
  try {
    const n = Object.values(await chatUnread()).reduce((a, b) => a + b, 0);
    const a = document.querySelector('#tabs a:first-child'); if (!a) return;
    a.querySelector('.tab-dot')?.remove();
    if (n) a.insertAdjacentHTML('beforeend', `<i class="tab-dot" aria-label="${t(`${n} unread`, `${n} 個未讀`)}"></i>`);
  } catch { /* chat not set up yet */ }
}

let synced = false, foodAsked = false;
async function route() {
  applyTheme();
  markRoute();
  ui.releaseCamera();
  closeExercise();
  closeChat();
  stopGym();
  closeBattle();
  if (!configured) return ui.notConfigured();

  const [, page, arg, arg2] = (location.hash || '#/').split('/');
  // remember an invite link opened before signing in
  if (page === 'join' && arg) store.set(PENDING_JOIN, arg);

  const user = await currentUser();
  const tabs = document.getElementById('tabs');
  tabs.hidden = !user || page === 'checkin';
  if (!user) return ui.signIn(route);

  const profile = await getProfile(user.id);
  // one language across phones: a choice made on this phone wins, otherwise use the saved one
  if (!synced) {
    synced = true;
    if (!hasChosenLang() && profile.lang && profile.lang !== getLang()) setLang(profile.lang);
    else if (profile.lang !== getLang()) updateProfile(user.id, { lang: getLang() }).catch(() => {});
  }
  if (!profile.display_name) return ui.pickName(user, route);

  const pending = store.get(PENDING_JOIN);
  if (pending) { localStorage.removeItem(PENDING_JOIN); return joinPreview(user, pending); }

  setGameState(profile.game_on);
  if (!foodAsked) { foodAsked = true; try { setFoodState((await foodSettings(user.id))?.show_tab); } catch { foodAsked = false; } }   // before migration 071, or offline: no tab
  await loadCustom(user);
  drawTabs(page);
  if (page === 'g' && arg) { store.set('gob_last_group', arg); return ui.group(user, arg); }
  if (page === 'c' && arg) { store.set('gob_last_group', arg); return chatScreen(user, arg); }
  if (page === 'checkin' && arg) return ui.checkin(user, arg);
  if (page === 'log') return logScreen(user);
  if (page === 'food') { if (!foodOn()) { location.replace('#/me'); return; } return foodScreen(user, arg); }
  if (page === 'prog' || (page === 'p' && (arg === 'me' || arg === user.id))) return progScreen(user, page === 'prog' ? arg : null);
  if (page === 'p' && arg) return progressScreen(user, arg);
  if (page === 'r' && arg) return ranksScreen(user, arg, arg2);
  if (page === 'h' && arg) return historyScreen(user, arg);
  if (page === 'me') return meScreen(user);
  if (page === 'preview' && arg) return joinPreview(user, decodeURIComponent(arg));
  if (page === 'gs' && arg) return groupSettings(user, arg);
  if (GAME_PAGES.has(page) && !gameOn()) { location.replace('#/me'); return; }
  if (page === 'game') return gameScreen(user, arg);
  if (page === 'tower') return towerScreen(user);
  if (page === 'pets') return petsScreen(user);
  if (page === 'shop') return shopScreen(user);
  if (page === 'lair') return lairScreen(user);
  if (page === 'dex') return dexScreen(user);
  if (page === 'moves') return movesScreen(user);
  if (page === 'battle' && arg) return battleScreen(user, arg);
  if (page === 'plan') return planScreen(user, arg);
  if (page === 'lib') return libraryScreen(user);
  if (page === 'review') return reviewScreen(user);
  return groupsHome(user, { auto: page !== 'all' });
}

const safeRoute = () => route().catch(ui.showError);
window.addEventListener('hashchange', safeRoute);
window.addEventListener('langchange', safeRoute);
window.addEventListener('tabschange', () => drawTabs((location.hash || '#/').split('/')[1]));
if (sb) sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') safeRoute(); });
initMotion(document.getElementById('app'));
safeRoute();

// every bottom sheet opens with transitions.dev's modal transition (06): t-modal, then is-open
// The phone's back button closes whatever is open on top (a photo, a sheet, a menu) instead of leaving
// the page: opening one adds a history entry, back pops it. Closing it yourself removes that entry again.
const OVERLAY = '.sheet, .lightbox, .msg-menu-wrap, .chest-wrap';
const isOverlay = n => n.nodeType === 1 && n.parentNode === document.body && n.matches?.(OVERLAY);
let overlays = [], skipPop = 0, closingByBack = null;
function closeOverlay(n) {
  // use the overlay's own close (so it tidies up after itself), else click its backdrop, else just remove it
  const btn = n.querySelector('[data-close], #close, .lb-close');
  if (btn) btn.click(); else n.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  if (document.body.contains(n)) { n.remove(); document.body.style.overflow = ''; }
}
new MutationObserver(list => {
  for (const m of list) {
    for (const n of m.addedNodes) if (isOverlay(n) && !overlays.includes(n)) { overlays.push(n); history.pushState({ gobOverlay: true }, ''); }
    for (const n of m.removedNodes) {
      const i = overlays.indexOf(n); if (i < 0) continue;
      overlays.splice(i, 1);
      if (closingByBack === n) { closingByBack = null; continue; }
      // closed by a tap: drop its history entry, unless the page has already moved on (a link inside it)
      if (history.state?.gobOverlay) { skipPop++; history.back(); }
    }
  }
}).observe(document.body, { childList: true });
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop--; return; }
  const n = overlays.at(-1); if (!n) return;
  closingByBack = n; closeOverlay(n);
});
new MutationObserver(list => {
  for (const m of list) for (const n of m.addedNodes) {
    const inner = n.nodeType === 1 && n.classList?.contains('sheet') ? n.querySelector('.sheet-in') : null;
    if (!inner) continue;
    inner.classList.add('t-modal');
    requestAnimationFrame(() => requestAnimationFrame(() => inner.classList.add('is-open')));
  }
}).observe(document.body, { childList: true });
