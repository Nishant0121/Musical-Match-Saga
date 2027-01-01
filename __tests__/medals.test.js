jest.mock('../src/domElements.js', () => new Proxy({}, {
  get(_target, property) {
    return globalThis.document?.getElementById(String(property)) || undefined;
  }
}));

import fs from 'fs';
import path from 'path';
import {
  calculateMedal,
  getNextMedalHint,
  formatLeaderboardMedals,
  pickBetterMedal
} from '../src/medals.js';
import {
  LEVEL_BESTS_KEY,
  LEADERBOARD_KEY,
  saveLevelBest,
  getLevelBest,
  getLevelBestMedal,
  getAllLevelMedals,
  addLeaderboardEntry,
  getLeaderboard
} from '../src/storage.js';
import {
  computeLevelMapProgress,
  renderLevelMap,
  cancelMascotWalk
} from '../src/levelMap.js';
import { LEVELS } from '../src/levels.js';
import { gameState } from '../src/gameState.js';
import { INITIAL_LIVES } from '../src/constants.js';
import { handleLevelWin, handleLevelLose, resetFinishedGameRecorded } from '../src/levelOutcomes.js';

function createMapDom() {
  document.body.innerHTML = `
    <p id="levelMapSummary"></p>
    <div id="levelMapViewport">
      <div id="levelMapTrack">
        <ol id="levelMapList"></ol>
      </div>
    </div>
  `;
  return {
    summary: document.getElementById('levelMapSummary'),
    viewport: document.getElementById('levelMapViewport'),
    track: document.getElementById('levelMapTrack'),
    list: document.getElementById('levelMapList')
  };
}

