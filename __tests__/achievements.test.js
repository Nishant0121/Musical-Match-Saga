// Tests for achievements (issue #83): one test per achievement, each
// unlocking only once, plus storage and screen rendering.

jest.mock('../src/domElements.js', () => new Proxy({}, {
  get(_target, property) {
    const ids = {
      achievementsList: 'achievementsList',
      statsList: 'statsList',
      achievementToasts: 'achievementToasts'
    };
    return ids[property] ? globalThis.document.getElementById(ids[property]) : undefined;
  }
}));

import { UI_EMOJI_TO_ICON } from '../src/constants.js';
import {
  ACHIEVEMENTS,
  recordSwap,
  recordMatchInfo,
  recordMatchGroup,
  recordChain,
  recordClearAll,
  recordKeepGoing,
  recordLevelWin,
  evaluateAchievements,
  resetAchievementsProgress,
  renderAchievementsScreen,
  getStats,
  resetStatsCache,
  recordGamePlayed,
  recordLevelWonStat,
  recordComboStat,
  recordTilesMatched,
  getFavouriteInstrument,
  renderStatsSection
} from '../src/achievements.js';
import { getUnlockedAchievements, saveUnlockedAchievements, loadStats } from '../src/storage.js';
import { LEVELS } from '../src/levels.js';

beforeEach(() => {
  localStorage.clear();
  resetAchievementsProgress();
  resetStatsCache();
});

