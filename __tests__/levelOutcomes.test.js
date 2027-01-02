// levelOutcomes.test.js - Unit tests for levelOutcomes.js
// Add your tests here
jest.mock('../src/domElements.js', () => new Proxy({}, {
  get(_target, property) {
    const ids = {
      backToMapBtn: 'backToMapBtn',
      confirmNextLevelBtn: 'confirmNextLevelBtn',
      congratsBackgroundUnlock: 'congratsBackgroundUnlock',
      congratsFinalScore: 'congratsFinalScore',
      congratsLeaderboardRank: 'congratsLeaderboardRank',
      congratsModal: 'congratsModal',
      congratsNewBest: 'congratsNewBest',
      gameBoard: 'gameBoard',
      gameOverFinalScore: 'gameOverFinalScore',
      gameOverLeaderboardRank: 'gameOverLeaderboardRank',
      gameOverLevel: 'gameOverLevel',
      gameOverModal: 'gameOverModal',
      gameOverNewBest: 'gameOverNewBest',
      levelBest: 'levelBest',
      levelBackgroundUnlock: 'levelBackgroundUnlock',
      levelLifeBonus: 'levelLifeBonus',
      levelMedal: 'levelMedal',
      levelNextMedalHint: 'levelNextMedalHint',
      levelScore: 'levelScore',
      livesDisplay: 'livesDisplay',
      newLevelBest: 'newLevelBest',
      nextLevelModal: 'nextLevelModal',
      nextLevelTitle: 'nextLevelTitle',
      restartBackToMapBtn: 'restartBackToMapBtn',
      restartHomeBtn: 'restartHomeBtn',
      restartLevelLives: 'restartLevelLives',
      restartLevelReason: 'restartLevelReason',
      restartLevelTitle: 'restartLevelTitle',
      scoreDisplay: 'scoreDisplay',
      totalScoreDisplay: 'totalScoreDisplay',
      saveFailedNotice: 'saveFailedNotice',
      srAnnouncer: 'sr-announcer'
    };
    return ids[property] ? globalThis.document.getElementById(ids[property]) : undefined;
  }
}));

jest.mock('../src/saveFailureNotice.js', () => {
  let saveFailureShown = false;
  const storage = jest.requireActual('../src/storage.js');
  const showNotice = (message) => {
    const notice = globalThis.document.getElementById('saveFailedNotice');
    if (notice) {
      notice.textContent = message;
      notice.classList.remove('hidden');
    }
  };
  const reportSaveFailureOnce = () => {
    if (saveFailureShown) { return; }
    saveFailureShown = true;
    showNotice("Couldn't save your progress. Your browser may be blocking storage.");
  };
  return {
    showNotice,
    reportSaveFailureOnce,
    clearProgressOrReport: () => {
      if (storage.loadGameProgress() === null) { return true; }
      if (storage.clearGameProgress()) { return true; }
      reportSaveFailureOnce();
      return false;
    },
    saveLevelStartOrReport: (levelStart) => {
      if (!storage.saveLevelStart(levelStart)) { reportSaveFailureOnce(); }
    },
    resetSaveFailureNotice: () => {
      saveFailureShown = false;
    }
  };
});

import { gameState, resetGameState, invalidateGameSession } from '../src/gameState.js';
import { handleLevelWin, handleLevelLose, resetBestScoreAtStart, restoreBestScoreAtStart, resetFinishedGameRecorded } from '../src/levelOutcomes.js';
import { LEVELS } from '../src/levels.js';
import { getHighScore, getHighestLevel, loadGameProgress, saveGameProgress, saveHighScore, saveHighestLevel, isValidSaveExceptBoard, getLeaderboard, LEADERBOARD_KEY, getLevelBest, saveLevelBest } from '../src/storage.js';
import { BOARD_SIZE, SYMBOLS, TIMER_MODES, MOVE_BONUS, TIME_BONUS } from '../src/constants.js';
import { resetSaveFailureNotice } from '../src/saveFailureNotice.js';

