// achievements.js - Achievement definitions, unlock tracking and the
// achievements screen rendering.
import { LEVELS } from './levels.js';
import { SYMBOLS, SYMBOL_TO_NAME, SYMBOL_TO_ICON, UI_EMOJI_TO_ICON } from './constants.js';
import { getUnlockedAchievements, saveUnlockedAchievements, loadStats, saveStats } from './storage.js';
import { formatScore } from './utils.js';
import {
  achievementsList,
  statsList,
  achievementToasts
} from './domElements.js';

// Live progress of the current game session. The checks read from this
// object; evaluateAchievements() turns it into unlocks.
const progress = {
  firstMove: false,
  firstMatch: false,
  maxMatchSize: 0,
  chainDepth: 0,
  clearAllTriggered: false,
  keepGoingUsed: false,
  wonLevel: false,
  finishedWithMovesLeft: false,
  allLevelsComplete: false
};

// Every achievement: id, name, badge icon, description and a check function. The check
// receives a context built by buildContext().
export const ACHIEVEMENTS = [
  {
    id: 'first-move',
    name: 'First Move',
    icon: '👆',
    description: 'Swap two tiles for the first time.',
    check: (ctx) => ctx.firstMove
  },
  {
    id: 'first-match',
    name: 'First Match',
    icon: '🎵',
    description: 'Find your first match.',
    check: (ctx) => ctx.firstMatch
  },
  {
    id: 'first-five-match',
    name: 'First 5-Match',
    icon: '🖐️',
    description: 'Make a match of 5 or more tiles at once.',
    check: (ctx) => ctx.maxMatchSize >= 5
  },
  {
    id: 'four-step-chain',
    name: '4-Step Chain',
    icon: '🔗',
    description: 'Trigger a chain of 4 match waves.',
    check: (ctx) => ctx.chainDepth >= 4
  },
  {
    id: 'first-keep-going',
    name: 'Keep Going',
    icon: '💪',
    description: 'Use Keep Going to add moves in a level.',
    check: (ctx) => ctx.keepGoingUsed
  },
  {
    id: 'win-a-level',
    name: 'Level Complete',
    icon: '🎉',
    description: 'Win a level.',
    check: (ctx) => ctx.wonLevel
  },
  {
    id: 'finish-with-5-moves',
    name: 'Finish with 5 Moves Left',
    icon: '🎯',
    description: 'Win a level with 5 or more moves left.',
    check: (ctx) => ctx.finishedWithMovesLeft
  },
  {
    id: 'complete-all-levels',
    name: 'Complete All Levels',
    icon: '🏆',
    description: 'Win the final level of the game.',
    check: (ctx) => ctx.allLevelsComplete
  },
  {
    id: 'clear-all',
    name: 'Clear All',
    icon: '⭐',
    description: 'Trigger a clear-all (star) special.',
    check: (ctx) => ctx.clearAllTriggered
  }
];

// Recording hooks, called from the game code as play happens.

// Test helper: reset in-memory achievement progress between tests.
export function resetAchievementsProgress() {
  Object.keys(progress).forEach((key) => {
    progress[key] = key === 'maxMatchSize' || key === 'chainDepth' ? 0 : false;
  });
  announcedUnlocks.clear();
}

// Called when a swap is registered (a valid swap that decrements movesLeft).
export function recordSwap() {
  progress.firstMove = true;
}

// Called with the per-swap matchedCounts after matches resolve.
export function recordMatchInfo(matchedCounts) {
  let total = 0;
  if (matchedCounts && typeof matchedCounts === 'object') {
    for (const value of Object.values(matchedCounts)) {
      if (typeof value !== 'number') { continue; }
      total += value;
    }
  }
  if (total > 0) { progress.firstMatch = true; }
}

// Called once for every actual match group with that group's size. Only the
// largest real group counts, so accumulated objective totals or special
// clears cannot fake a five-match. Every real match group also counts for
// "First Match", including matches that are not a level objective and Zen
// matches (Zen has no objectives, so matchedCounts stays empty there).
export function recordMatchGroup(size) {
  if (!Number.isFinite(size) || size <= 0) { return; }
  progress.firstMatch = true;
  if (size > progress.maxMatchSize) { progress.maxMatchSize = size; }
}

// Called once per match wave with the current chain count.
export function recordChain(chainCount) {
  if (chainCount > progress.chainDepth) { progress.chainDepth = chainCount; }
}

