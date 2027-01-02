jest.mock('../src/domElements.js', () => new Proxy({}, {
  get(_target, property) {
    return globalThis.document?.getElementById(String(property)) || undefined;
  }
}));

import fs from 'fs';
import path from 'path';
import {
  DEFAULT_BACKGROUND,
  BACKGROUND_CLASS_NAMES,
  countMedalProgress,
  isBackgroundUnlocked,
  getBackgroundStatus,
  resolveBackground,
  getNewlyUnlockedBackgrounds,
  formatUnlockedBackgroundNotice,
  applyBoardBackground
} from '../src/backgrounds.js';
import {
  BACKGROUND_KEY,
  getBackground,
  saveBackground,
  saveLevelBest
} from '../src/storage.js';
import { gameState } from '../src/gameState.js';
import { INITIAL_LIVES } from '../src/constants.js';
import { handleLevelWin, resetFinishedGameRecorded } from '../src/levelOutcomes.js';

function medalsFor({ gold = 0, silver = 0, bronze = 0 }) {
  const medals = {};
  let level = 1;
  for (let i = 0; i < gold; i++) { medals[level++] = 'gold'; }
  for (let i = 0; i < silver; i++) { medals[level++] = 'silver'; }
  for (let i = 0; i < bronze; i++) { medals[level++] = 'bronze'; }
  return medals;
}

