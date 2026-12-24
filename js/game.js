// The Game page: everything that isn't training lives here (character, boss, events, tower, pets, moves,
// quests, season, friendly matches). Reached from the Me page; hidden when the game is switched off.
import * as api from './supa.js';
import { t } from './i18n.js';
import { esc, render, slideChips } from './ui.js';
import { characterCardHtml, mountCharacterCard } from './gym.js';
import { cleanAvatar } from './pixel.js';
import { bossCardHtml, mountBoss } from './boss.js';
import { mountXmas } from './xmas.js';
import { advCardHtml, movesCardHtml, mountMoves, matchesCardHtml, mountMatches } from './battle.js';
import { questsCardHtml, mountQuests } from './quests.js';
import { seasonCardHtml, mountSeason } from './season.js';

export async function gameScreen(user, groupId) {
  const groups = await api.myGroups();
  let last = null; try { last = localStorage.getItem('gob_last_group'); } catch { /* private mode */ }
  const g = groups.find(x => x.id === groupId) || groups.find(x => x.id === last) || groups[0] || null;
  const [profile, card, boss, board] = await Promise.all([api.getProfile(user.id), api.characterCard(user.id).catch(() => null),
    g ? api.groupBoss(g.id).catch(() => null) : null, g ? api.leaderboard(g.id).catch(() => []) : []]);
  const av = cleanAvatar(profile.avatar, user.id);
  const el = render(`
    <header class="page-head"><div><h2>${t('Game', '遊戲')}</h2><p class="muted">${t('Your training powers your character', '你嘅訓練會變成角色嘅能力')}</p></div><a class="link" href="#/me">‹ ${t('Me', '我')}</a></header>
    ${advCardHtml()}
    ${groups.length > 1 ? `<nav class="grp-switch" aria-label="${t('Whose boss', '邊個 group 嘅魔王')}">${groups.map(x => `<a href="#/game/${x.id}" class="${x.id === g.id ? 'on' : ''}" ${x.id === g.id ? 'aria-current="page"' : ''}>${esc(x.name)}</a>`).join('')}</nav>` : ''}
    ${bossCardHtml(boss)}
    <div id="xmasSlot"></div>
    ${characterCardHtml(card, profile.display_name, av)}
    ${movesCardHtml(true)}
    ${questsCardHtml()}
    ${seasonCardHtml()}
    ${matchesCardHtml()}`);
  slideChips(el.querySelector('.grp-switch'), 'gob_chip_game');
  mountCharacterCard(el, av, user.id);
  if (g) { mountBoss(el, boss, g.id); mountMatches(el, user, g.id, board); }
  mountXmas(el.querySelector('#xmasSlot'));
  mountMoves(el, user, true);
  mountQuests(el);
  mountSeason(el, () => {});
}