// Called when a clear-all (star) special is triggered.
export function recordClearAll() {
  progress.clearAllTriggered = true;
}

// Called when the player uses Keep Going.
export function recordKeepGoing() {
  progress.keepGoingUsed = true;
}

// Called when a level is won. movesLeft is the number of moves left when
// the win was detected.
export function recordLevelWin(level, movesLeft) {
  progress.wonLevel = true;
  if ((Number.isFinite(movesLeft) ? movesLeft : 0) >= 5) {
    progress.finishedWithMovesLeft = true;
  }
  if (level >= LEVELS.length) { progress.allLevelsComplete = true; }
}

function buildContext() {
  return {
    firstMove: progress.firstMove,
    firstMatch: progress.firstMatch,
    maxMatchSize: progress.maxMatchSize,
    chainDepth: progress.chainDepth,
    clearAllTriggered: progress.clearAllTriggered,
    keepGoingUsed: progress.keepGoingUsed,
    wonLevel: progress.wonLevel,
    finishedWithMovesLeft: progress.finishedWithMovesLeft,
    allLevelsComplete: progress.allLevelsComplete
  };
}

// Ids already announced this session. Kept in memory so a failed storage
// write cannot make the same unlock toast repeat on every move.
const announcedUnlocks = new Set();

// Checks every achievement once and unlocks the newly met ones.
// Returns the ids that were unlocked by this call.
export function evaluateAchievements() {
  const ctx = buildContext();
  const unlocked = getUnlockedAchievements();
  const newly = [];
  for (const achievement of ACHIEVEMENTS) {
    if (unlocked.includes(achievement.id) || announcedUnlocks.has(achievement.id)) { continue; }
    if (achievement.check(ctx)) { newly.push(achievement.id); }
  }
  if (newly.length === 0) { return []; }

  const all = Array.from(new Set([...unlocked, ...newly]));
  if (!saveUnlockedAchievements(all)) {
    // Storage is blocked or full: keep quiet until a write succeeds, so the
    // player is not spammed with the same announcement on every move.
    return [];
  }

  for (const id of newly) {
    const achievement = ACHIEVEMENTS.find((a) => a.id === id);
    if (achievement) {
      announcedUnlocks.add(id);
      // The toast lives in the polite #achievementToasts live region
      // (role="status"), so unlocks are announced without interrupting.
      showUnlockToast(achievement);
    }
  }
  return newly;
}

// A small message that fades, without interrupting play.
function showUnlockToast(achievement) {
  if (typeof document === 'undefined') { return; }
  let container = achievementToasts;
  if (!container) {
    container = document.createElement('div');
    container.id = 'achievementToasts';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = 'achievement-toast';
  toast.setAttribute('role', 'status');
  toast.textContent = `${achievement.name} unlocked: ${achievement.description}`;
  container.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 2600);
}

// Renders the achievements list (badge icon, name, description and locked
// or unlocked state beside the name) into the given element, or
// #achievementsList. The icon and tick are decorative: screen readers hear
// the name, description and Locked/Unlocked word.
// Live player statistics cached in memory so counts still update during the
// current visit even if localStorage is blocked.
let liveStats = null;

function ensureStats() {
  if (liveStats === null) {
    liveStats = loadStats();
  }
  return liveStats;
}

export function getStats() {
  const stats = ensureStats();
  return {
    ...stats,
    instruments: { ...stats.instruments }
  };
}

export function resetStatsCache() {
  liveStats = null;
}

export function recordGamePlayed() {
  const stats = ensureStats();
  stats.gamesPlayed += 1;
  saveStats(stats);
}

export function recordLevelWonStat() {
  const stats = ensureStats();
  stats.levelsWon += 1;
  saveStats(stats);
}

export function recordComboStat(chainCount) {
  if (!Number.isInteger(chainCount) || chainCount <= 0) { return; }
  const stats = ensureStats();
  if (chainCount > stats.biggestCombo) {
    stats.biggestCombo = chainCount;
    saveStats(stats);
  }
}