describe('board backgrounds unlocked by medals (#808)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetFinishedGameRecorded();
    gameState.mode = 'levels';
    gameState.level = 1;
    gameState.lives = INITIAL_LIVES;
    gameState.score = 0;
    gameState.totalScore = 0;
    gameState.movesLeft = 0;
    gameState.keepGoingUsed = false;
    gameState.levelComplete = false;
    gameState.medals = { gold: 0, silver: 0, bronze: 0 };
  });

  describe('unlock thresholds and derived progress', () => {
    test('Plain is always unlocked and bronze never unlocks patterned backgrounds', () => {
      const onlyBronze = medalsFor({ bronze: 20 });
      expect(countMedalProgress(onlyBronze)).toEqual({ silverOrGold: 0, gold: 0 });
      expect(isBackgroundUnlocked('plain', onlyBronze)).toBe(true);
      expect(isBackgroundUnlocked('stave', onlyBronze)).toBe(false);
      expect(isBackgroundUnlocked('piano', onlyBronze)).toBe(false);
      expect(isBackgroundUnlocked('stage', onlyBronze)).toBe(false);
    });

    test('unlocks Stave at 5 silver/gold, Piano at 10 silver/gold, and Stage at 10 gold', () => {
      expect(isBackgroundUnlocked('stave', medalsFor({ silver: 4 }))).toBe(false);
      expect(isBackgroundUnlocked('stave', medalsFor({ silver: 3, gold: 2 }))).toBe(true);
      expect(getBackgroundStatus('stave', medalsFor({ silver: 3 })).progressText).toBe(
        'Silver or gold on 5 levels (3 so far)'
      );

      expect(isBackgroundUnlocked('piano', medalsFor({ silver: 9 }))).toBe(false);
      expect(isBackgroundUnlocked('piano', medalsFor({ silver: 6, gold: 4 }))).toBe(true);
      expect(isBackgroundUnlocked('stage', medalsFor({ silver: 6, gold: 4 }))).toBe(false);

      expect(isBackgroundUnlocked('stage', medalsFor({ gold: 9 }))).toBe(false);
      expect(isBackgroundUnlocked('stage', medalsFor({ gold: 10 }))).toBe(true);
      expect(getBackgroundStatus('stage', medalsFor({ gold: 10 })).progressText).toBe('Unlocked');
    });

    test('falls back to plain for missing, unknown or locked choices', () => {
      const three = medalsFor({ silver: 3 });
      expect(resolveBackground(null, three)).toBe(DEFAULT_BACKGROUND);
      expect(resolveBackground('unknown', three)).toBe(DEFAULT_BACKGROUND);
      expect(resolveBackground('stave', three)).toBe(DEFAULT_BACKGROUND);
      expect(resolveBackground('stave', medalsFor({ silver: 5 }))).toBe('stave');
    });

    test('detects newly unlocked backgrounds accurately', () => {
      const before = medalsFor({ silver: 4 });
      const after = medalsFor({ silver: 5 });
      const unlocked = getNewlyUnlockedBackgrounds(before, after);
      expect(unlocked.map((b) => b.id)).toEqual(['stave']);
      expect(formatUnlockedBackgroundNotice(unlocked)).toBe(
        'New background unlocked: Stave lines and notes! Choose it in Settings.'
      );
      expect(getNewlyUnlockedBackgrounds(after, after)).toEqual([]);
    });
  });

  describe('storage persistence and blocked storage', () => {
    test('saves valid background IDs, rejects unknown ones, and defaults safely when blocked', () => {
      expect(BACKGROUND_KEY).toBe('musicalMatchSaga.background');
      expect(getBackground()).toBe('plain');
      expect(saveBackground('stave')).toBe(true);
      expect(getBackground()).toBe('stave');
      expect(saveBackground('nope')).toBe(false);
      expect(getBackground()).toBe('stave');

      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getBackground()).toBe('plain');
        expect(saveBackground('piano')).toBe(false);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
      }
    });
  });

  describe('DOM application, Zen mode and high-contrast CSS', () => {
    test('applyBoardBackground swaps classes, falls back when locked, and keeps Zen plain', () => {
      const el = document.createElement('main');
      expect(applyBoardBackground(el, 'stave', { levelMedals: medalsFor({ silver: 5 }) })).toBe('stave');
      expect(el.classList.contains('board-bg-stave')).toBe(true);

      expect(applyBoardBackground(el, 'piano', { levelMedals: medalsFor({ silver: 5 }) })).toBe('plain');
      BACKGROUND_CLASS_NAMES.forEach((cls) => expect(el.classList.contains(cls)).toBe(false));

      expect(applyBoardBackground(el, 'stave', { zen: true, levelMedals: medalsFor({ gold: 10 }) })).toBe('plain');
      BACKGROUND_CLASS_NAMES.forEach((cls) => expect(el.classList.contains(cls)).toBe(false));
    });

    test('high-contrast mode removes patterns and Zen mode keeps its own background', () => {
      const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'game.css'), 'utf8');
      expect(css).toMatch(/\.container\.game-active\.zen-active\s*\{[^}]*background:\s*var\(--color-zen-bg\)/);
      expect(css).toMatch(/:root\[data-theme="high-contrast"\] \.container\.game-active\.board-bg-stave/);
      expect(css).toMatch(/@media \(prefers-contrast: more\)/);
      const forcedColors = css.slice(css.indexOf('@media (forced-colors: active)'));
      expect(forcedColors).toMatch(/\.container\.game-active\.board-bg-stave[\s\S]*?background-image:\s*none;\s*background-color:\s*Canvas;/);
    });

    test('privacy.html documents musicalMatchSaga.background', () => {
      const privacyHtml = fs.readFileSync(path.resolve(__dirname, '..', 'privacy.html'), 'utf8');
      expect(privacyHtml).toContain('musicalMatchSaga.background');
    });
  });

  describe('unlock announcement in handleLevelWin', () => {
    test('announces a newly unlocked background once on Level Complete', async () => {
      document.body.innerHTML = `
        <div id="livesDisplay">Lives: 5</div>
        <div id="scoreDisplay">Score: 0</div>
        <div id="totalScoreDisplay">Total Score: 0</div>
        <div id="gameBoard"></div>
        <div id="saveFailedNotice" class="hidden"></div>
        <div id="sr-announcer"></div>
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle"></h2>
          <p id="levelMedal" class="hidden"></p>
          <p id="levelNextMedalHint" class="hidden"></p>
          <p id="levelLifeBonus" class="hidden"></p>
          <p id="levelBackgroundUnlock" class="hidden"></p>
          <p id="levelScore" class="hidden"></p>
          <p id="levelBest" class="hidden"></p>
          <p id="newLevelBest" class="hidden"></p>
          <button id="confirmNextLevelBtn">Next Level</button>
          <button id="backToMapBtn" class="hidden">Back to map</button>
        </div>
      `;
      for (let i = 1; i <= 4; i++) {
        saveLevelBest(i, 100, 'silver');
      }
      gameState.mode = 'levels';
      gameState.level = 5; // 20 moves -> 5+ is silver
      gameState.movesLeft = 6;
      gameState.score = 100;
      gameState.totalScore = 500;

      await handleLevelWin();
      const noticeEl = document.getElementById('levelBackgroundUnlock');
      expect(noticeEl.classList.contains('hidden')).toBe(false);
      expect(noticeEl.textContent).toBe(
        'New background unlocked: Stave lines and notes! Choose it in Settings.'
      );
    });
  });
});