test('the list has at least eight achievements, each with id, name, icon, description and check', () => {
  expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(8);
  for (const achievement of ACHIEVEMENTS) {
    expect(typeof achievement.id).toBe('string');
    expect(typeof achievement.name).toBe('string');
    expect(typeof achievement.icon).toBe('string');
    expect(achievement.icon.length).toBeGreaterThan(0);
    expect(typeof achievement.description).toBe('string');
    expect(typeof achievement.check).toBe('function');
  }
  const ids = ACHIEVEMENTS.map((a) => a.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('storage saves and reads unlocked achievement ids separately from game progress', () => {
  expect(getUnlockedAchievements()).toEqual([]);
  expect(saveUnlockedAchievements(['first-move', 'first-match'])).toBe(true);
  expect(getUnlockedAchievements()).toEqual(['first-move', 'first-match']);
  expect(JSON.parse(localStorage.getItem('musicalMatchSaga.achievements'))).toEqual(['first-move', 'first-match']);
  expect(JSON.parse(localStorage.getItem('musicalMatchSaga'))).toBe(null);
});

test('first-move unlocks only once', () => {
  recordSwap();
  expect(evaluateAchievements()).toEqual(['first-move']);
  expect(getUnlockedAchievements().includes('first-move')).toBe(true);
  // A small toast is shown without interrupting play.
  const toast = document.querySelector('.achievement-toast');
  expect(toast).not.toBeNull();
  expect(toast.textContent).toContain('First Move');
  expect(evaluateAchievements()).toEqual([]);
  expect(getUnlockedAchievements()).toEqual(['first-move']);
});

test('first-match unlocks only once', () => {
  recordMatchInfo({ violin: 2 });
  expect(evaluateAchievements()).toEqual(['first-match']);
  expect(getUnlockedAchievements().includes('first-match')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('first-match unlocks for a match that is not a level objective', () => {
  // Gameplay calls recordMatchInfo with the objective counts (all zero for a
  // trumpet match, or in Zen mode) and recordMatchGroup for each real match.
  recordMatchInfo({ violin: 0 });
  recordMatchGroup(3);
  expect(evaluateAchievements()).toContain('first-match');
  expect(getUnlockedAchievements()).toContain('first-match');
});

test('a Zen match with an empty objective list unlocks first-match', () => {
  recordMatchInfo({});
  recordMatchGroup(3);
  expect(evaluateAchievements()).toContain('first-match');
});

test('invalid match group sizes do not unlock first-match', () => {
  for (const size of [0, -1, NaN, '3', null]) { recordMatchGroup(size); }
  expect(evaluateAchievements()).not.toContain('first-match');
});

test('first-five-match unlocks only once', () => {
  recordMatchGroup(5);
  const newlyFive = evaluateAchievements();
  expect(newlyFive).toContain('first-five-match');
  expect(getUnlockedAchievements().includes('first-five-match')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('first-five-match ignores accumulated objective totals', () => {
  recordMatchInfo({ violin: 3 });
  recordMatchInfo({ violin: 3 });
  expect(evaluateAchievements()).not.toContain('first-five-match');
  expect(getUnlockedAchievements().includes('first-five-match')).toBe(false);
});

test('a failed save does not repeat the unlock toast on every evaluation', () => {
  const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
  try {
    document.body.innerHTML = '';
    recordSwap();
    expect(evaluateAchievements()).toEqual([]);
    expect(document.querySelector('.achievement-toast')).toBeNull();
    expect(evaluateAchievements()).toEqual([]);
    expect(document.querySelector('.achievement-toast')).toBeNull();
    expect(getUnlockedAchievements()).toEqual([]);
  } finally {
    setItem.mockRestore();
  }
});

test('four-step-chain unlocks only once', () => {
  recordChain(4);
  expect(evaluateAchievements()).toEqual(['four-step-chain']);
  expect(getUnlockedAchievements().includes('four-step-chain')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('first-keep-going unlocks only once', () => {
  recordKeepGoing();
  expect(evaluateAchievements()).toEqual(['first-keep-going']);
  expect(getUnlockedAchievements().includes('first-keep-going')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('win-a-level unlocks only once', () => {
  recordLevelWin(1, 10);
  const newlyWin = evaluateAchievements();
  expect(newlyWin).toContain('win-a-level');
  expect(getUnlockedAchievements().includes('win-a-level')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('finish-with-5-moves unlocks only once', () => {
  recordLevelWin(1, 5);
  const newly = evaluateAchievements();
  expect(newly).toContain('finish-with-5-moves');
  expect(getUnlockedAchievements().includes('finish-with-5-moves')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('complete-all-levels unlocks only once', () => {
  recordLevelWin(LEVELS.length, 3);
  const newlyAll = evaluateAchievements();
  expect(newlyAll).toContain('complete-all-levels');
  expect(getUnlockedAchievements().includes('complete-all-levels')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('clear-all unlocks only once', () => {
  recordClearAll();
  expect(evaluateAchievements()).toEqual(['clear-all']);
  expect(getUnlockedAchievements().includes('clear-all')).toBe(true);
  expect(evaluateAchievements()).toEqual([]);
});

test('achievements screen shows locked and unlocked badges with descriptions', () => {
  recordSwap();
  recordMatchInfo({ violin: 2 });
  recordChain(4);
  recordClearAll();
  recordKeepGoing();
  recordLevelWin(1, 5);
  recordLevelWin(LEVELS.length, 3);
  const newly = evaluateAchievements();
  expect(newly.length).toBeGreaterThan(0);

  document.body.innerHTML = '<ul id="achievementsList" role="list"></ul>';
  renderAchievementsScreen();
  const items = document.getElementById('achievementsList').children;
  expect(items.length).toBe(ACHIEVEMENTS.length);
  for (const item of items) {
    const id = item.dataset.id;
    const achievement = ACHIEVEMENTS.find((a) => a.id === id);
    expect(item.textContent).toContain(achievement.name);
    expect(item.textContent).toContain(achievement.description);
    if (getUnlockedAchievements().includes(id)) {
      expect(item.classList.contains('achievement-unlocked')).toBe(true);
    } else {
      expect(item.classList.contains('achievement-locked')).toBe(true);
    }
  }
});

test('achievements screen shows a badge icon and the status beside the name', () => {
  saveUnlockedAchievements(['first-move']);
  document.body.innerHTML = '<ul id="achievementsList" role="list"></ul>';
  renderAchievementsScreen();

  for (const item of document.getElementById('achievementsList').children) {
    const achievement = ACHIEVEMENTS.find((a) => a.id === item.dataset.id);
    const icon = item.querySelector('.achievement-icon');
    expect(icon).not.toBeNull();
    const img = icon.querySelector('img.ui-icon');
    expect(img).not.toBeNull();
    expect(img.getAttribute('src')).toBe(UI_EMOJI_TO_ICON[achievement.icon]);
    expect(img.getAttribute('alt')).toBe('');
    expect(icon.getAttribute('aria-hidden')).toBe('true');

    // Name and status share the header; the description sits below it.
    const header = item.querySelector('.achievement-header');
    expect(header.querySelector('.achievement-name').textContent).toBe(achievement.name);
    expect(header.querySelector('.achievement-description')).toBeNull();
    expect(item.querySelector('.achievement-description').textContent).toBe(achievement.description);
  }

  const unlocked = document.querySelector('[data-id="first-move"]');
  const unlockedStatus = unlocked.querySelector('.achievement-header .achievement-status');
  expect(unlockedStatus.textContent).toContain('Unlocked');
  const tick = unlockedStatus.querySelector('.achievement-tick');
  expect(tick).not.toBeNull();
  expect(tick.textContent).toBe('✓');
  expect(tick.getAttribute('aria-hidden')).toBe('true');

  const locked = document.querySelector('[data-id="first-match"]');
  const lockedStatus = locked.querySelector('.achievement-header .achievement-status');
  expect(lockedStatus.textContent).toBe('Locked');
  expect(lockedStatus.querySelector('.achievement-tick')).toBeNull();
});

describe('player statistics', () => {
  test('counts games played, levels won, biggest combo, tiles matched, and favourite instrument', () => {
    recordGamePlayed();
    recordGamePlayed();
    recordLevelWonStat();
    recordComboStat(2);
    recordComboStat(4);
    recordComboStat(3); // lower than 4, must not overwrite
    recordTilesMatched({ '🎻': 5, '🎹': 8 });
    recordTilesMatched({ '🎻': 6 });

    expect(getStats()).toEqual(expect.objectContaining({
      gamesPlayed: 2,
      levelsWon: 1,
      biggestCombo: 4,
      tilesMatched: 19,
      instruments: { '🎻': 11, '🎹': 8 }
    }));
    expect(getFavouriteInstrument()).toEqual({
      symbol: '🎻',
      name: 'Violin',
      count: 11
    });
    expect(loadStats().tilesMatched).toBe(19);
  });

  test('continues counting in memory when localStorage is blocked', () => {
    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      recordGamePlayed();
      recordLevelWonStat();
      recordComboStat(3);
      recordTilesMatched({ '🎺': 4 });
      expect(getStats()).toEqual(expect.objectContaining({
        gamesPlayed: 1,
        levelsWon: 1,
        biggestCombo: 3,
        tilesMatched: 4
      }));
    } finally {
      setSpy.mockRestore();
    }
  });

  test('renderStatsSection displays plain-text stats and favourite instrument icon + name', () => {
    const list = document.createElement('ul');
    renderStatsSection(list);
    expect(list.textContent).toContain('None yet');

    recordGamePlayed();
    recordLevelWonStat();
    recordComboStat(5);
    recordTilesMatched({ '🥁': 7, '🎷': 2 });
    renderStatsSection(list);

    const text = list.textContent;
    expect(text).toContain('Games played1');
    expect(text).toContain('Levels won1');
    expect(text).toContain('Biggest combo5');
    expect(text).toContain('Tiles matched9');
    expect(text).toContain('Favourite instrument');
    expect(text).toContain('Drum');
    expect(list.querySelector('img.ui-icon')?.getAttribute('src')).toBe('images/instruments/drum.svg');
  });
});