export function recordTilesMatched(symbolCounts) {
  if (!symbolCounts || typeof symbolCounts !== 'object') { return; }
  const stats = ensureStats();
  let changed = false;
  for (const symbol of SYMBOLS) {
    const count = symbolCounts[symbol];
    if (Number.isInteger(count) && count > 0) {
      stats.instruments[symbol] = (stats.instruments[symbol] || 0) + count;
      stats.tilesMatched += count;
      changed = true;
    }
  }
  if (changed) {
    saveStats(stats);
  }
}

export function getFavouriteInstrument(stats = ensureStats()) {
  let bestSymbol = null;
  let bestCount = 0;
  for (const symbol of SYMBOLS) {
    const count = stats?.instruments?.[symbol] || 0;
    if (count > bestCount) {
      bestCount = count;
      bestSymbol = symbol;
    }
  }
  if (!bestSymbol) { return null; }
  return {
    symbol: bestSymbol,
    name: SYMBOL_TO_NAME[bestSymbol] || bestSymbol,
    count: bestCount
  };
}

export function renderStatsSection(listEl) {
  const el = listEl || statsList;
  if (!el || typeof document === 'undefined') { return; }
  const stats = getStats();
  const favourite = getFavouriteInstrument(stats);

  const items = [
    { label: 'Games played', value: formatScore(stats.gamesPlayed) },
    { label: 'Levels won', value: formatScore(stats.levelsWon) },
    { label: 'Biggest combo', value: formatScore(stats.biggestCombo) },
    { label: 'Tiles matched', value: formatScore(stats.tilesMatched) },
    { label: 'Favourite instrument', favourite }
  ];

  el.innerHTML = '';
  for (const entry of items) {
    const item = document.createElement('li');
    item.className = 'stat-item';

    const label = document.createElement('span');
    label.className = 'stat-label';
    label.textContent = entry.label;

    const value = document.createElement('span');
    value.className = 'stat-value';
    if ('favourite' in entry) {
      if (entry.favourite) {
        const iconSrc = SYMBOL_TO_ICON[entry.favourite.symbol];
        if (iconSrc) {
          const img = document.createElement('img');
          img.className = 'ui-icon';
          img.src = iconSrc;
          img.alt = '';
          img.setAttribute('aria-hidden', 'true');
          value.appendChild(img);
          value.appendChild(document.createTextNode(' '));
        }
        value.appendChild(document.createTextNode(entry.favourite.name));
      } else {
        value.textContent = 'None yet';
      }
    } else {
      value.textContent = entry.value;
    }

    item.append(label, value);
    el.appendChild(item);
  }
}

export function renderAchievementsScreen(listEl) {
  renderStatsSection();
  const el = listEl || achievementsList;
  if (!el || typeof document === 'undefined') { return; }
  const unlocked = getUnlockedAchievements();
  el.innerHTML = '';
  for (const achievement of ACHIEVEMENTS) {
    const isUnlocked = unlocked.includes(achievement.id);
    const item = document.createElement('li');
    item.className = `achievement-badge${isUnlocked ? ' achievement-unlocked' : ' achievement-locked'}`;
    item.dataset.id = achievement.id;

    const icon = document.createElement('span');
    icon.className = 'achievement-icon';
    icon.setAttribute('aria-hidden', 'true');
    const iconSrc = UI_EMOJI_TO_ICON[achievement.icon];
    if (iconSrc) {
      const img = document.createElement('img');
      img.className = 'ui-icon';
      img.src = iconSrc;
      img.alt = '';
      icon.appendChild(img);
    } else {
      icon.textContent = achievement.icon;
    }

    const name = document.createElement('span');
    name.className = 'achievement-name';
    name.textContent = achievement.name;

    const status = document.createElement('span');
    status.className = 'achievement-status';
    if (isUnlocked) {
      const tick = document.createElement('span');
      tick.className = 'achievement-tick';
      tick.setAttribute('aria-hidden', 'true');
      tick.textContent = '✓';
      status.appendChild(tick);
    }
    status.appendChild(document.createTextNode(isUnlocked ? 'Unlocked' : 'Locked'));

    // Name and status share a header line; flex-wrap lets the status drop
    // under the name when the text is large instead of squeezing it.
    const header = document.createElement('div');
    header.className = 'achievement-header';
    header.append(name, status);

    const description = document.createElement('p');
    description.className = 'achievement-description';
    description.textContent = achievement.description;

    const details = document.createElement('div');
    details.className = 'achievement-details';
    details.append(header, description);

    item.append(icon, details);
    el.appendChild(item);
  }
}