describe('levelOutcomes', () => {
  beforeEach(() => {
    // Reset gameState before each test
    gameState.mode = 'levels';
    gameState.levelComplete = false;
    gameState.levelEndSave = null;
    gameState.timerActive = false;
    gameState.timerInterval = null;
    gameState.lives = 3; // Assuming INITIAL_LIVES is 3
    gameState.level = 1;
    gameState.score = 0;
    gameState.totalScore = 0;
    gameState.movesLeft = 0;
    gameState.timer = 0;
    gameState.timerMode = 'normal';
    gameState.bestTimerMode = 'normal';
    gameState.keepGoingUsed = false;
    gameState.medals = { gold: 0, silver: 0, bronze: 0 };
    gameState.selectedCell = null;
    resetBestScoreAtStart();
    resetFinishedGameRecorded();
    document.body.innerHTML = '';
    localStorage.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('zen mode never wins or loses a level, costs a life, or touches Best Score', () => {
    gameState.mode = 'zen';
    gameState.lives = 3;
    gameState.score = 999;
    gameState.totalScore = 999;
    saveHighScore(500);
    saveGameProgress({ ...gameState, mode: 'levels', score: 40, movesLeft: 4, timer: 10 }, []);
    const savedBefore = localStorage.getItem('musicalMatchSaga');

    handleLevelWin();
    handleLevelLose(null, null, null);

    expect(gameState.levelComplete).toBe(false);
    expect(gameState.lives).toBe(3);
    expect(gameState.score).toBe(999);
    expect(getHighScore()).toBe(500);
    expect(getLevelBest(gameState.level)).toBeNull();
    expect(localStorage.getItem('musicalMatchSaga')).toBe(savedBefore);
    expect(loadGameProgress().score).toBe(40);
  });

  test('handleLevelWin updates gameState and shows next level modal', () => {
    // Simulate the next level modal in the DOM
    const nextLevelModal = document.createElement('div');
    nextLevelModal.id = 'nextLevelModal';
    nextLevelModal.classList.add('modal', 'hidden');
    document.body.appendChild(nextLevelModal);

    handleLevelWin();

    expect(gameState.levelComplete).toBe(true);
    expect(gameState.timerActive).toBe(false);
    expect(nextLevelModal.classList.contains('hidden')).toBe(false);

    // Clean up
    document.body.removeChild(nextLevelModal);
  });

  test('winning after a lost attempt shows the Next Level button again', () => {
    document.body.innerHTML = `
      <div id="nextLevelModal" class="hidden">
        <button id="confirmNextLevelBtn">Next Level</button>
      </div>`;
    const modal = document.getElementById('nextLevelModal');
    const button = document.getElementById('confirmNextLevelBtn');

    handleLevelLose(null, null, button);
    expect(button.classList.contains('hidden')).toBe(true);

    resetGameState(LEVELS[0]);
    handleLevelWin();

    expect(modal.classList.contains('hidden')).toBe(false);
    expect(button.classList.contains('hidden')).toBe(false);
  });

  test.each([1, LEVELS.length - 1].flatMap(level =>
    Object.keys(TIMER_MODES).map(timerMode => [level, timerMode])
  ))('winning level %i saves the next level immediately with timer mode %s', (level, timerMode) => {
    gameState.timerMode = timerMode;
    gameState.bestTimerMode = timerMode;
    resetGameState(LEVELS[level - 1]);
    Object.assign(gameState, {
      level, lives: 2, score: 100, totalScore: 300, movesLeft: 4, timer: 23
    });
    gameState.objectivesLeft = Object.fromEntries(
      LEVELS[level - 1].objectives.map(({ label }) => [label, 0])
    );
    const oldBoard = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(SYMBOLS[0]));
    saveHighScore(600);
    saveGameProgress(gameState, oldBoard);

    handleLevelWin();

    const bonus = 4 * MOVE_BONUS + (timerMode === 'off'
      ? 0
      : (23 / TIMER_MODES[timerMode].factor) * TIME_BONUS);
    const nextConfig = LEVELS[level];
    const expectedMedals = {
      gold: 0,
      silver: level === 1 ? 1 : 0,
      bronze: level === 1 ? 0 : 1
    };
    const progress = loadGameProgress();
    expect(progress).toEqual({
      version: 2,
      level: level + 1,
      lives: 2,
      score: 0,
      totalScore: 300 + bonus,
      movesLeft: nextConfig.moves,
      timer: nextConfig.timer * TIMER_MODES[timerMode].factor,
      timerMode,
      bestTimerMode: timerMode,
      boardState: [],
      objectivesLeft: Object.fromEntries(nextConfig.objectives.map(({ label, count }) => [label, count])),
      keepGoingUsed: false,
      bestScoreAtStart: 600,
      medals: expectedMedals,
      timestamp: expect.any(Number)
    });
    expect(isValidSaveExceptBoard(progress)).toBe(true);
    expect(getHighestLevel()).toBe(level);
    expect(getHighScore()).toBe(600);
    // Keep the completed level and its bonus visible until Next Level is pressed.
    expect(gameState.level).toBe(level);
    expect(gameState.levelComplete).toBe(true);
    expect(gameState.score).toBe(100 + bonus);
    expect(gameState.totalScore).toBe(300 + bonus);
    expect(gameState.levelEndSave).toEqual({ level: level + 1, lives: 2, totalScore: 300 + bonus, keepGoingUsed: false, bestScoreAtStart: 600, medals: expectedMedals });
  });

  test.each([1, LEVELS.length - 1].flatMap(level =>
    Object.keys(TIMER_MODES).map(timerMode => [level, timerMode])
  ))('losing level %i saves a fresh attempt with fewer lives in timer mode %s', (level, timerMode) => {
    gameState.timerMode = timerMode;
    gameState.bestTimerMode = timerMode;
    resetGameState(LEVELS[level - 1]);
    Object.assign(gameState, { level, lives: 3, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });
    const oldBoard = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(SYMBOLS[0]));
    saveHighScore(900);
    saveHighestLevel(LEVELS.length);
    saveGameProgress(gameState, oldBoard);

    handleLevelLose(null, null, null);

    const config = LEVELS[level - 1];
    expect(loadGameProgress()).toEqual({
      version: 2,
      level, lives: 2, score: 0, totalScore: 200,
      movesLeft: config.moves,
      timer: config.timer * TIMER_MODES[timerMode].factor,
      timerMode,
      bestTimerMode: timerMode,
      boardState: [],
      objectivesLeft: Object.fromEntries(config.objectives.map(({ label, count }) => [label, count])),
      keepGoingUsed: false,
      bestScoreAtStart: 900,
      medals: { gold: 0, silver: 0, bronze: 0 },
      timestamp: expect.any(Number)
    });
    expect(isValidSaveExceptBoard(loadGameProgress())).toBe(true);
    expect(gameState.totalScore).toBe(200);
    expect(gameState.score).toBe(0);
    expect(gameState.levelComplete).toBe(true);
    expect(gameState.levelEndSave).toEqual({ level, lives: 2, totalScore: 200, keepGoingUsed: false, bestScoreAtStart: 900 });
    expect(gameState.timerActive).toBe(false);
    expect(getHighScore()).toBe(900);
    expect(getHighestLevel()).toBe(LEVELS.length);
  });

  test('losing after using Keep Going re-saves the used flag for the retry', () => {
    gameState.timerMode = 'normal';
    resetGameState(LEVELS[0]);
    Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 300, movesLeft: 0, timer: 0, keepGoingUsed: true });
    const oldBoard = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(SYMBOLS[0]));
    saveHighScore(900);
    saveHighestLevel(LEVELS.length);
    saveGameProgress(gameState, oldBoard);

    handleLevelLose(null, null, null);

    // The retry save keeps the used flag so a reload cannot bring the
    // offer back on this level.
    expect(loadGameProgress().keepGoingUsed).toBe(true);
    expect(gameState.levelEndSave).toEqual({ level: 1, lives: 2, totalScore: 200, keepGoingUsed: true, bestScoreAtStart: 900 });
    expect(isValidSaveExceptBoard(loadGameProgress())).toBe(true);
  });

  test('repeated failed attempts do not add points to the level-start total', () => {
    Object.assign(gameState, { lives: 3, score: 100, totalScore: 300 });
    handleLevelLose(null, null, null);
    resetGameState(LEVELS[0]); // The retry starts the same level.
    gameState.score += 40;
    gameState.totalScore += 40;
    handleLevelLose(null, null, null);

    expect(loadGameProgress()).toEqual(expect.objectContaining({ lives: 1, score: 0, totalScore: 200 }));
    expect(gameState.totalScore).toBe(200);
  });

  test('a loss does not save a negative total from inconsistent historical scores', () => {
    Object.assign(gameState, { lives: 3, score: 100, totalScore: 50 });
    handleLevelLose(null, null, null);
    expect(loadGameProgress()).toEqual(expect.objectContaining({ score: 0, totalScore: 0 }));
  });

  test('the final lost life records the Game Over score without the lost level and clears progress', () => {
    Object.assign(gameState, { lives: 1, score: 100, totalScore: 300 });
    saveGameProgress(gameState, []);
    handleLevelLose(null, null, null);
    expect(gameState.lives).toBe(0);
    expect(getHighScore()).toBe(200);
    expect(gameState.totalScore).toBe(200);
    expect(gameState.score).toBe(0);
    expect(loadGameProgress()).toBeNull();
    expect(gameState.levelEndSave).toBeNull();
  });

  test('losing the last life on level 2 leaves out that level from the modal, HUD, announcement, Best Score and leaderboard', () => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="sr-announcer"></div>
      <div id="scoreDisplay">Score: 160</div>
      <div id="totalScoreDisplay">Total Score: 1,060</div>
      <div id="gameOverModal" class="hidden">
        <p id="gameOverLevel"></p>
        <p id="gameOverFinalScore"></p>
        <p id="gameOverNewBest" class="hidden">New best score!</p>
        <p id="gameOverLeaderboardRank" class="hidden"></p>
      </div>`;
    // 900 from level 1 plus 160 scored during the failed level 2 attempt.
    Object.assign(gameState, { level: 2, lives: 1, score: 160, totalScore: 1060 });

    handleLevelLose(null, null, null);
    jest.advanceTimersByTime(60);

    expect(gameState.totalScore).toBe(900);
    expect(gameState.score).toBe(0);
    expect(document.getElementById('scoreDisplay').textContent).toBe('Score: 0');
    expect(document.getElementById('totalScoreDisplay').textContent).toBe('Total Score: 900');
    expect(document.getElementById('gameOverFinalScore').textContent).toBe('Total Score: 900');
    expect(document.getElementById('sr-announcer').textContent).toBe('Game over on level 2. New best score: 900!');
    expect(getHighScore()).toBe(900);
    expect(getLeaderboard()[0]).toEqual(expect.objectContaining({
      score: 900,
      level: 2,
      completed: false
    }));
  });

  test('losing the last life on level 2 keeps an earlier best that the lost level would have beaten', () => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="sr-announcer"></div>
      <div id="gameOverModal" class="hidden">
        <p id="gameOverLevel"></p>
        <p id="gameOverFinalScore"></p>
        <p id="gameOverNewBest" class="hidden">New best score!</p>
        <p id="gameOverLeaderboardRank" class="hidden"></p>
      </div>`;
    saveHighScore(950);
    Object.assign(gameState, { level: 2, lives: 1, score: 160, totalScore: 1060 });

    handleLevelLose(null, null, null);
    jest.advanceTimersByTime(60);

    expect(getHighScore()).toBe(950);
    expect(document.getElementById('gameOverFinalScore').textContent).toBe('Total Score: 900');
    expect(document.getElementById('gameOverNewBest').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('sr-announcer').textContent).toBe("Game over on level 2. You've run out of lives. Total score: 900.");
    expect(getLeaderboard()[0]).toEqual(expect.objectContaining({
      score: 900,
      level: 2,
      completed: false
    }));
  });

  test('losing the last life on level 1 gives 0 and does not show a new best score', () => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="sr-announcer"></div>
      <div id="gameOverModal" class="hidden">
        <p id="gameOverLevel"></p>
        <p id="gameOverFinalScore"></p>
        <p id="gameOverNewBest" class="hidden">New best score!</p>
        <p id="gameOverLeaderboardRank" class="hidden"></p>
      </div>`;
    Object.assign(gameState, { level: 1, lives: 1, score: 160, totalScore: 160 });

    handleLevelLose(null, null, null);
    jest.advanceTimersByTime(60);

    expect(gameState.totalScore).toBe(0);
    expect(gameState.score).toBe(0);
    expect(document.getElementById('gameOverFinalScore').textContent).toBe('Total Score: 0');
    expect(document.getElementById('gameOverNewBest').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('sr-announcer').textContent).toBe("Game over on level 1. You've run out of lives. Total score: 0.");
    expect(getHighScore()).toBe(0);
    expect(getLeaderboard()[0]).toEqual(expect.objectContaining({
      score: 0,
      level: 1,
      completed: false
    }));
  });

  test('handleLevelWin adds a bonus once for moves and time left', () => {
    jest.useFakeTimers();
    document.body.innerHTML = `
      <div id="scoreDisplay">Score: 100</div>
      <div id="totalScoreDisplay">Total Score: 300</div>
      <div id="nextLevelModal" class="hidden"></div>
      <p id="levelScore" class="hidden"></p>`;
    gameState.movesLeft = 4;
    gameState.timer = 23;
    gameState.score = 100;
    gameState.totalScore = 300;

    handleLevelWin();
    jest.advanceTimersByTime(500);

    // 4 x 20 + 23 x 2 = 126
    expect(gameState.score).toBe(226);
    expect(gameState.totalScore).toBe(426);
    expect(document.getElementById('scoreDisplay').textContent).toBe('Score: 226');
    expect(document.getElementById('totalScoreDisplay').textContent).toBe('Total Score: 426');
    const levelScore = document.getElementById('levelScore');
    expect(levelScore.textContent).toBe('Score: 226');
    expect(levelScore.classList.contains('hidden')).toBe(false);
    expect(document.body.textContent).not.toContain('Moves left');
    expect(document.body.textContent).not.toContain('Time left');
  });

  test('the same share of time left earns the same bonus on Normal and Extra time', () => {
    document.body.innerHTML = '<div id="nextLevelModal" class="hidden"></div><p id="levelScore" class="hidden"></p>';
    const finish = (timerMode, timer) => {
      Object.assign(gameState, {
        timerMode,
        bestTimerMode: timerMode,
        level: 1,
        lives: 3,
        levelComplete: false,
        timerActive: true,
        movesLeft: 4,
        timer,
        score: 100,
        totalScore: 300,
      });
      handleLevelWin();
      return gameState.score - 100;
    };

    // Half of a 46-second Extra time level is 23 seconds, exactly the same
    // share as 23 seconds of a 46-second Normal level's clock would be.
    const normalBonus = finish('normal', 23);
    const extraBonus = finish('extra', 46);

    expect(normalBonus).toBe(4 * MOVE_BONUS + 23 * TIME_BONUS);
    expect(extraBonus).toBe(normalBonus);
  });

  test('handleLevelWin gives no time bonus when the timer is off', () => {
    document.body.innerHTML = '<div id="nextLevelModal" class="hidden"></div><p id="levelScore" class="hidden"></p>';
    gameState.timerMode = 'off';
    gameState.movesLeft = 4;
    gameState.timer = 23; // should be ignored
    gameState.score = 100;
    gameState.totalScore = 300;

    handleLevelWin();
    gameState.timerMode = 'normal';

    expect(gameState.score).toBe(180);
    expect(gameState.totalScore).toBe(380);
    const levelScore = document.getElementById('levelScore');
    expect(levelScore.textContent).toBe('Score: 180');
    expect(levelScore.classList.contains('hidden')).toBe(false);
    expect(document.body.textContent).not.toContain('Moves left');
    expect(document.body.textContent).not.toContain('Time left');
  });

  test('handleLevelWin shows congratulations modal on the final level', () => {
    gameState.level = LEVELS.length;
    // totalScore is kept live in sync with score during play, so it already
    // includes the level's score by the time handleLevelWin() runs.
    gameState.score = 125;
    gameState.totalScore = 400;

    const congratsModal = document.createElement('div');
    congratsModal.id = 'congratsModal';
    congratsModal.classList.add('modal', 'hidden');
    document.body.appendChild(congratsModal);

    const congratsFinalScore = document.createElement('div');
    congratsFinalScore.id = 'congratsFinalScore';
    document.body.appendChild(congratsFinalScore);

    const nextLevelModal = document.createElement('div');
    nextLevelModal.id = 'nextLevelModal';
    nextLevelModal.classList.add('modal', 'hidden');
    document.body.appendChild(nextLevelModal);

    localStorage.setItem('musicalMatchSaga', JSON.stringify({
      savedProgress: { level: LEVELS.length, score: 400 }
    }));

    handleLevelWin();

    expect(gameState.levelComplete).toBe(true);
    expect(gameState.timerActive).toBe(false);
    expect(congratsModal.classList.contains('hidden')).toBe(false);
    expect(nextLevelModal.classList.contains('hidden')).toBe(true);
    expect(gameState.totalScore).toBe(400);
    expect(gameState.score).toBe(0);
    expect(congratsFinalScore.textContent).toBe('Total Score: 400');
    expect(getHighScore()).toBe(400);
    expect(getHighestLevel()).toBe(LEVELS.length);
    expect(loadGameProgress()).toBeNull();
    expect(gameState.levelEndSave).toBeNull();
  });

  test('handleLevelLose updates gameState and UI elements correctly', () => {
    document.body.innerHTML = `
      <div id="scoreDisplay">Score: 100</div>
      <div id="totalScoreDisplay">Total Score: 300</div>`;
    gameState.score = 100;
    gameState.totalScore = 300;
    const restartContainer = document.createElement('div');
    const restartBtn = document.createElement('button');
    const nextLevelBtn = document.createElement('button');
    restartContainer.classList.add('hidden');
    restartBtn.classList.add('hidden');
    nextLevelBtn.classList.remove('hidden');

    handleLevelLose(restartContainer, restartBtn, nextLevelBtn);

    expect(gameState.levelComplete).toBe(true);
    expect(gameState.timerActive).toBe(false);
    expect(gameState.lives).toBe(2); // Assuming it decrements from 3
    expect(document.getElementById('scoreDisplay').textContent).toBe('Score: 0');
    expect(document.getElementById('totalScoreDisplay').textContent).toBe('Total Score: 200');
    expect(restartContainer.classList.contains('hidden')).toBe(false);
    expect(restartBtn.classList.contains('hidden')).toBe(false);
    expect(nextLevelBtn.classList.contains('hidden')).toBe(true);
  });

  test('HandleLevelWin does nothing if the modal is missing from the DOM', () => {
    // Ensure the modal is not in the DOM
    const existingModal = document.getElementById('nextLevelModal');
    if (existingModal) {
      document.body.removeChild(existingModal);
    }

    // Call handleLevelWin and ensure no errors are thrown
    expect(() => handleLevelWin()).not.toThrow();
  });
  
  test("lives do not go below 0 if gamrState.lives is already 0", () => {
    gameState.lives = 0; // Set lives to 0 before calling handleLevelLose
    // totalScore includes the lost level's score, which handleLevelLose() leaves out.
    gameState.score = 75;
    gameState.totalScore = 200;

    const restartContainer = document.createElement('div');
    const restartBtn = document.createElement('button');
    const nextLevelBtn = document.createElement('button');
    restartContainer.classList.add('hidden');
    restartBtn.classList.add('hidden');
    nextLevelBtn.classList.remove('hidden');

    const gameOverModal = document.createElement('div');
    gameOverModal.id = 'gameOverModal';
    gameOverModal.classList.add('hidden');
    document.body.appendChild(gameOverModal);

    const gameOverFinalScore = document.createElement('div');
    gameOverFinalScore.id = 'gameOverFinalScore';
    document.body.appendChild(gameOverFinalScore);

    handleLevelLose(restartContainer, restartBtn, nextLevelBtn);

    expect(gameState.lives).toBe(0); // Lives should not go below 0
    expect(gameState.totalScore).toBe(125);
    expect(gameState.score).toBe(0);
    expect(gameOverModal.classList.contains('hidden')).toBe(false);
    expect(gameOverFinalScore.textContent).toBe('Total Score: 125');
    expect(getHighScore()).toBe(125);
  });

  test('livesDisplay is updated if present in the DOM when handleLevelLose is called', () => {
    gameState.lives = 2; // Set lives to 2 before calling handleLevelLose

    const livesDisplay = document.createElement('div');
    livesDisplay.id = 'livesDisplay';
    document.body.appendChild(livesDisplay);

    const restartContainer = document.createElement('div');
    const restartBtn = document.createElement('button');
    const nextLevelBtn = document.createElement('button');
    restartContainer.classList.add('hidden');
    restartBtn.classList.add('hidden');
    nextLevelBtn.classList.remove('hidden');

    handleLevelLose(restartContainer, restartBtn, nextLevelBtn);

    expect(livesDisplay.textContent.trim()).toBe(`Lives: ${gameState.lives}`);
    expect(livesDisplay.querySelector('img')?.getAttribute('src')).toBe('images/icons/heart.svg');

    // Clean up
    document.body.removeChild(livesDisplay);
  });

  test('handleLevelLose adds lives-lost to #livesDisplay on the next frame', () => {
    jest.useFakeTimers();
    gameState.lives = 2;

    const livesDisplay = document.createElement('div');
    livesDisplay.id = 'livesDisplay';
    document.body.appendChild(livesDisplay);

    try {
      handleLevelLose(null, null, null);
      jest.runAllTimers();
      expect(livesDisplay.textContent.trim()).toBe('Lives: 1');
      expect(livesDisplay.querySelector('img')?.getAttribute('src')).toBe('images/icons/heart.svg');
      expect(livesDisplay.classList.contains('lives-lost')).toBe(true);
    } finally {
      document.body.removeChild(livesDisplay);
      jest.useRealTimers();
    }
  });

  test('should not throw if nextLevelModal is not in the DOM', () => {
    // Ensure the modal is not in the DOM
    const existingModal = document.getElementById('nextLevelModal');
    if (existingModal) {
      document.body.removeChild(existingModal);
    }

    // Call handleLevelWin and ensure no errors are thrown
    expect(() => handleLevelWin()).not.toThrow();
  });

  test('final level win shows congratulations modal and not next level modal', () => {
    gameState.level = LEVELS.length; // Set to final level

    const congratsModal = document.createElement('div');
    congratsModal.id = 'congratsModal';
    congratsModal.classList.add('modal', 'hidden');
    document.body.appendChild(congratsModal);

    const nextLevelModal = document.createElement('div');
    nextLevelModal.id = 'nextLevelModal';
    nextLevelModal.classList.add('modal', 'hidden');
    document.body.appendChild(nextLevelModal);

    handleLevelWin();

    expect(congratsModal.classList.contains('hidden')).toBe(false);
    expect(nextLevelModal.classList.contains('hidden')).toBe(true);

    // Clean up
    document.body.removeChild(congratsModal);
    document.body.removeChild(nextLevelModal);  
  });
  
  test('non-final level shows next level modal and not congratulations modal', () => {
    gameState.level = 1; // Set to non-final level

    const congratsModal = document.createElement('div');
    congratsModal.id = 'congratsModal';
    congratsModal.classList.add('modal', 'hidden');
    document.body.appendChild(congratsModal);

    const nextLevelModal = document.createElement('div');
    nextLevelModal.id = 'nextLevelModal';
    nextLevelModal.classList.add('modal', 'hidden');
    document.body.appendChild(nextLevelModal);

    handleLevelWin();

    expect(congratsModal.classList.contains('hidden')).toBe(true);
    expect(nextLevelModal.classList.contains('hidden')).toBe(false);

    // Clean up
    document.body.removeChild(congratsModal);
    document.body.removeChild(nextLevelModal);
  });

  test('confirm next level button stays hidden for final level path', () => {
    gameState.level = LEVELS.length; // Set to final level

    const confirmNextLevelBtn = document.createElement('button');
    confirmNextLevelBtn.id = 'confirmNextLevelBtn';
    confirmNextLevelBtn.classList.add('hidden');
    document.body.appendChild(confirmNextLevelBtn);

    handleLevelWin();

    expect(confirmNextLevelBtn.classList.contains('hidden')).toBe(true);

    // Clean up
    document.body.removeChild(confirmNextLevelBtn); 
  });

  test('handelLevelLose shows game over modal when lives reach 0', () => {
    gameState.lives = 1; // Set lives to 1 before calling handleLevelLose

    const gameOverModal = document.createElement('div');
    gameOverModal.id = 'gameOverModal';
    gameOverModal.classList.add('hidden');
    document.body.appendChild(gameOverModal);

    const restartContainer = document.createElement('div');
    const restartBtn = document.createElement('button');
    const nextLevelBtn = document.createElement('button');
    restartContainer.classList.add('hidden');
    restartBtn.classList.add('hidden');
    nextLevelBtn.classList.remove('hidden');

    handleLevelLose(restartContainer, restartBtn, nextLevelBtn);

    expect(gameOverModal.classList.contains('hidden')).toBe(false);

    // Clean up
    document.body.removeChild(gameOverModal);
  });

  test('handelLevelWin updates total score and resets current score', () => {
    gameState.level = LEVELS.length; // Set to final level
    // totalScore is kept live in sync with score during play, so it already
    // includes the level's score by the time handleLevelWin() runs.
    gameState.score = 150;
    gameState.totalScore = 350;

    const congratsModal = document.createElement('div');
    congratsModal.id = 'congratsModal';
    congratsModal.classList.add('modal', 'hidden');
    document.body.appendChild(congratsModal);

    const congratsFinalScore = document.createElement('div');
    congratsFinalScore.id = 'congratsFinalScore';
    document.body.appendChild(congratsFinalScore);

    handleLevelWin();

    expect(gameState.totalScore).toBe(350);
    expect(gameState.score).toBe(0);
    expect(congratsFinalScore.textContent).toBe('Total Score: 350');

    // Clean up
    document.body.removeChild(congratsModal);
    document.body.removeChild(congratsFinalScore);
  });
  describe('new best score', () => {
    const setUpResultModals = () => {
      document.body.innerHTML = `
        <div id="sr-announcer"></div>
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle">Level Complete!</h2>
        </div>
        <div id="gameOverModal" class="modal hidden">
          <p id="gameOverLevel"></p>
          <p id="gameOverFinalScore"></p>
          <p id="gameOverNewBest" class="new-best hidden">New best score!</p>
        </div>
        <div id="congratsModal" class="modal hidden">
          <p id="congratsFinalScore"></p>
          <p id="congratsNewBest" class="new-best hidden">New best score!</p>
        </div>`;
    };
    const announced = () => {
      jest.advanceTimersByTime(60);
      return document.getElementById('sr-announcer').textContent;
    };
    const isHidden = (id) => document.getElementById(id).classList.contains('hidden');

    beforeEach(() => {
      jest.useFakeTimers();
      setUpResultModals();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    test('game over shows and announces a new best score', () => {
      gameState.level = 1;
      gameState.lives = 1;
      gameState.totalScore = 1240;

      handleLevelLose(null, null, null);

      expect(isHidden('gameOverNewBest')).toBe(false);
      expect(announced()).toBe(`Game over on level 1. New best score: 1,240!`);
    });

    test('game over hides the new best line when the score does not beat the best', () => {
      localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 2000 }));
      gameState.level = 1;
      gameState.lives = 1;
      gameState.totalScore = 1240;

      handleLevelLose(null, null, null);

      expect(isHidden('gameOverNewBest')).toBe(true);
      expect(announced()).toBe(`Game over on level 1. You've run out of lives. Total score: 1,240.`);
    });

    test('game over hides the line again when an earlier result had shown it', () => {
      gameState.lives = 1;
      gameState.totalScore = 1240;
      handleLevelLose(null, null, null);
      expect(isHidden('gameOverNewBest')).toBe(false);

      gameState.levelComplete = false;
      gameState.lives = 1;
      gameState.totalScore = 300;
      handleLevelLose(null, null, null);

      expect(isHidden('gameOverNewBest')).toBe(true);
    });

    test('a score of zero is never a new best', () => {
      gameState.lives = 1;
      gameState.totalScore = 0;

      handleLevelLose(null, null, null);

      expect(isHidden('gameOverNewBest')).toBe(true);
    });

    test('game over shows the level reached and announces it', () => {
      gameState.lives = 1;
      gameState.level = 5;

      handleLevelLose(null, null, null);

      expect(document.getElementById('gameOverLevel').textContent).toBe('You reached level 5');
      expect(announced()).toContain('Game over on level 5.');
    });

    test('finishing the last level shows and announces a new best score', () => {
      gameState.level = LEVELS.length;
      gameState.totalScore = 5400;

      handleLevelWin();

      expect(isHidden('congratsNewBest')).toBe(false);
      expect(announced()).toBe(`Congratulations! You completed all levels. New best score: 5,400!`);
    });

    test('finishing the last level hides the new best line when the score does not beat the best', () => {
      localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 9000 }));
      gameState.level = LEVELS.length;
      gameState.totalScore = 5400;

      handleLevelWin();

      expect(isHidden('congratsNewBest')).toBe(true);
      expect(announced()).toBe(`Congratulations! You completed all levels with a total score of 5,400.`);
    });

    test('a level that is not the last never shows the final-result new best lines', () => {
      gameState.level = 1;
      gameState.totalScore = 800;

      handleLevelWin();

      expect(isHidden('congratsNewBest')).toBe(true);
      expect(isHidden('gameOverNewBest')).toBe(true);
    });

    test('winning a level saves the best score but does not announce it', () => {
      gameState.level = 1;
      gameState.totalScore = 800;

      handleLevelWin();

      expect(document.getElementById('nextLevelTitle').textContent).toBe('Level 1 complete!');
      expect(getHighScore()).toBe(800);
      expect(announced()).toBe('Level 1 complete! Bronze medal! 4 more moves left for silver. Score: 0. Ready for the next challenge.');
      expect(document.getElementById('nextLevelModal').textContent).not.toContain('New best');
    });

    test('winning a level with a lower score keeps the saved best', () => {
      localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 2000 }));
      gameState.level = 1;
      gameState.totalScore = 800;

      handleLevelWin();

      expect(getHighScore()).toBe(2000);
      expect(announced()).toBe('Level 1 complete! Bronze medal! 4 more moves left for silver. Score: 0. Ready for the next challenge.');
    });

    test('game over still says new best when an earlier level already saved the record', () => {
      gameState.level = 1;
      gameState.totalScore = 800;
      handleLevelWin();
      expect(getHighScore()).toBe(800);

      gameState.levelComplete = false;
      gameState.level = 2;
      gameState.lives = 1;
      gameState.score = 0;
      gameState.totalScore = 800;
      handleLevelLose(null, null, null);

      expect(isHidden('gameOverNewBest')).toBe(false);
      expect(announced()).toBe('Game over on level 2. New best score: 800!');
    });

    test('finishing the last level still says new best when earlier levels already saved the record', () => {
      gameState.level = 1;
      gameState.totalScore = 800;
      handleLevelWin();

      gameState.levelComplete = false;
      gameState.level = LEVELS.length;
      gameState.totalScore = 5400;
      handleLevelWin();

      expect(isHidden('congratsNewBest')).toBe(false);
      expect(getHighScore()).toBe(5400);
    });

    test('a new game compares with the best from when that game started', () => {
      gameState.level = 1;
      gameState.totalScore = 800;
      handleLevelWin();
      gameState.levelComplete = false;
      gameState.level = 2;
      gameState.lives = 1;
      gameState.score = 0;
      gameState.totalScore = 800;
      handleLevelLose(null, null, null);

      // A new game: level 1 again, with a lower score than the saved best.
      gameState.levelComplete = false;
      gameState.level = 1;
      gameState.lives = 3;
      gameState.totalScore = 500;
      handleLevelWin();

      expect(getHighScore()).toBe(800);
    });
  });

  describe('failed saves at level end', () => {
    const SAVE_FAILED_MESSAGE = "Couldn't save your progress. Your browser may be blocking storage.";

    beforeEach(() => {
      jest.useFakeTimers();
      resetSaveFailureNotice();
      document.body.innerHTML = `
        <div id="sr-announcer"></div>
        <div id="saveFailedNotice" class="save-failed-notice hidden"></div>
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle">Level Complete!</h2>
        </div>
        <div id="gameOverModal" class="modal hidden">
          <p id="gameOverLevel"></p>
          <p id="gameOverFinalScore"></p>
          <p id="gameOverNewBest" class="new-best hidden">New best score!</p>
        </div>
        <div id="congratsModal" class="modal hidden">
          <p id="congratsFinalScore"></p>
          <p id="congratsNewBest" class="new-best hidden">New best score!</p>
        </div>`;
    });

    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });

    const blockSaves = () => jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    const notice = () => document.getElementById('saveFailedNotice');
    const noticeShown = () => !notice().classList.contains('hidden');

    test('winning a level shows the notice when saving fails', () => {
      blockSaves();
      Object.assign(gameState, { level: 1, lives: 2, score: 100, totalScore: 300, movesLeft: 4, timer: 23 });
      handleLevelWin();
      expect(noticeShown()).toBe(true);
      expect(notice().textContent).toBe(SAVE_FAILED_MESSAGE);
    });

    test('winning a level does not show the notice when saving works', () => {
      Object.assign(gameState, { level: 1, lives: 2, score: 100, totalScore: 300, movesLeft: 4, timer: 23 });
      handleLevelWin();
      expect(noticeShown()).toBe(false);
    });

    test('completing the final level shows the notice when saving fails, but still says new best', () => {
      blockSaves();
      Object.assign(gameState, { level: LEVELS.length, lives: 2, score: 125, totalScore: 5400 });
      handleLevelWin();
      expect(noticeShown()).toBe(true);
      expect(notice().textContent).toBe(SAVE_FAILED_MESSAGE);
      expect(document.getElementById('congratsNewBest').classList.contains('hidden')).toBe(false);
    });

    test('losing a level shows the notice when saving the retry fails', () => {
      blockSaves();
      Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 300 });
      handleLevelLose(null, null, null);
      expect(noticeShown()).toBe(true);
      expect(notice().textContent).toBe(SAVE_FAILED_MESSAGE);
    });

    test('reaching game over shows the notice when saving fails, but still says new best', () => {
      blockSaves();
      Object.assign(gameState, { level: 1, lives: 1, score: 100, totalScore: 1240 });
      handleLevelLose(null, null, null);
      expect(noticeShown()).toBe(true);
      expect(notice().textContent).toBe(SAVE_FAILED_MESSAGE);
      expect(document.getElementById('gameOverNewBest').classList.contains('hidden')).toBe(false);
    });
  });

  describe('level win celebration', () => {
    let originalMatchMedia;

    beforeEach(() => {
      originalMatchMedia = window.matchMedia;
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
      if (originalMatchMedia === undefined) {
        delete window.matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    });

    test('shows decorative aria-hidden notes without delaying the Level Complete box, then removes them after the animation', () => {
      document.body.innerHTML = `
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle"></h2>
          <p id="levelScore" class="hidden"></p>
          <button id="confirmNextLevelBtn">Next Level</button>
        </div>`;

      handleLevelWin();

      // Modal and Next Level button open immediately.
      expect(document.getElementById('nextLevelModal').classList.contains('hidden')).toBe(false);
      expect(document.getElementById('confirmNextLevelBtn').classList.contains('hidden')).toBe(false);

      const celebration = document.querySelector('.win-celebration');
      expect(celebration).not.toBeNull();
      expect(celebration.getAttribute('aria-hidden')).toBe('true');
      const notes = celebration.querySelectorAll('.win-celebration-note');
      expect(notes.length).toBeGreaterThan(0);

      jest.advanceTimersByTime(2000);
      expect(document.querySelector('.win-celebration')).toBeNull();
    });

    test('removes celebration elements when animationend fires on every note', () => {
      handleLevelWin();
      const celebration = document.querySelector('.win-celebration');
      expect(celebration).not.toBeNull();

      Array.from(celebration.querySelectorAll('.win-celebration-note')).forEach((note) => {
        note.dispatchEvent(new Event('animationend', { bubbles: true }));
      });

      expect(document.querySelector('.win-celebration')).toBeNull();
    });

    test('shows a bigger celebration on the final level and removes it afterwards', () => {
      document.body.innerHTML = `
        <div id="congratsModal" class="modal hidden">
          <p id="congratsFinalScore"></p>
          <p id="congratsNewBest" class="hidden"></p>
        </div>`;

      handleLevelWin();
      const regularCount = document.querySelectorAll('.win-celebration-note').length;
      jest.advanceTimersByTime(2000);

      gameState.levelComplete = false;
      gameState.level = LEVELS.length;
      handleLevelWin();

      expect(document.getElementById('congratsModal').classList.contains('hidden')).toBe(false);
      const finalCelebration = document.querySelector('.win-celebration.win-celebration-final');
      expect(finalCelebration).not.toBeNull();
      expect(finalCelebration.getAttribute('aria-hidden')).toBe('true');
      expect(finalCelebration.querySelectorAll('.win-celebration-note').length).toBeGreaterThan(regularCount);

      jest.advanceTimersByTime(2500);
      expect(document.querySelector('.win-celebration')).toBeNull();
    });

    test('adds no celebration elements when prefers-reduced-motion is reduce', () => {
      window.matchMedia = jest.fn(() => ({ matches: true }));

      handleLevelWin();
      expect(document.querySelector('.win-celebration')).toBeNull();

      gameState.levelComplete = false;
      gameState.level = LEVELS.length;
      handleLevelWin();
      expect(document.querySelector('.win-celebration')).toBeNull();
    });
  });

  describe('bestScoreAtStart persistence (#399)', () => {
    test('winning a level saves the pre-game best with the save', () => {
      saveHighScore(900);
      resetGameState(LEVELS[0]);
      Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 950, movesLeft: 0, timer: 0 });
      document.body.innerHTML = `
        <div id="nextLevelModal" class="hidden"></div>
        <p id="levelScore" class="hidden"></p>`;

      handleLevelWin();

      expect(loadGameProgress().bestScoreAtStart).toBe(900);
      expect(gameState.levelEndSave.bestScoreAtStart).toBe(900);
    });

    test('a lost level keeps the baseline in the retry save', () => {
      saveHighScore(900);
      resetGameState(LEVELS[0]);
      Object.assign(gameState, { level: 2, lives: 3, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });

      handleLevelLose(null, null, null);

      expect(loadGameProgress().bestScoreAtStart).toBe(900);
      expect(gameState.levelEndSave.bestScoreAtStart).toBe(900);
    });

    test('mid-level autosaves keep the baseline', () => {
      saveHighScore(900);
      resetGameState(LEVELS[0]);
      Object.assign(gameState, { level: 2, lives: 3, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });
      handleLevelLose(null, null, null);

      gameState.score = 40;
      gameState.totalScore = 240;
      saveGameProgress(gameState, []);

      expect(loadGameProgress().bestScoreAtStart).toBe(900);
    });

    test('a reloaded game still announces a new best at the end', () => {
      // Pre-game best is 900; the game reaches 950 on level 1.
      saveHighScore(900);
      resetGameState(LEVELS[0]);
      Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 950, movesLeft: 0, timer: 0 });
      document.body.innerHTML = `
        <div id="nextLevelModal" class="hidden"></div>
        <p id="levelScore" class="hidden"></p>`;
      handleLevelWin();
      expect(loadGameProgress().bestScoreAtStart).toBe(900);

      // A page reload drops the module state; Continue restores it.
      resetBestScoreAtStart();
      restoreBestScoreAtStart(loadGameProgress().bestScoreAtStart);

      // Finish the game with a new record.
      Object.assign(gameState, { level: 2, lives: 1, score: 0, totalScore: 950 });
      document.body.innerHTML = `
        <div id="gameOverModal" class="hidden">
          <p id="gameOverNewBest" class="hidden"></p>
          <p id="gameOverFinalScore"></p>
          <p id="gameOverLevel"></p>
        </div>`;
      handleLevelLose(null, null, null);

      expect(document.getElementById('gameOverNewBest').classList.contains('hidden')).toBe(false);
    });

    test.each(['nope', -3])(
      'an invalid saved baseline falls back to the current high score in the game-over dialog (%s)',
      (savedBaseline) => {
        saveHighScore(500);
        restoreBestScoreAtStart(savedBaseline);

        gameState.lives = 1;
        gameState.totalScore = 600;

        document.body.innerHTML = `
          <div id="gameOverModal" class="hidden">
            <p id="gameOverFinalScore"></p>
            <p id="gameOverLevel"></p>
            <p id="gameOverNewBest" class="hidden">New best score!</p>
          </div>`;

        handleLevelLose(null, null, null);

        expect(document.getElementById('gameOverModal').classList.contains('hidden')).toBe(false);
        expect(document.getElementById('gameOverNewBest').classList.contains('hidden')).toBe(false);
      }
    );
  });

  describe('leaderboard entries (#512)', () => {
    const setUpResultModals = () => {
      document.body.innerHTML = `
        <div id="nextLevelModal" class="modal hidden"></div>
        <div id="gameOverModal" class="modal hidden">
          <p id="gameOverLevel"></p>
          <p id="gameOverFinalScore"></p>
          <p id="gameOverNewBest" class="new-best hidden">New best score!</p>
          <p id="gameOverLeaderboardRank" class="leaderboard-rank hidden"></p>
        </div>
        <div id="congratsModal" class="modal hidden">
          <p id="congratsFinalScore"></p>
          <p id="congratsNewBest" class="new-best hidden">New best score!</p>
          <p id="congratsLeaderboardRank" class="leaderboard-rank hidden"></p>
        </div>`;
    };

    const rankLine = (id) => document.getElementById(id);
    const isHidden = (id) => document.getElementById(id).classList.contains('hidden');

    beforeEach(() => {
      setUpResultModals();
    });

    test('game over adds the finished game and shows its rank', () => {
      gameState.level = 5;
      gameState.lives = 1;
      gameState.score = 40;
      gameState.totalScore = 1240;
      gameState.timerMode = 'extra';
      gameState.bestTimerMode = 'extra';
      const before = Date.now();

      handleLevelLose(null, null, null);

      const board = getLeaderboard();
      expect(board).toHaveLength(1);
      expect(board[0]).toEqual(expect.objectContaining({
        score: 1200,
        level: 5,
        timerMode: 'extra',
        completed: false
      }));
      expect(board[0].date).toBeGreaterThanOrEqual(before);
      expect(board[0].date).toBeLessThanOrEqual(Date.now());
      expect(isHidden('gameOverLeaderboardRank')).toBe(false);
      expect(rankLine('gameOverLeaderboardRank').textContent).toBe('1st best game!');
    });

    test('winning the final level adds the finished game at the last level', () => {
      gameState.level = LEVELS.length;
      gameState.totalScore = 5400;
      gameState.timerMode = 'off';
      gameState.bestTimerMode = 'off';

      handleLevelWin();

      const board = getLeaderboard();
      expect(board).toHaveLength(1);
      expect(board[0]).toEqual(expect.objectContaining({
        score: 5400,
        level: LEVELS.length,
        timerMode: 'off',
        completed: true
      }));
      expect(isHidden('congratsLeaderboardRank')).toBe(false);
      expect(rankLine('congratsLeaderboardRank').textContent).toBe('1st best game!');
    });

    test('losing the last life on the last level records the game as not completed', () => {
      gameState.level = LEVELS.length;
      gameState.lives = 1;
      gameState.totalScore = 5400;

      handleLevelLose(null, null, null);

      const board = getLeaderboard();
      expect(board).toHaveLength(1);
      expect(board[0]).toEqual(expect.objectContaining({
        score: 5400,
        level: LEVELS.length,
        completed: false
      }));
    });

    test('winning a level mid-game adds nothing', () => {
      gameState.level = 1;
      gameState.totalScore = 800;

      handleLevelWin();

      expect(getLeaderboard()).toEqual([]);
      expect(isHidden('congratsLeaderboardRank')).toBe(true);
    });

    test('losing a level with lives left adds nothing', () => {
      gameState.lives = 3;
      gameState.level = 2;
      gameState.totalScore = 800;

      handleLevelLose(null, null, null);

      expect(getLeaderboard()).toEqual([]);
    });

    test('a repeated game over for the same game adds the entry only once', () => {
      gameState.level = 4;
      gameState.lives = 1;
      gameState.totalScore = 600;

      handleLevelLose(null, null, null);
      // A second finish call without a new game in between (levelComplete
      // already true in the real flow) must not add the game again.
      gameState.lives = 1;
      handleLevelLose(null, null, null);

      expect(getLeaderboard()).toHaveLength(1);
      expect(isHidden('gameOverLeaderboardRank')).toBe(true);
    });

    test('a later finished game is placed by score behind a better earlier one', () => {
      saveHighScore(5000);
      gameState.level = 6;
      gameState.lives = 1;
      gameState.totalScore = 2000;
      handleLevelLose(null, null, null);
      expect(rankLine('gameOverLeaderboardRank').textContent).toBe('1st best game!');

      // A new game starts: a mid-game level win in between re-allows recording.
      gameState.levelComplete = false;
      gameState.level = 1;
      gameState.lives = 3;
      gameState.totalScore = 100;
      handleLevelWin();

      gameState.levelComplete = false;
      gameState.level = 2;
      gameState.lives = 1;
      gameState.score = 0;
      gameState.totalScore = 900;
      handleLevelLose(null, null, null);

      expect(getLeaderboard().map((e) => e.score)).toEqual([2000, 900]);
      expect(rankLine('gameOverLeaderboardRank').textContent).toBe('2nd best game!');
      // The pre-existing best score is unchanged by the lower-scoring games.
      expect(getHighScore()).toBe(5000);
    });

    test('the rank line stays hidden when the finished game does not make the top 10', () => {
      const full = Array.from({ length: 10 }, (_, i) => ({
        score: 5000 - i * 100,
        level: 5,
        date: 1733000000000 + i,
        timerMode: 'normal'
      }));
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(full));
      gameState.level = 3;
      gameState.lives = 1;
      gameState.totalScore = 100;

      handleLevelLose(null, null, null);

      expect(getLeaderboard()).toHaveLength(10);
      expect(getLeaderboard().some((e) => e.score === 100)).toBe(false);
      expect(isHidden('gameOverLeaderboardRank')).toBe(true);
    });

    test('a pending preference cannot override the timer mode actually played', () => {
      gameState.lives = 1;
      gameState.totalScore = 1240;
      gameState.bestTimerMode = 'normal';
      gameState.timerMode = 'off';

      handleLevelLose(null, null, null);

      expect(getLeaderboard()[0].timerMode).toBe('normal');
    });

    test('records the most generous timer setting used during the run', () => {
      gameState.level = 5;
      gameState.lives = 1;
      gameState.totalScore = 1240;
      // The player used No timer earlier in the run, then finished on Normal.
      gameState.timerMode = 'normal';
      gameState.bestTimerMode = 'off';

      handleLevelLose(null, null, null);

      expect(getLeaderboard()[0]).toEqual(expect.objectContaining({
        score: 1240,
        timerMode: 'off',
      }));
    });

    test('a blocked leaderboard save does not stop the game over result', () => {
      const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        gameState.level = 2;
        gameState.lives = 1;
        gameState.totalScore = 700;
        handleLevelLose(null, null, null);
      } finally {
        spy.mockRestore();
      }

      expect(getLeaderboard()).toEqual([]);
      expect(isHidden('gameOverLeaderboardRank')).toBe(true);
      expect(isHidden('gameOverModal')).toBe(false);
    });
  });

  describe('clearing selected tile at level end (#669)', () => {
    const createBoardWithSelectedTiles = () => {
      document.body.innerHTML = `
        <div id="gameBoard">
          <div class="cell selected" aria-pressed="true"></div>
          <div class="cell selected" aria-pressed="true"></div>
        </div>`;
      const [selectedTile, staleTile] = document.querySelectorAll('#gameBoard .cell');
      return { board: document.getElementById('gameBoard'), selectedTile, staleTile };
    };

    test('handleLevelLose clears selected tile and stale DOM selection when the timer runs out', () => {
      const { board, selectedTile, staleTile } = createBoardWithSelectedTiles();
      gameState.selectedCell = selectedTile;
      gameState.timerActive = true;
      gameState.timer = 0;

      handleLevelLose(null, null, null);

      expect(gameState.selectedCell).toBeNull();
      expect(board.querySelectorAll('.selected')).toHaveLength(0);
      expect(selectedTile.hasAttribute('aria-pressed')).toBe(false);
      expect(staleTile.hasAttribute('aria-pressed')).toBe(false);
    });

    test('handleLevelWin clears selected tile and stale DOM selection', () => {
      const { board, selectedTile, staleTile } = createBoardWithSelectedTiles();
      gameState.selectedCell = selectedTile;

      handleLevelWin();

      expect(gameState.selectedCell).toBeNull();
      expect(board.querySelectorAll('.selected')).toHaveLength(0);
      expect(selectedTile.hasAttribute('aria-pressed')).toBe(false);
      expect(staleTile.hasAttribute('aria-pressed')).toBe(false);
    });

    test('clears a stale DOM selection even when gameState.selectedCell is already null', () => {
      const { board, selectedTile, staleTile } = createBoardWithSelectedTiles();
      gameState.selectedCell = null;

      handleLevelLose(null, null, null);

      expect(gameState.selectedCell).toBeNull();
      expect(board.querySelectorAll('.selected')).toHaveLength(0);
      expect(selectedTile.hasAttribute('aria-pressed')).toBe(false);
      expect(staleTile.hasAttribute('aria-pressed')).toBe(false);
    });

    test('removes any combo word on the board when winning or losing a level', () => {
      const board = document.createElement('div');
      board.id = 'gameBoard';
      board.innerHTML = '<div class="combo-word" aria-hidden="true">Great!</div>';
      document.body.appendChild(board);

      handleLevelWin();
      expect(board.querySelector('.combo-word')).toBeNull();

      gameState.levelComplete = false;
      board.innerHTML = '<div class="combo-word" aria-hidden="true">Encore!</div>';
      handleLevelLose(null, null, null);
      expect(board.querySelector('.combo-word')).toBeNull();
    });
  });

  describe('level best score', () => {
    const announced = () => {
      jest.advanceTimersByTime(60);
      return document.getElementById('sr-announcer').textContent;
    };

    beforeEach(() => {
      jest.useFakeTimers();
      document.body.innerHTML = `
        <div id="sr-announcer"></div>
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle">Level Complete!</h2>
          <p id="levelScore" class="hidden"></p>
          <p id="levelBest" class="level-best hidden">Level best: 0</p>
          <p id="newLevelBest" class="new-best hidden">New level best!</p>
        </div>`;
    });

    test('first win saves the level score and shows Level best without New level best', () => {
      Object.assign(gameState, { level: 1, score: 1200, totalScore: 5000 });

      handleLevelWin();

      expect(getLevelBest(1)).toBe(1200);
      expect(document.getElementById('levelBest').classList.contains('hidden')).toBe(false);
      expect(document.getElementById('levelBest').textContent).toBe('Level best: 1,200');
      expect(document.getElementById('newLevelBest').classList.contains('hidden')).toBe(true);
      expect(announced()).toBe('Level 1 complete! Bronze medal! 4 more moves left for silver. Score: 1,200. Ready for the next challenge.');
    });

    test('beating a stored best updates it and shows and announces New level best!', () => {
      saveLevelBest(2, 1000);
      Object.assign(gameState, { level: 2, score: 1500, totalScore: 9000 });

      handleLevelWin();

      expect(getLevelBest(2)).toBe(1500);
      expect(document.getElementById('levelBest').textContent).toBe('Level best: 1,500');
      expect(document.getElementById('newLevelBest').classList.contains('hidden')).toBe(false);
      expect(announced()).toBe('Level 2 complete! Bronze medal! 4 more moves left for silver. Score: 1,500. New level best! Ready for the next challenge.');
    });

    test('a lower score keeps the stored best and hides New level best!', () => {
      saveLevelBest(2, 2000);
      document.getElementById('newLevelBest').classList.remove('hidden');
      Object.assign(gameState, { level: 2, score: 1500, totalScore: 9000 });

      handleLevelWin();

      expect(getLevelBest(2)).toBe(2000);
      expect(document.getElementById('levelBest').textContent).toBe('Level best: 2,000');
      expect(document.getElementById('newLevelBest').classList.contains('hidden')).toBe(true);
      expect(announced()).toBe('Level 2 complete! Bronze medal! 4 more moves left for silver. Score: 1,500. Ready for the next challenge.');
    });

    test('saves the final level best score using the level score', () => {
      Object.assign(gameState, { level: LEVELS.length, score: 1250, totalScore: 9000 });

      handleLevelWin();

      expect(getLevelBest(LEVELS.length)).toBe(1250);
    });
  });

  describe('win wave and lose pause before the result dialog (#811)', () => {
    let originalMatchMedia;

    beforeEach(() => {
      originalMatchMedia = window.matchMedia;
      jest.useFakeTimers();
      document.body.innerHTML = `
        <button id="homeBtn">Home</button>
        <div id="gameBoard">${'<div class="cell">🎵</div>'.repeat(BOARD_SIZE * BOARD_SIZE)}</div>
        <div id="nextLevelModal" class="modal hidden">
          <h2 id="nextLevelTitle"></h2>
          <p id="levelScore" class="hidden"></p>
          <p id="levelBest" class="hidden"></p>
          <p id="newLevelBest" class="hidden"></p>
          <button id="confirmNextLevelBtn">Next Level</button>
        </div>
        <div id="congratsModal" class="modal hidden">
          <p id="congratsFinalScore"></p>
          <p id="congratsNewBest" class="hidden"></p>
          <p id="congratsLeaderboardRank" class="hidden"></p>
        </div>
        <div id="restartLevelModal" class="modal hidden">
          <h2 id="restartLevelTitle"></h2>
          <p id="restartLevelReason"></p>
          <p id="restartLevelLives"></p>
          <button id="confirmRestartBtn">Try again</button>
          <button id="restartBackToMapBtn" class="hidden">Back to map</button>
          <button id="restartHomeBtn">Home</button>
        </div>
        <div id="gameOverModal" class="modal hidden">
          <p id="gameOverFinalScore"></p>
          <p id="gameOverLevel"></p>
          <p id="gameOverNewBest" class="hidden"></p>
          <p id="gameOverLeaderboardRank" class="hidden"></p>
        </div>
        <div id="sr-announcer"></div>`;
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
      if (originalMatchMedia === undefined) {
        delete window.matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    });

    const isHidden = id => document.getElementById(id).classList.contains('hidden');
    const cells = () => Array.from(document.querySelectorAll('#gameBoard .cell'));

    test('winning saves first, waves by column, then opens the dialog after about 1.5 seconds', async () => {
      Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 300, movesLeft: 2, timer: 10 });
      saveGameProgress(gameState, []);

      const done = handleLevelWin({ celebrate: true });

      // Saved before the wave: closing the page now loses nothing.
      expect(gameState.levelComplete).toBe(true);
      expect(loadGameProgress()).toEqual(expect.objectContaining({ level: 2, lives: 3 }));
      expect(gameState.levelEndSave).toEqual(expect.objectContaining({ level: 2 }));
      expect(isHidden('nextLevelModal')).toBe(true);
      expect(document.getElementById('sr-announcer').textContent).toBe('');

      // Every tile hops, delayed by its column, specials included.
      expect(cells().every(cell => cell.classList.contains('win-wave'))).toBe(true);
      expect(cells()[0].style.getPropertyValue('--win-wave-delay')).toBe('0ms');
      expect(cells()[1].style.getPropertyValue('--win-wave-delay')).toBe('120ms');
      expect(cells()[BOARD_SIZE].style.getPropertyValue('--win-wave-delay')).toBe('0ms');
      expect(cells()[BOARD_SIZE * BOARD_SIZE - 1].style.getPropertyValue('--win-wave-delay')).toBe('720ms');

      await jest.advanceTimersByTimeAsync(1499);
      expect(isHidden('nextLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(1);
      await done;
      expect(isHidden('nextLevelModal')).toBe(false);
      expect(cells().some(cell => cell.classList.contains('win-wave'))).toBe(false);
      expect(document.querySelector('.win-celebration')).not.toBeNull();
    });

    test('the last level waves too, with the game already saved and cleared', async () => {
      Object.assign(gameState, { level: LEVELS.length, lives: 2, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });
      saveGameProgress(gameState, []);

      const done = handleLevelWin({ celebrate: true });

      expect(loadGameProgress()).toBeNull();
      expect(getLeaderboard()).toHaveLength(1);
      expect(isHidden('congratsModal')).toBe(true);
      expect(cells().every(cell => cell.classList.contains('win-wave'))).toBe(true);

      await jest.advanceTimersByTimeAsync(1500);
      await done;
      expect(isHidden('congratsModal')).toBe(false);
    });

    test('a tap skips the wave, but not in the first 300ms', async () => {
      const done = handleLevelWin({ celebrate: true });

      await jest.advanceTimersByTimeAsync(299);
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await jest.advanceTimersByTimeAsync(0);
      expect(isHidden('nextLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(1);
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await done;
      expect(isHidden('nextLevelModal')).toBe(false);
      expect(cells().some(cell => cell.classList.contains('win-wave'))).toBe(false);
    });

    test('pressing Home during the wave does not skip it', async () => {
      const done = handleLevelWin({ celebrate: true });

      await jest.advanceTimersByTimeAsync(400);
      document.getElementById('homeBtn')
        .dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await jest.advanceTimersByTimeAsync(0);
      expect(isHidden('nextLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(1100);
      await done;
      expect(isHidden('nextLevelModal')).toBe(false);
    });

    test('with reduce motion there is no wave, just a still pause of about 0.5 seconds', async () => {
      window.matchMedia = jest.fn(() => ({ matches: true }));

      const done = handleLevelWin({ celebrate: true });

      expect(cells().some(cell => cell.classList.contains('win-wave'))).toBe(false);
      expect(loadGameProgress()).toEqual(expect.objectContaining({ level: 2 }));
      expect(isHidden('nextLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(499);
      expect(isHidden('nextLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(1);
      await done;
      expect(isHidden('nextLevelModal')).toBe(false);
      expect(document.querySelector('.win-celebration')).toBeNull();
    });

    test('losing saves first, pauses calmly for about 0.8 seconds, then opens the dialog', async () => {
      Object.assign(gameState, { level: 1, lives: 3, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });
      const restartModal = document.getElementById('restartLevelModal');

      const done = handleLevelLose(restartModal, null, null, { pause: true });

      expect(gameState.lives).toBe(2);
      expect(loadGameProgress()).toEqual(expect.objectContaining({ level: 1, lives: 2 }));
      expect(isHidden('restartLevelModal')).toBe(true);
      expect(cells().some(cell => cell.classList.contains('win-wave'))).toBe(false);

      await jest.advanceTimersByTimeAsync(799);
      expect(isHidden('restartLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(1);
      await done;
      expect(isHidden('restartLevelModal')).toBe(false);

      await jest.advanceTimersByTimeAsync(50);
      expect(document.getElementById('sr-announcer').textContent)
        .toBe('Level failed. You ran out of moves. 2 lives left.');
    });

    test.each([
      ['moves', 3, 'You ran out of moves.', '2 lives left'],
      ['moves', 2, 'You ran out of moves.', '1 life left'],
      ['time', 3, 'You ran out of time.', '2 lives left'],
      ['time', 2, 'You ran out of time.', '1 life left'],
    ])('losing by %s with %i lives says why and how many are left', async (reason, lives, why, left) => {
      Object.assign(gameState, { level: 1, lives, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });

      await handleLevelLose(document.getElementById('restartLevelModal'), null, null, { reason });

      expect(document.getElementById('restartLevelTitle').textContent).toBe('Level failed');
      expect(document.getElementById('restartLevelReason').textContent).toBe(why);
      expect(document.getElementById('restartLevelLives').textContent).toBe(left);
      expect(isHidden('restartHomeBtn')).toBe(false);
      expect(isHidden('restartBackToMapBtn')).toBe(true);
      await jest.advanceTimersByTimeAsync(50);
      expect(document.getElementById('sr-announcer').textContent).toBe(`Level failed. ${why} ${left}.`);
    });

    test('a lost replay offers the map instead of Home, and the next lost level offers Home again', async () => {
      const restartModal = document.getElementById('restartLevelModal');
      Object.assign(gameState, { mode: 'replay', level: 1, lives: 2, movesLeft: 5, timer: 0 });

      await handleLevelLose(restartModal, null, null, { reason: 'time' });

      expect(document.getElementById('restartLevelTitle').textContent).toBe('Replay failed');
      expect(document.getElementById('restartLevelReason').textContent).toBe('You ran out of time.');
      expect(document.getElementById('restartLevelLives').textContent).toBe('No life lost');
      expect(isHidden('restartBackToMapBtn')).toBe(false);
      expect(isHidden('restartHomeBtn')).toBe(true);
      await jest.advanceTimersByTimeAsync(50);
      expect(document.getElementById('sr-announcer').textContent)
        .toBe('Replay of level 1 failed. You ran out of time. No life lost.');

      Object.assign(gameState, { mode: 'levels', levelComplete: false });
      await handleLevelLose(restartModal, null, null);
      expect(document.getElementById('restartLevelLives').textContent).toBe('1 life left');
      expect(isHidden('restartBackToMapBtn')).toBe(true);
      expect(isHidden('restartHomeBtn')).toBe(false);
    });

    test('losing the last life pauses before Game Over, with the game already recorded', async () => {
      Object.assign(gameState, { level: 1, lives: 1, score: 100, totalScore: 300, movesLeft: 0, timer: 0 });
      saveGameProgress(gameState, []);

      const done = handleLevelLose(null, null, null, { pause: true });

      expect(loadGameProgress()).toBeNull();
      expect(getLeaderboard()).toHaveLength(1);
      expect(isHidden('gameOverModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(800);
      await done;
      expect(isHidden('gameOverModal')).toBe(false);
    });

    test('a key press skips the lose pause after the first 300ms', async () => {
      const restartModal = document.getElementById('restartLevelModal');
      const done = handleLevelLose(restartModal, null, null, { pause: true });

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      await jest.advanceTimersByTimeAsync(0);
      expect(isHidden('restartLevelModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(301);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      await done;
      expect(isHidden('restartLevelModal')).toBe(false);
    });

    test('leaving during the wave keeps the saved win and opens no dialog over the menu', async () => {
      const done = handleLevelWin({ celebrate: true });
      expect(loadGameProgress()).toEqual(expect.objectContaining({ level: 2 }));

      await jest.advanceTimersByTimeAsync(400);
      invalidateGameSession();
      await jest.advanceTimersByTimeAsync(1100);
      await done;

      expect(isHidden('nextLevelModal')).toBe(true);
      expect(loadGameProgress()).toEqual(expect.objectContaining({ level: 2 }));
    });

    test('without the celebrate/pause option the dialog opens straight away', async () => {
      // Continue on an already-won level and End the Level call it this way.
      await handleLevelWin();
      expect(isHidden('nextLevelModal')).toBe(false);
      expect(cells().some(cell => cell.classList.contains('win-wave'))).toBe(false);

      gameState.levelComplete = false;
      const restartModal = document.getElementById('restartLevelModal');
      await handleLevelLose(restartModal, null, null);
      expect(isHidden('restartLevelModal')).toBe(false);
    });
  });
});