describe('medals (#72)', () => {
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

  afterEach(() => {
    cancelMascotWalk();
  });

  describe('calculateMedal and hints', () => {
    test('awards gold at >=50%, silver at >=25%, bronze otherwise', () => {
      // Exact boundaries on 20 moves: 25% = 5, 50% = 10.
      expect(calculateMedal(20, 10)).toBe('gold');
      expect(calculateMedal(20, 9)).toBe('silver');
      expect(calculateMedal(20, 5)).toBe('silver');
      expect(calculateMedal(20, 4)).toBe('bronze');
      expect(calculateMedal(20, 0)).toBe('bronze');

      // Odd move count (15 moves): 50% -> ceil(7.5) = 8, 25% -> ceil(3.75) = 4.
      expect(calculateMedal(15, 8)).toBe('gold');
      expect(calculateMedal(15, 7)).toBe('silver');
      expect(calculateMedal(15, 4)).toBe('silver');
      expect(calculateMedal(15, 3)).toBe('bronze');
    });

    test('always awards bronze when Keep Going extra moves were used', () => {
      expect(calculateMedal(20, 12, { keepGoingUsed: true })).toBe('bronze');
      expect(calculateMedal(20, 6, { keepGoingUsed: true })).toBe('bronze');
    });

    test('builds concise next-medal hints and omits them for gold or Keep Going', () => {
      expect(getNextMedalHint('silver', 20, 8)).toBe('2 more moves left for gold');
      expect(getNextMedalHint('silver', 20, 9)).toBe('1 more move left for gold');
      expect(getNextMedalHint('bronze', 20, 3)).toBe('2 more moves left for silver');
      expect(getNextMedalHint('bronze', 20, 4)).toBe('1 more move left for silver');
      expect(getNextMedalHint('gold', 20, 10)).toBeNull();
      expect(getNextMedalHint('bronze', 20, 10, { keepGoingUsed: true })).toBeNull();
    });

    test('picks the higher-ranked medal', () => {
      expect(pickBetterMedal('bronze', 'silver')).toBe('silver');
      expect(pickBetterMedal('gold', 'silver')).toBe('gold');
      expect(pickBetterMedal(null, 'bronze')).toBe('bronze');
    });
  });

  describe('storage persistence and backwards compatibility', () => {
    test('reads legacy score-only levelBests with no medal until won again', () => {
      localStorage.setItem(LEVEL_BESTS_KEY, JSON.stringify({ 1: 1200, 2: 950 }));
      expect(getLevelBest(1)).toBe(1200);
      expect(getLevelBestMedal(1)).toBeNull();
      expect(getAllLevelMedals()).toEqual({});

      // Lower score with a better medal keeps both best score and new medal.
      const res = saveLevelBest(1, 800, 'silver');
      expect(res).toEqual({ best: 1200, isNewBest: false, medal: 'silver', isNewMedal: false, saved: true });
      expect(getLevelBest(1)).toBe(1200);
      expect(getLevelBestMedal(1)).toBe('silver');

      // Upgrading medal keeps the better medal; downgrading never overwrites it.
      expect(saveLevelBest(1, 700, 'gold')).toEqual({
        best: 1200, isNewBest: false, medal: 'gold', isNewMedal: true, saved: true
      });
      expect(saveLevelBest(1, 1500, 'bronze')).toEqual({
        best: 1500, isNewBest: true, medal: 'gold', isNewMedal: false, saved: true
      });
      expect(getLevelBest(1)).toBe(1500);
      expect(getLevelBestMedal(1)).toBe('gold');
    });

    test('formats leaderboard medals and keeps legacy entries without zeros', () => {
      expect(formatLeaderboardMedals({ gold: 3, silver: 5, bronze: 2 })).toBe('3 gold, 5 silver, 2 bronze');
      expect(formatLeaderboardMedals({ gold: 1, silver: 0, bronze: 2 })).toBe('1 gold, 2 bronze');
      expect(formatLeaderboardMedals({ gold: 0, silver: 0, bronze: 0 })).toBe('');
      expect(formatLeaderboardMedals(undefined)).toBe('');

      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify([
        { score: 500, level: 5, date: 1000, timerMode: 'normal', completed: false }
      ]));
      addLeaderboardEntry({
        score: 900,
        level: 20,
        date: 2000,
        timerMode: 'normal',
        completed: true,
        medals: { gold: 3, silver: 5, bronze: 2 }
      });

      const entries = getLeaderboard();
      expect(entries[0].medals).toEqual({ gold: 3, silver: 5, bronze: 2 });
      expect(entries[1]).not.toHaveProperty('medals');
    });

    test('privacy.html documents medals in levelBests and leaderboard', () => {
      const privacyHtml = fs.readFileSync(path.resolve(__dirname, '..', 'privacy.html'), 'utf8');
      expect(privacyHtml).toMatch(/best medal/i);
      expect(privacyHtml).toMatch(/gold,\s*silver and bronze medals/i);
    });
  });

  describe('level map medals and replay buttons', () => {
    test('shows medal words under won levels, makes won levels replay buttons, and keeps locked levels non-focusable', () => {
      const dom = createMapDom();
      const onReplayLevel = jest.fn();
      const progress = computeLevelMapProgress({ highestLevel: 3, savedProgress: { level: 4 }, totalLevels: LEVELS.length });
      renderLevelMap(dom, progress, {
        reducedMotion: true,
        levelMedals: { 1: 'gold', 2: 'silver' },
        onReplayLevel
      });

      const level1 = dom.list.querySelector('[data-level="1"]');
      const level2 = dom.list.querySelector('[data-level="2"]');
      const level3 = dom.list.querySelector('[data-level="3"]');
      const level5 = dom.list.querySelector('[data-level="5"]');

      expect(level1.querySelector('.level-map-medal-word').textContent).toBe('Gold');
      expect(level2.querySelector('.level-map-medal-word').textContent).toBe('Silver');
      expect(level3.querySelector('.level-map-medal')).toBeNull();

      const btn1 = level1.querySelector('button');
      const btn2 = level2.querySelector('button');
      const btn3 = level3.querySelector('button');
      expect(btn1.getAttribute('aria-label')).toBe('Level 1, gold medal, replay');
      expect(btn2.getAttribute('aria-label')).toBe('Level 2, silver medal, replay');
      expect(btn3.getAttribute('aria-label')).toBe('Level 3, complete, replay');
      expect(level5.querySelector('button')).toBeNull();

      btn2.click();
      expect(onReplayLevel).toHaveBeenCalledWith(2);

      // Arrow keys move between replayable buttons.
      btn1.focus();
      dom.list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      expect(document.activeElement).toBe(btn2);
      dom.list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      expect(document.activeElement).toBe(btn1);
    });
  });

  describe('gold life bonus and replay isolation in levelOutcomes', () => {
    function setupOutcomeDom() {
      document.body.innerHTML = `
        <div id="livesDisplay">Lives: 3</div>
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
          <p id="levelScore" class="hidden"></p>
          <p id="levelBest" class="hidden"></p>
          <p id="newLevelBest" class="hidden"></p>
          <button id="confirmNextLevelBtn">Next Level</button>
          <button id="backToMapBtn" class="hidden">Back to map</button>
        </div>
        <div id="restartLevelModal" class="modal hidden">
          <h2 id="restartLevelTitle">Restart Level?</h2>
          <button id="confirmRestartBtn">Yes, Restart</button>
          <button id="restartBackToMapBtn" class="hidden">Back to map</button>
        </div>
      `;
    }

    test('gold medal in normal play restores 1 life up to INITIAL_LIVES', async () => {
      setupOutcomeDom();
      gameState.mode = 'levels';
      gameState.level = 1; // 15 moves -> 8+ left is gold
      gameState.movesLeft = 9;
      gameState.lives = 3;
      gameState.score = 100;
      gameState.totalScore = 100;

      await handleLevelWin();
      expect(gameState.lives).toBe(4);
      expect(gameState.medals.gold).toBe(1);
      expect(document.getElementById('levelMedal').textContent).toContain('Gold medal!');
      expect(document.getElementById('levelLifeBonus').classList.contains('hidden')).toBe(false);
      expect(document.getElementById('levelNextMedalHint').classList.contains('hidden')).toBe(true);

      // Already at max lives -> never exceeds INITIAL_LIVES.
      gameState.levelComplete = false;
      gameState.lives = INITIAL_LIVES;
      gameState.movesLeft = 9;
      await handleLevelWin();
      expect(gameState.lives).toBe(INITIAL_LIVES);
      expect(document.getElementById('levelLifeBonus').classList.contains('hidden')).toBe(true);
    });

    test('replay win saves better medal/score without changing totalScore, stats, achievements, or lives, and replay loss keeps lives', async () => {
      setupOutcomeDom();
      saveLevelBest(2, 200, 'bronze');
      gameState.mode = 'replay';
      gameState.level = 2; // 16 moves -> 8+ is gold
      gameState.movesLeft = 10;
      gameState.lives = 2;
      gameState.score = 50;
      gameState.totalScore = 777;
      gameState.medals = { gold: 0, silver: 0, bronze: 1 };
      const statsBefore = localStorage.getItem('musicalMatchSaga.stats');
      const achievementsBefore = localStorage.getItem('musicalMatchSaga.achievements');

      await handleLevelWin();
      expect(gameState.lives).toBe(2);
      expect(gameState.totalScore).toBe(777);
      expect(gameState.medals).toEqual({ gold: 0, silver: 0, bronze: 1 });
      expect(localStorage.getItem('musicalMatchSaga.stats')).toBe(statsBefore);
      expect(localStorage.getItem('musicalMatchSaga.achievements')).toBe(achievementsBefore);
      expect(getLevelBest(2)).toBe(250); // 50 + 10 * 20 move bonus
      expect(getLevelBestMedal(2)).toBe('gold');
      expect(document.getElementById('confirmNextLevelBtn').classList.contains('hidden')).toBe(true);
      expect(document.getElementById('backToMapBtn').classList.contains('hidden')).toBe(false);
      expect(document.getElementById('levelLifeBonus').classList.contains('hidden')).toBe(true);

      // Losing a replay does not cost a life and shows Back to map.
      gameState.levelComplete = false;
      gameState.lives = 2;
      await handleLevelLose(
        document.getElementById('restartLevelModal'),
        document.getElementById('confirmRestartBtn'),
        document.getElementById('confirmNextLevelBtn')
      );
      expect(gameState.lives).toBe(2);
      expect(document.getElementById('restartLevelTitle').textContent).toBe('Replay failed');
      expect(document.getElementById('restartBackToMapBtn').classList.contains('hidden')).toBe(false);
    });
  });
});
