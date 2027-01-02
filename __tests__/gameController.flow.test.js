// gameController.flow.test.js - Covers the game-flow/state-transition logic
// in gameController.js (startGame, continueGame, startLevel, restartLevel,
// nextLevel, autoSaveProgress) that gameController.test.js does not exercise.
// Most dependencies are mocked so gameController's own branching is what's
// under test. The timeout tests use the real countdown and loss handler,
// with jsdom nodes for the dialogs.

// Defined inline (not hoisted out) so the mock factory is self-contained -
// referencing an outer "mock"-prefixed const here resolves to undefined
// under Jest's module hoisting, even though jest.fn() closures over it work.
jest.mock('../src/levels.js', () => {
  const LEVELS = [
    { moves: 10, timer: 30, objectives: [{ symbol: 'A', label: 'alpha', count: 2 }] },
    { moves: 12, timer: 40, objectives: [{ symbol: 'B', label: 'beta', count: 3 }] },
  ];
  return {
    LEVELS,
    getLevelConfig: jest.fn((n) => LEVELS[n - 1]),
  };
});

jest.mock('../src/storage.js', () => ({
  isTimerMode: jest.requireActual('../src/storage.js').isTimerMode,
  mostGenerousTimerMode: jest.requireActual('../src/storage.js').mostGenerousTimerMode,
  getHighScore: jest.fn(() => 0),
  saveHighScore: jest.fn(),
  getHighestLevel: jest.fn(() => 0),
  saveHighestLevel: jest.fn(),
  loadGameProgress: jest.fn(() => null),
  clearGameProgress: jest.fn(),
  saveGameProgress: jest.fn(),
  saveLevelStart: jest.fn(() => true),
  saveTimerMode: jest.fn(() => true),
  getLeaderboard: jest.fn(() => []),
  addLeaderboardEntry: jest.fn(() => ({ rank: 1, saved: true })),
  getZenBestScore: jest.fn(() => 0),
  saveZenBestScore: jest.fn(() => ({ isNewBest: false, saved: true })),
  saveLevelBest: jest.fn((_level, score) => ({ best: score, isNewBest: false, saved: true })),
  getAllLevelMedals: jest.fn(() => ({})),
  getBackground: jest.fn(() => 'plain'),
  saveBackground: jest.fn(() => true),
  getLevelMapLastLevel: jest.fn(() => null),
  saveLevelMapLastLevel: jest.fn(() => true),
  getUnlockedAchievements: jest.fn(() => []),
  saveUnlockedAchievements: jest.fn(() => true),
  loadStats: jest.fn(() => ({ version: 1, gamesPlayed: 0, levelsWon: 0, biggestCombo: 0, tilesMatched: 0, instruments: {} })),
  saveStats: jest.fn(() => true),
  canSave: jest.fn(() => true),
  hasTutorialCompleted: jest.fn(() => true),
  markTutorialCompleted: jest.fn(),
  resetTutorialStatus: jest.fn(),
  // Real validators, so continueGame's handling of bad saves is tested for real.
  isValidSaveExceptBoard: jest.requireActual('../src/storage.js').isValidSaveExceptBoard,
  isValidBoardState: jest.requireActual('../src/storage.js').isValidBoardState,
}));

jest.mock('../src/board.js', () => ({
  getSafeSymbol: jest.fn(),
  hasPossibleMoves: jest.fn(() => true),
  generateGameBoard: jest.fn(),
  setTileData: jest.requireActual('../src/board.js').setTileData,
  updateCellClass: jest.fn(),
}));

jest.mock('../src/timer.js', () => ({
  startTimer: jest.fn(),
  stopTimer: jest.fn(),
  // Real modal pause and resume, so a reopened Keep Going dialog records and
  // restores the timer state exactly as the game does.
  pauseTimerForModal: jest.requireActual('../src/timer.js').pauseTimerForModal,
  resumeTimerAfterModal: jest.requireActual('../src/timer.js').resumeTimerAfterModal,
}));

jest.mock('../src/events.js', () => ({
  wireUpCellEvents: jest.fn(),
}));

jest.mock('../src/boardEventHandlers.js', () => ({
  setGameBoardRef: jest.fn(),
  boardEventHandlers: {
    onDragStart: jest.fn(),
    onDrop: jest.fn(),
    onTouchStart: jest.fn(),
    onTouchEnd: jest.fn(),
    onActivate: jest.fn(),
  },
}));

jest.mock('../src/ui.js', () => ({
  // Real implementation so timer-display assertions reflect actual DOM behavior.
  updateTimerDisplay: (timerDisplay, timer) => {
    if (!timerDisplay) {return;}
    timerDisplay.textContent = `Time: ${timer}s`;
    if (timerDisplay.classList) {
      timerDisplay.classList.toggle('low-time', timer <= 10 && timer > 0);
    }
  },
  showMenuPage: jest.fn(),
  updateLivesDisplay: jest.fn(),
  updateMovesDisplay: jest.fn(),
  updateScoreDisplay: jest.fn(),
  updateTotalScoreDisplay: jest.fn(),
  // Real behaviour so best-score visibility assertions reflect the DOM:
  // ui.js sets the text and removes 'hidden'; showMenu() re-hides at 0.
  updateHighScoreDisplay: (highScoreDisplay, highScore) => {
    if (!highScoreDisplay) {return;}
    highScoreDisplay.textContent = `Best Score: ${highScore}`;
    highScoreDisplay.classList.remove('hidden');
  },
  updateObjectiveCounters: jest.fn(),
}));

jest.mock('../src/levelOutcomes.js', () => ({
  handleLevelWin: jest.fn(),
  handleLevelLose: jest.fn(),
  restoreBestScoreAtStart: jest.fn(),
}));

import * as storageMock from '../src/storage.js';
import * as boardMock from '../src/board.js';
import * as timerMock from '../src/timer.js';
import * as levelOutcomesMock from '../src/levelOutcomes.js';
import { LEVELS as mockLevels } from '../src/levels.js';
import { gameState, setSelectedCell } from '../src/gameState.js';
import { handleCellActivate } from '../src/interaction.js';
import { resetSaveFailureNotice } from '../src/saveFailureNotice.js';
import { INITIAL_LIVES, BOARD_SIZE, SYMBOLS, TIMER_MODES, MOVE_BONUS, TIME_BONUS } from '../src/constants.js';
import * as dom from '../src/domElements.js';
import { hideTutorialOverlay } from '../src/tutorial.js';
import {
  resetGame,
  startGame,
  startZenMode,
  endZenSession,
  hideZenSummary,
  continueGame,
  startLevel,
  startReplayLevel,
  returnToLevelMap,
  restartLevel,
  nextLevel,
  autoSaveProgress,
  handleSavedGameChangedElsewhere,
  useThisTab,
  leaveForOtherTab,
  showGameUI,
  showMenu,
  goHome,
  setPendingTimerMode,
  showLeaderboard,
  hideLeaderboard,
  setTimerMode,
  replayTutorial,
  finishTutorialAndStart,
} from '../src/gameController.js';

function validBoard(symbol = SYMBOLS[0]) {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(symbol));
}

function el(startHidden = false) {
  const e = document.createElement('div');
  if (startHidden) {e.classList.add('hidden');}
  return e;
}

describe('gameController flow', () => {
  beforeEach(() => {
    // Fresh real DOM nodes each test, mirroring index.html's initial classes.
    dom.container = el();
    dom.heading = el();
    dom.heading.tabIndex = -1; // index.html: <h1 tabindex="-1">
    dom.subtitle = el();
    dom.menu = el();
    dom.gameBoard = el();
    dom.gameBoardContainer = el(true);
    dom.scoreMovesWrapper = el();
    dom.levelDisplay = el(true);
    dom.levelDisplay.tabIndex = -1; // index.html: #levelDisplay tabindex="-1"
    dom.movesDisplay = el(true);
    dom.scoreDisplay = el(true);
    dom.timerDisplay = el(true);
    dom.livesDisplay = el();
    dom.saveFailedNotice = el(true);
    dom.storageNotice = el(true);
    dom.objectiveCounters = el();
    dom.totalScoreDisplay = el(true);
    dom.highScoreDisplay = el(true);
    dom.highestLevelDisplay = el(true);
    dom.continueBtn = document.createElement('button');
    dom.continueBtn.classList.add('hidden');
    dom.restartGameBtn = el(true);
    dom.playBtn = el();
    dom.homeBtn = el(true);
    dom.restartLevelModal = el(true);
    dom.confirmRestartBtn = el();
    dom.nextLevelModal = el(true);
    dom.confirmNextLevelBtn = el();
    dom.gameOverModal = el(true);
    dom.congratsModal = el(true);
    dom.congratsFinalScore = el();
    dom.confirmHomeModal = el(true);
    dom.leaderboardModal = el(true);
    dom.leaderboardBtn = document.createElement('button');
    dom.closeLeaderboard = document.createElement('button');
    dom.leaderboardTable = el(true);
    dom.leaderboardBody = document.createElement('tbody');
    dom.leaderboardEmpty = el();
    dom.otherTabModal = el(true);
    dom.otherTabMessage = document.createElement('p');
    dom.otherTabUseThisBtn = el();
    dom.otherTabUseThisBtn.textContent = 'Keep this game';
    dom.otherTabGoHomeBtn = el();
    dom.otherTabGoHomeBtn.textContent = "Keep the other tab's game";
    dom.matchesDisplay = el(true);
    dom.endZenSessionBtn = document.createElement('button');
    dom.endZenSessionBtn.classList.add('hidden');
    dom.zenSummaryModal = el(true);
    dom.zenSummaryScore = el();
    dom.zenSummaryBest = el();
    dom.zenSummaryNewBest = el(true);
    dom.zenSummaryMatches = el();
    dom.zenSummaryLongestCombo = el();
    dom.zenSummaryContinueBtn = document.createElement('button');
    dom.zenSummaryHomeBtn = document.createElement('button');
    dom.keepGoingModal = el(true);
    dom.keepGoingKeepBtn = document.createElement('button');
    dom.keepGoingKeepBtn.id = 'keepGoingKeepBtn';
    dom.keepGoingModal.appendChild(dom.keepGoingKeepBtn);
    dom.keepGoingEndBtn = document.createElement('button');
    dom.keepGoingEndBtn.id = 'keepGoingEndBtn';
    dom.keepGoingModal.appendChild(dom.keepGoingEndBtn);
    dom.keepGoingDescription = document.createElement('p');
    dom.keepGoingDescription.id = 'keepGoingDescription';
    dom.keepGoingModal.appendChild(dom.keepGoingDescription);
    dom.srAnnouncer = document.createElement('div');
    dom.srAnnouncer.id = 'sr-announcer';
    dom.srAnnouncer.setAttribute('aria-live', 'assertive');

    // Reset the shared gameState singleton to a known baseline.
    Object.assign(gameState, {
      mode: 'levels',
      matchCount: 0,
      longestCombo: 0,
      movesLeft: 0,
      score: 0,
      totalScore: 0,
      isResolving: false,
      zenEndPending: false,
      homePending: false,
      level: 1,
      levelComplete: false,
      levelEndSave: null,
      timer: 0,
      timerInterval: null,
      timerActive: false,
      timerPaused: false,
      modalTimerPaused: false,
      timerMode: 'normal',
      bestTimerMode: 'normal',
      lives: INITIAL_LIVES,
      draggedCell: null,
      touchStartCell: null,
      touchStartX: null,
      touchStartY: null,
      selectedCell: null,
      objectivesLeft: {},
    });

    jest.clearAllMocks();
    resetSaveFailureNotice();
    storageMock.loadGameProgress.mockReturnValue(null);
    storageMock.clearGameProgress.mockReturnValue(undefined);
    storageMock.saveLevelStart.mockReturnValue(true);
    storageMock.canSave.mockReturnValue(true);
    storageMock.saveGameProgress.mockReturnValue(true);
    storageMock.getZenBestScore.mockReturnValue(0);
    storageMock.saveZenBestScore.mockReturnValue({ isNewBest: false, saved: true });
    resetSaveFailureNotice();
  });

  test('resetGame resets level, lives, score, and totalScore', () => {
    gameState.level = 5;
    gameState.lives = 1;
    gameState.score = 999;
    gameState.totalScore = 500;
    resetGame();
    expect(gameState.level).toBe(1);
    expect(gameState.lives).toBe(INITIAL_LIVES);
    expect(gameState.score).toBe(0);
    expect(gameState.totalScore).toBe(0);
  });

  test('startLevel configures gameState and renders the level', () => {
    startLevel(1);
    expect(gameState.level).toBe(1);
    expect(gameState.levelComplete).toBe(false);
    expect(gameState.movesLeft).toBe(mockLevels[0].moves);
    expect(gameState.timer).toBe(mockLevels[0].timer);
    expect(gameState.timerActive).toBe(true);
    expect(gameState.score).toBe(0);
    expect(gameState.objectivesLeft.alpha).toBe(2);
    expect(dom.levelDisplay.textContent).toBe('Level 1');
    expect(boardMock.generateGameBoard).toHaveBeenCalled();
    expect(timerMock.startTimer).toHaveBeenCalled();
  });

  test('startLevel with Extra time doubles the level timer', () => {
    gameState.timerMode = 'extra';
    startLevel(1);
    expect(gameState.timer).toBe(mockLevels[0].timer * 2);
    expect(timerMock.startTimer).toHaveBeenCalled();
    expect(dom.timerDisplay.classList.contains('hidden')).toBe(false);
  });

  test('continueGame gives a level saved with no timer its full time once the timer is back on', () => {
    gameState.timerMode = 'normal';
    storageMock.loadGameProgress.mockReturnValueOnce({
      level: 1, lives: 3, score: 0, totalScore: 0, movesLeft: 8, timer: 0,
      objectivesLeft: { alpha: 2 }, boardState: [],
    });
    continueGame();
    expect(gameState.timer).toBe(mockLevels[0].timer);
    expect(timerMock.startTimer).toHaveBeenCalled();
  });

  test('switching Normal -> No timer -> Normal across Continues keeps the remaining clock', () => {
    const remaining = 20;
    gameState.timerMode = 'normal';
    gameState.bestTimerMode = 'normal';

    // Continue the saved Normal game, then switch the setting to No timer.
    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(), timer: remaining, timerMode: 'normal', bestTimerMode: 'normal',
    });
    continueGame();
    expect(gameState.timer).toBe(remaining);

    setTimerMode('off');
    timerMock.startTimer.mockClear();
    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(), timer: remaining, timerMode: 'normal', bestTimerMode: 'normal',
    });
    continueGame();
    // Continuing with No timer must not zero the remaining clock.
    expect(gameState.timer).toBe(remaining);
    expect(timerMock.startTimer).not.toHaveBeenCalled();

    // The autosave keeps that clock and the setting it was played under.
    let savedWhileOff;
    storageMock.saveGameProgress.mockImplementationOnce((state) => {
      savedWhileOff = {
        ...goodSave(),
        timer: state.timer,
        timerMode: state.timerMode,
        bestTimerMode: state.bestTimerMode,
      };
      return true;
    });
    autoSaveProgress();
    expect(savedWhileOff).toMatchObject({
      timer: remaining,
      timerMode: 'off',
      bestTimerMode: 'off',
    });

    // Switching back to Normal continues from the same clock, not a full reset.
    setTimerMode('normal');
    storageMock.loadGameProgress.mockReturnValueOnce(savedWhileOff);
    continueGame();
    expect(gameState.timer).toBe(remaining);
    expect(gameState.bestTimerMode).toBe('off');
    expect(timerMock.startTimer).toHaveBeenCalled();
  });

  test('continuing under a different timed setting scales the remaining clock proportionally', () => {
    gameState.timerMode = 'extra';
    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(), timer: 20, timerMode: 'normal', bestTimerMode: 'normal',
    });
    continueGame();
    expect(gameState.timer).toBe(40);

    gameState.timerMode = 'normal';
    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(), timer: 40, timerMode: 'extra', bestTimerMode: 'extra',
    });
    continueGame();
    expect(gameState.timer).toBe(20);
  });

  test.each([
    ['missing', undefined],
    ['unknown', 'turbo'],
  ])('continuing a save with %s timer settings treats it as Normal', (_name, savedMode) => {
    gameState.timerMode = 'extra';
    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(), timer: 20, timerMode: savedMode, bestTimerMode: savedMode,
    });
    continueGame();
    // The same half of the level's time is left, now on the Extra clock.
    expect(gameState.timer).toBe(40);
    expect(dom.timerDisplay.textContent).toBe('Time: 40s');
    // Extra is the most generous setting used, so it goes on the Leaderboard.
    expect(gameState.bestTimerMode).toBe('extra');
  });

  test('only a level played with a setting counts towards the most generous mode', () => {
    setTimerMode('off');
    setTimerMode('extra');
    expect(gameState.bestTimerMode).toBe('normal');
    startLevel(1);
    expect(gameState.bestTimerMode).toBe('extra');
    setTimerMode('normal');
    startLevel(2);
    expect(gameState.bestTimerMode).toBe('extra');

    startGame();
    expect(gameState.bestTimerMode).toBe('normal');
  });

  test('Continue uses the saved history and the selected mode, ignoring a previous run', () => {
    gameState.bestTimerMode = 'off';
    storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), timerMode: 'extra' });
    continueGame();
    expect(gameState.bestTimerMode).toBe('extra');
  });

  test('startLevel falls back to the menu when the level config is missing', () => {
    dom.container.classList.add('game-active');
    startLevel(999);
    expect(dom.container.classList.contains('game-active')).toBe(false);
    // No saved progress -> Play shown, Continue/Restart hidden.
    expect(dom.playBtn.classList.contains('hidden')).toBe(false);
    expect(dom.continueBtn.classList.contains('hidden')).toBe(true);
  });

  test('startGame resets state, clears saved progress, and starts level 1', () => {
    gameState.level = 3;
    storageMock.loadGameProgress.mockReturnValueOnce({ level: 1 });
    storageMock.clearGameProgress.mockReturnValue(true);
    startGame();
    expect(storageMock.clearGameProgress).toHaveBeenCalled();
    expect(gameState.level).toBe(1);
    expect(dom.gameBoardContainer.classList.contains('hidden')).toBe(false);
  });

  test('game UI activates game mode and returning to the menu restores home mode', () => {
    showGameUI();
    expect(dom.container.classList.contains('game-active')).toBe(true);

    showMenu();
    expect(dom.container.classList.contains('game-active')).toBe(false);
  });

  test('home highest-level display stays hidden until a level is completed', () => {
    storageMock.getHighScore.mockReturnValue(100);
    storageMock.getHighestLevel.mockReturnValue(0);

    showMenu();

    expect(dom.highestLevelDisplay.classList.contains('hidden')).toBe(true);
  });

  test('home best-score display stays hidden until there is a score', () => {
    storageMock.getHighScore.mockReturnValue(0);
    storageMock.getHighestLevel.mockReturnValue(3);

    showMenu();

    expect(dom.highScoreDisplay.classList.contains('hidden')).toBe(true);

    storageMock.getHighScore.mockReturnValue(100);

    showMenu();

    expect(dom.highScoreDisplay.classList.contains('hidden')).toBe(false);
  });

  describe('focus moves to the new screen', () => {
    beforeEach(() => {
      document.body.append(dom.heading, dom.continueBtn, dom.levelDisplay);
      document.body.focus();
    });
    afterEach(() => {
      document.body.replaceChildren();
    });

    test('startGame focuses the level heading', () => {
      startGame();
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(dom.levelDisplay);
    });

    test('the level heading already shows the new level when it is focused', () => {
      gameState.level = 7;
      dom.levelDisplay.textContent = 'Level 7';
      let textAtFocus;
      dom.levelDisplay.addEventListener('focus', () => { textAtFocus = dom.levelDisplay.textContent; });
      startGame();
      expect(textAtFocus).toBe('Level 1');
    });

    test('continueGame focuses the level heading', () => {
      storageMock.loadGameProgress.mockReturnValue({
        level: 2, lives: 3, score: 40, totalScore: 100, movesLeft: 5, timer: 20,
        boardState: validBoard(),
      });
      continueGame();
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(dom.levelDisplay);
    });

    test('continueGame with no save still ends on the level heading', () => {
      continueGame();
      expect(document.activeElement).toBe(dom.levelDisplay);
    });

    test('showMenu focuses the title when there is no saved game', () => {
      showGameUI();
      showMenu();
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(dom.heading);
    });

    test('showMenu focuses Continue when it is showing', () => {
      storageMock.loadGameProgress.mockReturnValue({ level: 2, lives: 3 });
      showMenu();
      expect(document.activeElement).toBe(dom.continueBtn);
    });

    test('showMenu with moveFocus false leaves focus where it was', () => {
      showMenu({ moveFocus: false });
      expect(document.activeElement).toBe(document.body);
    });

    test('an other-tab refresh on the home screen does not take focus', () => {
      handleSavedGameChangedElsewhere();
      expect(document.activeElement).toBe(document.body);
    });

    test('Game Over Play Again and Home land on the new screen', () => {
      dom.gameOverModal.classList.remove('hidden');
      startGame();
      expect(document.activeElement).toBe(dom.levelDisplay);
      expect(dom.gameOverModal.classList.contains('hidden')).toBe(true);

      dom.gameOverModal.classList.remove('hidden');
      showMenu();
      expect(document.activeElement).toBe(dom.heading);
    });
  });

  test('startGame clears progress then starts a new game', () => {
    gameState.level = 2;
    storageMock.loadGameProgress.mockReturnValue({ level: 1 });
    storageMock.clearGameProgress.mockReturnValue(true);
    startGame();
    expect(storageMock.clearGameProgress).toHaveBeenCalled();
    expect(gameState.level).toBe(1);
  });

  test('continueGame starts a new game when there is no saved progress', () => {
    gameState.level = 5;
    continueGame();
    expect(gameState.level).toBe(1);
  });

  test('continueGame restores saved state and generates a fresh board when none was saved', () => {
    storageMock.loadGameProgress.mockReturnValueOnce({
      level: 2,
      lives: 2,
      score: 40,
      totalScore: 100,
      movesLeft: 5,
      timer: 20,
      objectivesLeft: { beta: 1 },
      boardState: [],
    });
    continueGame();
    expect(gameState.level).toBe(2);
    expect(gameState.lives).toBe(2);
    expect(gameState.totalScore).toBe(100);
    // Config default (3) is overwritten by the saved progress value (1).
    expect(gameState.objectivesLeft.beta).toBe(1);
    expect(boardMock.generateGameBoard).toHaveBeenCalled();
    expect(timerMock.startTimer).toHaveBeenCalled();
  });

  test('continueGame falls back to a new game when the saved level no longer exists', () => {
    storageMock.loadGameProgress.mockReturnValue({
      level: 999,
      lives: 1,
      score: 0,
      totalScore: 0,
      movesLeft: 0,
      timer: 0,
      objectivesLeft: {},
      boardState: [],
    });
    storageMock.clearGameProgress.mockReturnValue(true);
    continueGame();
    expect(gameState.level).toBe(1);
    expect(storageMock.clearGameProgress).toHaveBeenCalled();
  });

  const goodSave = () => ({
    level: 2,
    lives: 2,
    score: 40,
    totalScore: 100,
    movesLeft: 5,
    timer: 20,
    objectivesLeft: { beta: 1 },
    boardState: validBoard(),
  });

  describe('level timeout', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      const { startTimer, stopTimer } = jest.requireActual('../src/timer.js');
      timerMock.startTimer.mockImplementation(startTimer);
      timerMock.stopTimer.mockImplementation(stopTimer);
      levelOutcomesMock.handleLevelLose.mockImplementation(
        jest.requireActual('../src/levelOutcomes.js').handleLevelLose
      );

      dom.restartLevelModal.id = 'restartLevelModal';
      dom.restartLevelModal.classList.add('modal');
      dom.otherTabModal.classList.add('modal');
      document.body.append(dom.restartLevelModal, dom.otherTabModal);
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
      timerMock.startTimer.mockReset();
      timerMock.stopTimer.mockReset();
      levelOutcomesMock.handleLevelLose.mockReset();
      dom.restartLevelModal.remove();
      dom.otherTabModal.remove();
    });

    function continueFromSave() {
      const savedProgress = goodSave();
      storageMock.loadGameProgress.mockReturnValueOnce(savedProgress);
      continueGame();
      expect(gameState.level).toBe(savedProgress.level);
      return savedProgress;
    }

    function openOtherTabWarning() {
      storageMock.loadGameProgress.mockReturnValueOnce(goodSave());
      handleSavedGameChangedElsewhere();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(false);
      expect(dom.otherTabUseThisBtn.textContent).toBe('Keep this game');
    }

    async function expectTimeout(secondsLeft, livesBeforeTimeout) {
      expect(gameState.timer).toBe(secondsLeft);
      jest.advanceTimersByTime((secondsLeft - 1) * 1000);
      expect(gameState.timer).toBe(1);
      expect(gameState.lives).toBe(livesBeforeTimeout);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);

      jest.advanceTimersByTime(1000);
      expect(gameState.timer).toBe(0);
      expect(gameState.lives).toBe(livesBeforeTimeout - 1);
      // The loss is saved at once; the board stays in view for the calm
      // pause before Level Failed opens.
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);
      await jest.advanceTimersByTimeAsync(799);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);
      await jest.advanceTimersByTimeAsync(1);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(false);
      expect(levelOutcomesMock.handleLevelLose.mock.calls[0][3]).toEqual({ reason: 'time', pause: true });
    }

    test('loses a life and opens Level Failed when a new level runs out of time', async () => {
      startLevel(1);
      await expectTimeout(mockLevels[0].timer, INITIAL_LIVES);
    });

    test('loses a life and opens Level Failed when a continued game runs out of time', async () => {
      const savedProgress = continueFromSave();
      await expectTimeout(savedProgress.timer, savedProgress.lives);
    });

    test('resuming 75 Extra seconds on Normal rounds down and announces both warnings', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({
        ...goodSave(), timer: 75, timerMode: 'extra', bestTimerMode: 'extra',
      });
      continueGame();
      expect(gameState.timer).toBe(37);
      expect(dom.timerDisplay.textContent).toBe('Time: 37s');

      // The live region updates 50 ms after each warning.
      jest.advanceTimersByTime(7050);
      expect(dom.srAnnouncer.textContent).toBe('30 seconds left');
      jest.advanceTimersByTime(20000);
      expect(dom.srAnnouncer.textContent).toBe('10 seconds left');
    });

    test('selecting No timer then Normal before Continue records a Normal game', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({
        ...goodSave(), lives: 1, timer: 1, timerMode: 'normal', bestTimerMode: 'normal',
      });
      storageMock.saveHighScore.mockReturnValueOnce({ saved: true });
      setTimerMode('off');
      setTimerMode('normal');
      continueGame();
      jest.advanceTimersByTime(1000);

      expect(storageMock.addLeaderboardEntry).toHaveBeenCalledWith(
        expect.objectContaining({ timerMode: 'normal' })
      );
    });

    test.each([5, 0])('rounding the last Extra second down does not refill the clock with %i moves left', movesLeft => {
      storageMock.loadGameProgress.mockReturnValueOnce({
        ...goodSave(), movesLeft, timer: 1, timerMode: 'extra',
      });
      continueGame();
      expect(gameState.timer).toBe(0);
      expect(gameState.lives).toBe(1);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(false);
      expect(levelOutcomesMock.handleLevelLose.mock.calls[0][3]).toEqual({ reason: 'time' });
    });

    test('Home then Continue after a loss restarts the level with one life less', async () => {
      const { saveLevelStart, loadGameProgress } = jest.requireActual('../src/storage.js');
      storageMock.saveLevelStart.mockImplementation(saveLevelStart);
      storageMock.loadGameProgress.mockImplementation(loadGameProgress);
      try {
        startLevel(2);
        await expectTimeout(mockLevels[1].timer, INITIAL_LIVES);

        goHome();
        expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);
        continueGame();

        expect(gameState.level).toBe(2);
        expect(gameState.lives).toBe(INITIAL_LIVES - 1);
        expect(gameState.movesLeft).toBe(mockLevels[1].moves);
        expect(gameState.timer).toBe(mockLevels[1].timer);
        expect(gameState.levelComplete).toBe(false);
      } finally {
        storageMock.saveLevelStart.mockReset();
        storageMock.loadGameProgress.mockReset();
        localStorage.clear();
      }
    });

    test('loses a life and opens Level Failed when time runs out after Keep this game', async () => {
      startGame();
      jest.advanceTimersByTime(1000);
      const secondsLeft = mockLevels[0].timer - 1;
      expect(gameState.timer).toBe(secondsLeft);

      openOtherTabWarning();
      jest.advanceTimersByTime(secondsLeft * 1000);
      expect(gameState.timer).toBe(secondsLeft);
      expect(gameState.lives).toBe(INITIAL_LIVES);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);

      useThisTab();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      await expectTimeout(secondsLeft, INITIAL_LIVES);
    });

    test.each([
      ['starting a level', () => startLevel(1), INITIAL_LIVES, 0],
      ['continuing a saved game', continueFromSave, goodSave().lives, goodSave().timer],
      ['choosing Keep this game', () => {
        startGame();
        openOtherTabWarning();
        useThisTab();
        expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      }, INITIAL_LIVES, 0],
    ])('with No timer, %s does not start a countdown', (_scenario, enterLevel, lives, expectedTimer) => {
      setTimerMode('off');
      enterLevel();
      jest.advanceTimersByTime(mockLevels[1].timer * 1000);

      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(gameState.timerInterval).toBeNull();
      // Continuing keeps the saved clock; a new level starts without one.
      expect(gameState.timer).toBe(expectedTimer);
      expect(gameState.timerActive).toBe(true); // the player can still move
      expect(dom.timerDisplay.classList.contains('hidden')).toBe(true);
      expect(gameState.lives).toBe(lives);
      expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);
    });
  });

  test.each(Object.keys(TIMER_MODES))('continueGame reopens the Keep Going dialog for a zero-move save in timer mode %s', timerMode => {
    gameState.timerMode = timerMode;
    storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), movesLeft: 0 });

    continueGame();

    expect(gameState.level).toBe(2);
    expect(gameState.lives).toBe(2);
    expect(gameState.score).toBe(40);
    expect(gameState.totalScore).toBe(100);
    expect(gameState.movesLeft).toBe(0);
    // The Keep Going dialog reopens with the timer paused instead of
    // resuming play at 0 moves.
    expect(gameState.timerActive).toBe(false);
    // The saved Normal clock (20s) is scaled to the current setting. No timer
    // keeps it in Normal units so switching back later does not reset it.
    expect(gameState.timer).toBe(timerMode === 'off'
      ? 20
      : 20 * TIMER_MODES[timerMode].factor);
    // loadObjectives sets the config count, then saved objectives overwrite it to 1
    expect(gameState.objectivesLeft.beta).toBe(1);
    // Board is restored from saved state; generateGameBoard is not called
    expect(boardMock.generateGameBoard).not.toHaveBeenCalled();
    expect(dom.gameBoard.children.length).toBeGreaterThan(0);
    expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
  });

  test.each([
    ['lives is missing', (s) => { delete s.lives; }],
    ['lives is a string', (s) => { s.lives = '5'; }],
    ['lives is too high', (s) => { s.lives = INITIAL_LIVES + 1; }],
    ['level is 99', (s) => { s.level = 99; }],
    ['movesLeft is negative', (s) => { s.movesLeft = -1; }],
    ['timer is not a number', (s) => { s.timer = NaN; }],
    ['objectives do not match the level', (s) => { s.objectivesLeft = { alpha: 1 }; }],
    ['objectives are missing', (s) => { delete s.objectivesLeft; }],
    ])('continueGame starts a new game and says so when %s', (_name, damage) => {
    const save = goodSave();
    damage(save);
    storageMock.loadGameProgress.mockReturnValue(save);
    storageMock.clearGameProgress.mockReturnValue(true);
    continueGame();
    expect(gameState.level).toBe(1);
    expect(gameState.lives).toBe(INITIAL_LIVES);
    expect(storageMock.clearGameProgress).toHaveBeenCalled();
    // 👇 paste the two lines HERE
    expect(dom.saveFailedNotice.textContent).toBe("Your saved game couldn't be loaded, so a new game was started.");
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
  });

  test('startGame shows the notice when clearing saved progress fails', () => {
    storageMock.loadGameProgress.mockReturnValue({ level: 1 });
    storageMock.clearGameProgress.mockReturnValue(false);

    startGame();

    expect(storageMock.clearGameProgress).toHaveBeenCalledTimes(1);
    expect(dom.saveFailedNotice.textContent).toBe("Couldn't save your progress. Your browser may be blocking storage.");
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
  });

  test('continueGame keeps the clear-failed notice when a damaged save cannot be removed', () => {
    storageMock.loadGameProgress.mockReturnValue({ ...goodSave(), lives: 99 });
    storageMock.clearGameProgress.mockReturnValue(false);

    continueGame();

    expect(gameState.level).toBe(1);
    expect(dom.saveFailedNotice.textContent).toBe("Couldn't save your progress. Your browser may be blocking storage.");
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
  });

  test('startGame does not show the notice when there is no saved progress to clear', () => {
    storageMock.loadGameProgress.mockReturnValue(null);
    storageMock.clearGameProgress.mockReturnValue(false);

    startGame();

    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(true);
  });

  test('continueGame restores a fresh zero-move save without repair when keepGoingUsed is not set', () => {
    storageMock.loadGameProgress.mockReturnValue({ ...goodSave(), movesLeft: 0 });

    continueGame();

    expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
    // When keepGoingUsed is not set, the zero-move save is restored fresh
    // without the repair path, so no save-failed notice is shown.
    expect(dom.saveFailedNotice.textContent).toBe('');
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(true);
  });

  test('continueGame reopens the Keep Going dialog for a zero-move save when the tab was closed mid-dialog', () => {
    const modal = document.createElement('div');
    modal.id = 'keepGoingModal';
    modal.classList.add('hidden');
    const keepBtn = document.createElement('button');
    keepBtn.id = 'keepGoingKeepBtn';
    modal.appendChild(keepBtn);
    document.body.appendChild(modal);
    dom.keepGoingModal = modal;
    dom.keepGoingKeepBtn = keepBtn;
    // A level screen in the document, so a focus change would be visible.
    document.body.appendChild(dom.levelDisplay);
    try {
      gameState.timerMode = 'off';
      storageMock.loadGameProgress.mockReturnValue({ ...goodSave(), movesLeft: 0 });

      continueGame();

      expect(gameState.movesLeft).toBe(0);
      expect(modal.classList.contains('hidden')).toBe(false);
      // The reopened dialog owns the focus: continueGame() must not move it to
      // the level screen, or keyboard and screen-reader users leave the window.
      expect(document.activeElement).toBe(keepBtn);
      // The save was taken with the dialog open, so the timer counts as running
      // behind it; without this Keep Going leaves every swap rejected.
      expect(gameState.modalWasRunning).toBe(true);
      expect(gameState.timerActive).toBe(false);

      // The player chooses Keep Going, the way src/script.js handles the click:
      // +5 moves, then resume with the state recorded when the dialog reopened.
      gameState.movesLeft += 5;
      gameState.keepGoingUsed = true;
      modal.classList.add('hidden');
      const wasRunning = gameState.modalWasRunning;
      gameState.modalWasRunning = false;
      timerMock.resumeTimerAfterModal(gameState, wasRunning, jest.fn());

      // Swaps are playable again: trySwap() rejects a move unless timerActive
      // is true and moves remain, and No timer levels rely on the same flag.
      expect(gameState.timerActive).toBe(true);
      expect(gameState.movesLeft).toBe(5);
    } finally {
      modal.remove();
      dom.levelDisplay.remove();
    }
  });

  // Keep Going after the timer setting changed since a No timer save (#525):
  // the player chooses it, the way src/script.js handles the click.
  const chooseKeepGoing = () => {
    gameState.movesLeft += 5;
    gameState.keepGoingUsed = true;
    const wasRunning = gameState.modalWasRunning;
    gameState.modalWasRunning = false;
    const restart = jest.fn();
    timerMock.resumeTimerAfterModal(gameState, wasRunning, restart);
    return restart;
  };

  test.each(['normal', 'extra'])('Keep Going on a No timer save continued with timer %s gives the level its full time', timerMode => {
    gameState.timerMode = timerMode;
    storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), movesLeft: 0, timer: 0 });

    continueGame();

    const fullTime = mockLevels[1].timer * TIMER_MODES[timerMode].factor;
    expect(gameState.timer).toBe(fullTime);
    expect(dom.timerDisplay.textContent).toBe(`Time: ${fullTime}s`);

    const restart = chooseKeepGoing();
    // The countdown restarts from the full time, not from 0s, so the level is
    // not lost on its first tick.
    expect(restart).toHaveBeenCalled();
    expect(gameState.timerActive).toBe(true);
    expect(gameState.timer).toBe(fullTime);
    expect(gameState.movesLeft).toBe(5);
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
  });

  test('Keep Going on a Normal save with time left keeps the saved time', () => {
    gameState.timerMode = 'normal';
    storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), movesLeft: 0, timer: 20 });

    continueGame();
    expect(gameState.timer).toBe(20);

    chooseKeepGoing();
    expect(gameState.timer).toBe(20);
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
  });

  describe('continueGame when every objective is done', () => {
    // Closed just after the winning move: it was saved, but its win was not.
    const wonSave = (overrides = {}) => ({
      level: 1,
      lives: 2,
      score: 40,
      totalScore: 100,
      movesLeft: 5,
      timer: 20,
      objectivesLeft: { alpha: 0 },
      boardState: validBoard(),
      ...overrides,
    });
    const isOpen = (dialog) => !dialog.classList.contains('hidden');

    beforeEach(() => {
      jest.useFakeTimers();
      const actual = jest.requireActual('../src/levelOutcomes.js');
      levelOutcomesMock.handleLevelWin.mockImplementation(actual.handleLevelWin);
      levelOutcomesMock.handleLevelLose.mockImplementation(actual.handleLevelLose);
      storageMock.saveHighScore.mockReturnValue({ saved: true });
      storageMock.saveHighestLevel.mockReturnValue({ saved: true });
      storageMock.clearGameProgress.mockReturnValue(true);
      document.body.append(dom.levelDisplay);
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
      levelOutcomesMock.handleLevelWin.mockReset();
      levelOutcomesMock.handleLevelLose.mockReset();
      storageMock.saveHighScore.mockReset();
      storageMock.saveHighestLevel.mockReset();
      storageMock.clearGameProgress.mockReset();
      storageMock.loadGameProgress.mockReturnValue(null);
      jest.requireActual('../src/levelOutcomes.js').resetFinishedGameRecorded();
      jest.requireActual('../src/achievements.js').resetAchievementsProgress();
      dom.levelDisplay.remove();
      document.querySelectorAll('.win-celebration, #achievementToasts').forEach((node) => node.remove());
    });

    test.each([
      ['with moves left', {}],
      ['on the last move', { movesLeft: 0, keepGoingUsed: false }],
      ['on the last move after Keep Going', { movesLeft: 0, keepGoingUsed: true }],
      ['with the clock at 0', { timer: 0 }],
      // Extra time gives twice as long, so this second rounds down to 0 on Normal.
      ['with less than a second left', { timer: 1, timerMode: 'extra' }, 0],
    ])('counts a win %s', (_name, overrides, secondsLeft = overrides.timer ?? 20) => {
      gameState.medals = { gold: 0, silver: 0, bronze: 0 };
      const save = wonSave(overrides);
      const bonus = save.movesLeft * MOVE_BONUS + secondsLeft * TIME_BONUS;
      const earnedGold = save.movesLeft > 0;
      const expectedLives = earnedGold ? save.lives + 1 : save.lives;
      const expectedMedals = earnedGold
        ? { gold: 1, silver: 0, bronze: 0 }
        : { gold: 0, silver: 0, bronze: 1 };
      storageMock.loadGameProgress.mockReturnValue(save);

      continueGame();

      expect(isOpen(dom.nextLevelModal)).toBe(true);
      expect(isOpen(dom.keepGoingModal)).toBe(false);
      expect(isOpen(dom.restartLevelModal)).toBe(false);
      expect(gameState.lives).toBe(expectedLives);
      expect(gameState.score).toBe(40 + bonus);
      expect(storageMock.saveLevelStart.mock.calls).toEqual([[{
        level: 2,
        lives: expectedLives,
        totalScore: 100 + bonus,
        timerMode: 'normal',
        keepGoingUsed: false,
        bestScoreAtStart: expect.any(Number),
        medals: expectedMedals,
      }]]);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      // The focus stays out of the level behind the dialog.
      expect(document.activeElement).not.toBe(dom.levelDisplay);
    });

    test('shows Congratulations on the last level', () => {
      storageMock.loadGameProgress.mockReturnValue(
        wonSave({ level: mockLevels.length, objectivesLeft: { beta: 0 } })
      );

      continueGame();

      expect(isOpen(dom.congratsModal)).toBe(true);
      expect(isOpen(dom.nextLevelModal)).toBe(false);
      expect(storageMock.clearGameProgress).toHaveBeenCalledTimes(1);
      expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
    });

    test('continues as usual with one objective left', () => {
      storageMock.loadGameProgress.mockReturnValue(wonSave({ objectivesLeft: { alpha: 1 } }));

      continueGame();

      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(isOpen(dom.nextLevelModal)).toBe(false);
      expect(gameState.objectivesLeft.alpha).toBe(1);
      expect(gameState.movesLeft).toBe(5);
      expect(timerMock.startTimer).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(dom.levelDisplay);
    });
  });

  test.each([
    ['the wrong size', [['🎻', '🎹'], ['🎷', '🎺']]],
    ['an unknown symbol', (() => { const b = validBoard(); b[3][3] = 'X'; return b; })()],
    ['not an array', 'nope'],
  ])('continueGame keeps the progress and makes a fresh board when the board is %s', (_name, board) => {
    const save = goodSave();
    save.boardState = board;
    storageMock.loadGameProgress.mockReturnValueOnce(save);
    continueGame();
    expect(gameState.level).toBe(2);
    expect(gameState.lives).toBe(2);
    expect(gameState.totalScore).toBe(100);
    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(boardMock.generateGameBoard).toHaveBeenCalled();
  });

  test('continueGame recreates the board from saved cell content instead of generating a new one', () => {
    storageMock.loadGameProgress.mockReturnValueOnce({
      level: 1,
      lives: 3,
      score: 10,
      totalScore: 10,
      movesLeft: 8,
      timer: 0,
      objectivesLeft: { alpha: 2 },
      boardState: validBoard('🎻'),
    });
    continueGame();
    expect(boardMock.generateGameBoard).not.toHaveBeenCalled();
    expect(dom.gameBoard.children.length).toBe(BOARD_SIZE * BOARD_SIZE);
    expect(dom.gameBoard.children[0].textContent).toBe('🎻');
  });

  test('continueGame restores special properties on saved tile objects', () => {
    const boardState = validBoard('🎻').map(row => row.map(symbol => ({ symbol, special: null })));
    boardState[0][0] = { symbol: '🎹', special: 'row-clear' };
    boardState[1][2] = { symbol: '🎺', special: 'color-bomb' };

    storageMock.loadGameProgress.mockReturnValueOnce({
      level: 1,
      lives: 3,
      score: 10,
      totalScore: 10,
      movesLeft: 8,
      timer: 20,
      objectivesLeft: { alpha: 2 },
      boardState,
    });
    continueGame();
    expect(dom.gameBoard.children[0].textContent).toBe('🎹');
    expect(dom.gameBoard.children[0].dataset.special).toBe('row-clear');
    expect(dom.gameBoard.children[BOARD_SIZE + 2].textContent).toBe('🎺');
    expect(dom.gameBoard.children[BOARD_SIZE + 2].dataset.special).toBe('color-bomb');
  });

  test('continueGame rejects a saved empty cell that carries a special', () => {
    const boardState = validBoard('🎻').map(row => row.map(symbol => ({ symbol, special: null })));
    boardState[0][0] = { symbol: '', special: 'row-clear' };

    storageMock.loadGameProgress.mockReturnValueOnce({
      level: 1,
      lives: 3,
      score: 10,
      totalScore: 10,
      movesLeft: 8,
      timer: 20,
      objectivesLeft: { alpha: 2 },
      boardState,
    });
    continueGame();
    expect(boardMock.generateGameBoard).toHaveBeenCalled();
    expect(dom.gameBoard.querySelectorAll('[data-special]')).toHaveLength(0);
  });

  test.each([
    ['a blank string tile', ''],
    ['a blank tile object', { symbol: '', special: null }],
  ])('continueGame makes a fresh board when a saved board contains %s', (_name, blankCell) => {
    const boardState = validBoard('🎻');
    boardState[2][3] = blankCell;

    storageMock.loadGameProgress.mockReturnValueOnce({
      ...goodSave(),
      boardState,
    });
    continueGame();

    expect(gameState.level).toBe(2);
    expect(gameState.lives).toBe(2);
    expect(gameState.totalScore).toBe(100);
    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(boardMock.generateGameBoard).toHaveBeenCalled();
  });

  test('restartLevel hides modals and restarts the current level', () => {
    gameState.level = 2;
    dom.gameOverModal.classList.remove('hidden');
    restartLevel();
    expect(dom.gameOverModal.classList.contains('hidden')).toBe(true);
    expect(dom.restartLevelModal.classList.contains('hidden')).toBe(true);
    expect(gameState.level).toBe(2);
    expect(gameState.movesLeft).toBe(mockLevels[1].moves);
  });

  test('nextLevel advances without saving the result again, which handleLevelWin owns', () => {
    gameState.level = 1;
    // totalScore is kept live in sync with score during play (see
    // boardController.js), so by the time nextLevel() runs it already
    // reflects the level just completed — nextLevel() must not add score again.
    gameState.score = 50;
    gameState.totalScore = 50;
    dom.nextLevelModal.classList.remove('hidden');
    nextLevel();
    expect(gameState.totalScore).toBe(50);
    expect(storageMock.saveHighestLevel).not.toHaveBeenCalled();
    expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    expect(gameState.level).toBe(2);
    expect(dom.nextLevelModal.classList.contains('hidden')).toBe(true);
    expect(storageMock.saveHighScore).not.toHaveBeenCalled();
  });

  test('nextLevel does nothing on the final level, which handleLevelWin owns', () => {
    gameState.level = mockLevels.length;
    gameState.score = 30;
    gameState.totalScore = 70;
    dom.nextLevelModal.classList.remove('hidden');
    nextLevel();
    // The end-of-game flow lives in handleLevelWin(): nextLevel() must not
    // save the high score, clear progress or show the congratulations modal.
    expect(gameState.level).toBe(mockLevels.length);
    expect(gameState.totalScore).toBe(70);
    expect(storageMock.saveHighScore).not.toHaveBeenCalled();
    expect(storageMock.saveHighestLevel).not.toHaveBeenCalled();
    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(dom.congratsModal.classList.contains('hidden')).toBe(true);
    expect(dom.nextLevelModal.classList.contains('hidden')).toBe(false);
  });

  describe('keep-going is once per level, not once per game', () => {
    test('startGame clears a used keep-going flag for the new game', () => {
      gameState.keepGoingUsed = true;
      startGame();
      expect(gameState.keepGoingUsed).toBe(false);
    });

    test('nextLevel clears the flag so the next level gets its own offer', () => {
      gameState.level = 1;
      gameState.keepGoingUsed = true;
      nextLevel();
      expect(gameState.level).toBe(2);
      expect(gameState.keepGoingUsed).toBe(false);
    });

    test('restartLevel keeps the flag: a retry does not get a fresh offer', () => {
      gameState.level = 2;
      gameState.keepGoingUsed = true;
      restartLevel();
      expect(gameState.keepGoingUsed).toBe(true);
    });

    test('continueGame restores the flag from the save', () => {
      gameState.keepGoingUsed = false;
      storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), keepGoingUsed: true });
      continueGame();
      expect(gameState.keepGoingUsed).toBe(true);
    });

    test('continueGame clears the flag when the save never used it', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), keepGoingUsed: false });
      continueGame();
      expect(gameState.keepGoingUsed).toBe(false);
    });

    test('the zero-move repair re-saves the used flag so a reload cannot renew the offer', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), movesLeft: 0, keepGoingUsed: true, bestScoreAtStart: 900 });
      continueGame();
      expect(storageMock.saveLevelStart).toHaveBeenCalledWith({
        level: goodSave().level,
        lives: goodSave().lives,
        totalScore: expect.any(Number),
        timerMode: gameState.timerMode,
        keepGoingUsed: true,
        bestScoreAtStart: 900,
      });
    });

    test('continueGame passes the saved best-score baseline to restoreBestScoreAtStart', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({ ...goodSave(), bestScoreAtStart: 900 });
      continueGame();
      expect(levelOutcomesMock.restoreBestScoreAtStart).toHaveBeenCalledWith(900);
    });

    test('continueGame restores a null baseline for an old save without the field', () => {
      // goodSave() carries no bestScoreAtStart, as saves from before the
      // baseline was stored did not either. restoreBestScoreAtStart turns
      // the missing field into null, so the game falls back as before.
      storageMock.loadGameProgress.mockReturnValueOnce(goodSave());
      continueGame();
      expect(levelOutcomesMock.restoreBestScoreAtStart).toHaveBeenCalledWith(undefined);
    });
  });

  test('autoSaveProgress saves while a level is in progress', () => {
    gameState.level = 1;
    gameState.levelComplete = false;
    autoSaveProgress();
    expect(storageMock.saveGameProgress).toHaveBeenCalled();
  });

  test('autoSaveProgress does not save once the level is complete', () => {
    gameState.level = 1;
    gameState.levelComplete = true;
    autoSaveProgress();
    expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
  });

  test('autoSaveProgress does not save at the menu (level 0)', () => {
    gameState.level = 0;
    gameState.levelComplete = false;
    autoSaveProgress();
    expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
  });

  test('autoSaveProgress saves the board that is on screen', () => {
    gameState.level = 1;
    gameState.levelComplete = false;
    const symbols = [SYMBOLS[0], SYMBOLS[1]];
    const expected = [];
    for (let i = 0; i < BOARD_SIZE; i++) {
      expected[i] = [];
      for (let j = 0; j < BOARD_SIZE; j++) {
        const symbol = symbols[(i + j) % symbols.length];
        const special = i === 0 && j === 0 ? 'row-clear' : null;
        expected[i][j] = { symbol, special };
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.textContent = symbol;
        if (special) {cell.dataset.special = special;}
        dom.gameBoard.appendChild(cell);
      }
    }
    storageMock.saveGameProgress.mockReturnValueOnce(true);

    autoSaveProgress();

    expect(storageMock.saveGameProgress).toHaveBeenCalledWith(gameState, expected);
  });

  test('autoSaveProgress shows the save-failed notice when the save fails', () => {
    gameState.level = 1;
    gameState.levelComplete = false;
    storageMock.saveGameProgress.mockReturnValueOnce(false);

    autoSaveProgress();

    expect(dom.saveFailedNotice.textContent).toBe("Couldn't save your progress. Your browser may be blocking storage.");
    expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
  });

  describe('timer display is set as soon as a level starts', () => {
    test('startLevel shows the full level time before the first tick, with no low-time style', () => {
      startLevel(1);
      expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[0].timer}s`);
      expect(dom.timerDisplay.classList.contains('low-time')).toBe(false);
    });

    test('a new level clears a stale low-time display left by the previous level', () => {
      dom.timerDisplay.textContent = 'Time: 6s';
      dom.timerDisplay.classList.add('low-time');
      startLevel(2);
      expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[1].timer}s`);
      expect(dom.timerDisplay.classList.contains('low-time')).toBe(false);
    });

    test('continueGame shows the restored timer immediately', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({
        level: 1, lives: 3, score: 0, totalScore: 0, movesLeft: 8, timer: 15,
        objectivesLeft: { alpha: 2 }, boardState: [],
      });
      continueGame();
      expect(dom.timerDisplay.textContent).toBe('Time: 15s');
      expect(dom.timerDisplay.classList.contains('low-time')).toBe(false);
    });

    test('continueGame shows the full time when a saved no-timer level is resumed with the timer on', () => {
      storageMock.loadGameProgress.mockReturnValueOnce({
        level: 1, lives: 3, score: 0, totalScore: 0, movesLeft: 8, timer: 0,
        objectivesLeft: { alpha: 2 }, boardState: [],
      });
      continueGame();
      expect(gameState.timer).toBe(mockLevels[0].timer);
      expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[0].timer}s`);
    });
  });

  describe('saved game changed in another tab', () => {
    test('on the home screen it refreshes the menu and shows no modal', () => {
      storageMock.loadGameProgress.mockReturnValue({ level: 1 });
      handleSavedGameChangedElsewhere();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(dom.continueBtn.classList.contains('hidden')).toBe(false);
      storageMock.loadGameProgress.mockReturnValue(null);
    });

    test('during a level it stops the timer and opens the modal', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      gameState.timerActive = true;
      handleSavedGameChangedElsewhere();
      expect(timerMock.stopTimer).toHaveBeenCalled();
      expect(gameState.timerActive).toBe(false);
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(false);
    });

    test('Use this tab saves this tab game and resumes the timer', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      gameState.timerActive = true;
      handleSavedGameChangedElsewhere();
      useThisTab();
      expect(storageMock.saveGameProgress).toHaveBeenCalled();
      expect(timerMock.startTimer).toHaveBeenCalled();
      expect(gameState.timerActive).toBe(true);
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
    });

    test('with the Home window open, an other-tab change keeps the timer paused until the window closes', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      // pauseTimerForModal() set timerActive to false while the Home window is open.
      gameState.timerActive = false;
      gameState.modalTimerPaused = true;
      handleSavedGameChangedElsewhere();
      expect(timerMock.stopTimer).toHaveBeenCalled();
      useThisTab();
      expect(storageMock.saveGameProgress).toHaveBeenCalled();
      expect(gameState.timerActive).toBe(true);
      // The Home window is still open: the countdown must not run yet.
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
    });

    test('Go home keeps the other tab save and shows the menu', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      handleSavedGameChangedElsewhere();
      leaveForOtherTab();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
    });

    test('leaving for the other tab invalidates the session so an in-flight swap cannot auto-save over its save', () => {
      const sessionId = gameState.sessionId;

      leaveForOtherTab();

      // Same invalidation goHome()/endZenSession() do: a trySwap still
      // awaiting animation captured the old id and must abort when it
      // resumes, rather than auto-saving this tab's game over the other
      // tab's save that leaveForOtherTab exists to keep.
      expect(gameState.sessionId).toBe(sessionId + 1);
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('with a save in another tab it offers to keep either game', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      storageMock.loadGameProgress.mockReturnValue({ level: 1 });

      handleSavedGameChangedElsewhere();

      expect(dom.otherTabMessage.textContent).toBe(
        'Your game was saved in another tab. Which game do you want to keep?'
      );
      expect(dom.otherTabGoHomeBtn.classList.contains('hidden')).toBe(false);
      expect(dom.otherTabUseThisBtn.textContent).toBe('Keep this game');
      storageMock.loadGameProgress.mockReturnValue(null);
    });

    test('when the other tab deleted the save it offers to keep playing this game', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      storageMock.loadGameProgress.mockReturnValue(null);

      handleSavedGameChangedElsewhere();

      expect(dom.otherTabMessage.textContent).toBe(
        'Your game in another tab has ended. Keep playing this one?'
      );
      expect(dom.otherTabGoHomeBtn.classList.contains('hidden')).toBe(true);
      expect(dom.otherTabUseThisBtn.textContent).toBe('Keep playing');

      useThisTab();
      expect(storageMock.saveGameProgress).toHaveBeenCalled();
    });

    test('announces the same message it displays', () => {
      const announcer = dom.srAnnouncer
      document.body.appendChild(announcer);
      jest.useFakeTimers();
      try {
        dom.gameBoardContainer.classList.remove('hidden');

        storageMock.loadGameProgress.mockReturnValue({ level: 1 });
        handleSavedGameChangedElsewhere();
        jest.runAllTimers();
        expect(announcer.textContent).toBe(
          'Your game was saved in another tab. Which game do you want to keep?'
        );

        dom.otherTabModal.classList.add('hidden');
        storageMock.loadGameProgress.mockReturnValue(null);
        handleSavedGameChangedElsewhere();
        jest.runAllTimers();
        expect(announcer.textContent).toBe(
          'Your game in another tab has ended. Keep playing this one?'
        );
      } finally {
        jest.useRealTimers();
        announcer.remove();
        storageMock.loadGameProgress.mockReturnValue(null);
      }
    });

    test('updates the open modal when the other tab then deletes its save, without restarting the timer', () => {
      jest.useFakeTimers();
      try {
        dom.gameBoardContainer.classList.remove('hidden');
        gameState.timerActive = true;
        storageMock.loadGameProgress.mockReturnValue({ level: 1 });
        handleSavedGameChangedElsewhere();
        expect(dom.otherTabGoHomeBtn.classList.contains('hidden')).toBe(false);
        timerMock.stopTimer.mockClear();
        timerMock.startTimer.mockClear();

        storageMock.loadGameProgress.mockReturnValue(null);
        handleSavedGameChangedElsewhere();

        expect(dom.otherTabMessage.textContent).toBe(
          'Your game in another tab has ended. Keep playing this one?'
        );
        expect(dom.otherTabGoHomeBtn.classList.contains('hidden')).toBe(true);
        expect(dom.otherTabUseThisBtn.textContent).toBe('Keep playing');
        expect(timerMock.startTimer).not.toHaveBeenCalled();
        expect(timerMock.stopTimer).not.toHaveBeenCalled();

        // timerWasActive was kept from the first event, so the timer resumes
        useThisTab();
        expect(gameState.timerActive).toBe(true);
        expect(timerMock.startTimer).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
        storageMock.loadGameProgress.mockReturnValue(null);
      }
    });

    test('moves focus to Keep playing when the focused button disappears', () => {
      dom.otherTabUseThisBtn = document.createElement('button');
      dom.otherTabGoHomeBtn = document.createElement('button');
      dom.otherTabModal.append(dom.otherTabMessage, dom.otherTabUseThisBtn, dom.otherTabGoHomeBtn);
      document.body.append(dom.otherTabModal);
      try {
        dom.gameBoardContainer.classList.remove('hidden');
        storageMock.loadGameProgress.mockReturnValue({ level: 1 });
        handleSavedGameChangedElsewhere();
        dom.otherTabGoHomeBtn.focus();

        // The other tab saves again: both buttons stay, so focus stays too.
        handleSavedGameChangedElsewhere();
        expect(document.activeElement).toBe(dom.otherTabGoHomeBtn);

        storageMock.loadGameProgress.mockReturnValue(null);
        handleSavedGameChangedElsewhere();
        expect(dom.otherTabGoHomeBtn.classList.contains('hidden')).toBe(true);
        expect(document.activeElement).toBe(dom.otherTabUseThisBtn);
        expect(dom.otherTabUseThisBtn.textContent).toBe('Keep playing');
      } finally {
        dom.otherTabModal.remove();
        storageMock.loadGameProgress.mockReturnValue(null);
      }
    });

    test('Use this tab after a win re-saves the next level with its baseline in the same write', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = { level: 2, lives: 3, totalScore: 940, keepGoingUsed: false, bestScoreAtStart: 900 };
      useThisTab();
      expect(storageMock.saveLevelStart).toHaveBeenCalledWith({
        level: 2, lives: 3, totalScore: 940, timerMode: gameState.timerMode, keepGoingUsed: false, bestScoreAtStart: 900
      });
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('Use this tab after a loss re-saves the retry with its baseline in the same write', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = { level: 1, lives: 2, totalScore: 500, keepGoingUsed: false, bestScoreAtStart: 900 };
      useThisTab();
      expect(storageMock.saveLevelStart).toHaveBeenCalledWith({
        level: 1, lives: 2, totalScore: 500, timerMode: gameState.timerMode, keepGoingUsed: false, bestScoreAtStart: 900
      });
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('Use this tab once the game has ended saves nothing', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = null;
      useThisTab();
      expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('Use this tab once the game has ended clears a save the other tab wrote', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = null;
      storageMock.loadGameProgress.mockReturnValue({ level: 3 });
      storageMock.clearGameProgress.mockReturnValue(true);
      useThisTab();
      expect(storageMock.clearGameProgress).toHaveBeenCalledTimes(1);
      expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(true);
    });

    test('Use this tab once the game has ended shows the notice when that save cannot be cleared', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = null;
      storageMock.loadGameProgress.mockReturnValue({ level: 3 });
      storageMock.clearGameProgress.mockReturnValue(false);
      useThisTab();
      expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
    });

    test('Use this tab shows the save-failure notice when re-saving fails', () => {
      gameState.levelComplete = true;
      gameState.levelEndSave = { level: 2, lives: 3, totalScore: 940 };
      storageMock.saveLevelStart.mockReturnValueOnce(false);
      useThisTab();
      expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
    });
  });

  describe('returning to the home screen', () => {
    afterEach(() => {
      // loadGameProgress is mocked per-test in this block; clear any
      // unconsumed mockReturnValueOnce so a failing assertion cannot
      // leak a save into the next test.
      storageMock.loadGameProgress.mockReset();
      storageMock.loadGameProgress.mockReturnValue(null);
    });

    test('showMenu reveals .home-bottom by removing menu-loading', () => {
      const homeBottom = el();
      homeBottom.classList.add('home-bottom', 'menu-loading');
      document.body.appendChild(homeBottom);
      try {
        showMenu();
        expect(homeBottom.classList.contains('menu-loading')).toBe(false);
      } finally {
        homeBottom.remove();
      }
    });

    test('showMenu displays the storage warning when storage is unavailable', () => {
      storageMock.canSave.mockReturnValue(false);

      showMenu();

      expect(dom.storageNotice.classList.contains('hidden')).toBe(false);
    });

    test('showMenu hides the storage warning when storage is available', () => {
      storageMock.canSave.mockReturnValue(true);

      showMenu();

      expect(dom.storageNotice.classList.contains('hidden')).toBe(true);
    });

    test.each([
      ['next level', 'nextLevelModal'],
      ['game over', 'gameOverModal'],
      ['congratulations', 'congratsModal'],
      ['return to home', 'confirmHomeModal'],
      ['leaderboard', 'leaderboardModal'],
      ['changed in another tab', 'otherTabModal'],
    ])('showMenu hides the %s dialog that is open', (_name, dialog) => {
      dom[dialog].classList.remove('hidden');
      showMenu();
      expect(dom[dialog].classList.contains('hidden')).toBe(true);
    });

    test('leaveForOtherTab with Level Complete open leaves no dialog open', () => {
      dom.gameBoardContainer.classList.remove('hidden');
      dom.nextLevelModal.classList.remove('hidden');
      handleSavedGameChangedElsewhere();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(false);

      leaveForOtherTab();

      [
        dom.nextLevelModal,
        dom.gameOverModal,
        dom.congratsModal,
        dom.confirmHomeModal,
        dom.otherTabModal,
      ].forEach(dialog => {
        expect(dialog.classList.contains('hidden')).toBe(true);
      });
    });

    test('win, then Home, then Continue starts the next level', () => {
      startGame();
      expect(gameState.level).toBe(1);

      // Simulate level 1 win: board locked, Level Complete modal open, next level saved
      gameState.levelComplete = true;
      dom.nextLevelModal.classList.remove('hidden');
      // showMenu() reads the save to decide whether to offer Continue, so the
      // mock value must survive that read; the afterEach in this block resets it.
      storageMock.loadGameProgress.mockReturnValue({
        level: 2,
        lives: INITIAL_LIVES,
        score: 0,
        totalScore: 100,
        movesLeft: mockLevels[1].moves,
        timer: mockLevels[1].timer,
        objectivesLeft: { beta: 3 },
        boardState: null,
      });

      showMenu();
      expect(dom.nextLevelModal.classList.contains('hidden')).toBe(true);

      continueGame();
      expect(gameState.level).toBe(2);
      expect(gameState.levelComplete).toBe(false);
    });
  });

  describe('zen mode', () => {
    test.each(['normal', 'extra', 'off'])('startZenMode starts an unlimited session and never starts the %s timer', (timerMode) => {
      gameState.timerMode = timerMode;
      gameState.level = 3;
      gameState.lives = 2;
      gameState.score = 800;
      gameState.totalScore = 1200;

      startZenMode();

      expect(gameState.mode).toBe('zen');
      expect(gameState.movesLeft).toBe(Infinity);
      expect(gameState.timer).toBe(0);
      expect(gameState.timerActive).toBe(true);
      expect(gameState.score).toBe(0);
      expect(gameState.matchCount).toBe(0);
      expect(gameState.longestCombo).toBe(0);
      // Level progress held in memory is not rewritten by Zen.
      expect(gameState.level).toBe(3);
      expect(gameState.lives).toBe(2);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(boardMock.generateGameBoard).toHaveBeenCalled();
      // Nothing is saved or cleared: a saved level game survives Zen intact.
      expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
      expect(storageMock.saveHighScore).not.toHaveBeenCalled();
    });

    test('startZenMode hides timer, moves, lives and objectives and shows score, matches and End session', () => {
      startZenMode();

      expect(dom.levelDisplay.textContent).toBe('Zen mode');
      expect(dom.timerDisplay.classList.contains('hidden')).toBe(true);
      expect(dom.movesDisplay.classList.contains('hidden')).toBe(true);
      expect(dom.livesDisplay.classList.contains('hidden')).toBe(true);
      expect(dom.objectiveCounters.classList.contains('hidden')).toBe(true);
      expect(dom.totalScoreDisplay.classList.contains('hidden')).toBe(true);
      expect(dom.scoreDisplay.classList.contains('hidden')).toBe(false);
      expect(dom.matchesDisplay.classList.contains('hidden')).toBe(false);
      expect(dom.matchesDisplay.textContent).toBe('Matches: 0');
      expect(dom.endZenSessionBtn.classList.contains('hidden')).toBe(false);
    });

    test('showGameUI in levels mode hides the Zen controls again', () => {
      gameState.mode = 'levels';
      showGameUI();

      expect(dom.matchesDisplay.classList.contains('hidden')).toBe(true);
      expect(dom.endZenSessionBtn.classList.contains('hidden')).toBe(true);
      expect(dom.movesDisplay.classList.contains('hidden')).toBe(false);
      expect(dom.livesDisplay.classList.contains('hidden')).toBe(false);
      expect(dom.objectiveCounters.classList.contains('hidden')).toBe(false);
    });

    test('autoSaveProgress does nothing in zen mode', () => {
      startZenMode();
      jest.clearAllMocks();

      autoSaveProgress();

      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('endZenSession shows score, matches and longest combo, and Keep playing resumes', () => {
      startZenMode();
      dom.zenSummaryModal.append(
        dom.zenSummaryScore, dom.zenSummaryMatches, dom.zenSummaryLongestCombo,
        dom.zenSummaryContinueBtn, dom.zenSummaryHomeBtn,
      );
      document.body.append(dom.zenSummaryModal, dom.endZenSessionBtn);
      try {
        Object.assign(gameState, { score: 1234, matchCount: 7, longestCombo: 3 });

        endZenSession();

        expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(false);
        expect(dom.zenSummaryScore.textContent).toBe('Score: 1,234');
        expect(dom.zenSummaryMatches.textContent).toBe('Matches: 7');
        expect(dom.zenSummaryLongestCombo.textContent).toBe('Longest combo: 3');
        expect(gameState.timerActive).toBe(false);
        expect(document.activeElement).toBe(dom.zenSummaryContinueBtn);
        expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
        expect(storageMock.saveHighScore).not.toHaveBeenCalled();

        hideZenSummary();

        expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);
        expect(gameState.mode).toBe('zen');
        expect(gameState.timerActive).toBe(true);
        expect(document.activeElement).toBe(dom.endZenSessionBtn);
      } finally {
        dom.zenSummaryModal.remove();
        dom.endZenSessionBtn.remove();
      }
    });

    test('endZenSession does nothing outside zen mode', () => {
      gameState.mode = 'levels';
      endZenSession();
      expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);
    });

    test('endZenSession while resolving waits, ignores a second press, and blocks taps until the summary closes', async () => {
      startZenMode();
      const cell = document.createElement('div');
      cell.classList.add('cell');
      dom.zenSummaryModal.append(
        dom.zenSummaryScore, dom.zenSummaryMatches, dom.zenSummaryLongestCombo,
        dom.zenSummaryContinueBtn, dom.zenSummaryHomeBtn,
      );
      document.body.append(dom.zenSummaryModal, dom.endZenSessionBtn);
      try {
        const zenSessionId = gameState.sessionId;
        gameState.isResolving = true;
        gameState.score = 10;
        gameState.matchCount = 1;

        endZenSession();
        expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);
        expect(gameState.sessionId).toBe(zenSessionId);
        expect(gameState.timerActive).toBe(false);
        expect(gameState.zenEndPending).toBe(true);

        endZenSession();
        expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);
        expect(gameState.sessionId).toBe(zenSessionId);

        await handleCellActivate({ currentTarget: cell }, gameState, setSelectedCell, jest.fn(), jest.fn());
        expect(cell.classList.contains('selected')).toBe(false);
        expect(gameState.selectedCell).toBeNull();

        gameState.score = 20;
        gameState.matchCount = 2;
        gameState.longestCombo = 2;
        gameState.isResolving = false;
        endZenSession();

        expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(false);
        expect(dom.zenSummaryScore.textContent).toBe('Score: 20');
        expect(dom.zenSummaryMatches.textContent).toBe('Matches: 2');
        expect(dom.zenSummaryLongestCombo.textContent).toBe('Longest combo: 2');
        expect(gameState.sessionId).toBe(zenSessionId + 1);
        expect(gameState.zenEndPending).toBe(false);

        await handleCellActivate({ currentTarget: cell }, gameState, setSelectedCell, jest.fn(), jest.fn());
        expect(cell.classList.contains('selected')).toBe(false);
        expect(gameState.selectedCell).toBeNull();

        hideZenSummary();
        await handleCellActivate({ currentTarget: cell }, gameState, setSelectedCell, jest.fn(), jest.fn());
        expect(cell.classList.contains('selected')).toBe(true);
      } finally {
        dom.zenSummaryModal.remove();
        dom.endZenSessionBtn.remove();
      }
    });

    test('going home or returning to the menu while waiting drops the pending zen end', () => {
      startZenMode();
      gameState.isResolving = true;
      endZenSession();
      expect(gameState.zenEndPending).toBe(true);
      expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);

      goHome();
      expect(gameState.zenEndPending).toBe(false);
      expect(gameState.mode).toBe('levels');
      expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);

      startZenMode();
      expect(gameState.zenEndPending).toBe(false);
      expect(gameState.timerActive).toBe(true);

      gameState.isResolving = true;
      endZenSession();
      expect(gameState.zenEndPending).toBe(true);

      showMenu();
      expect(gameState.zenEndPending).toBe(false);
    });

    test('goHome, showMenu and startLevel clear homePending', () => {
      gameState.homePending = true;
      goHome();
      expect(gameState.homePending).toBe(false);

      gameState.homePending = true;
      showMenu();
      expect(gameState.homePending).toBe(false);

      gameState.homePending = true;
      startLevel(1);
      expect(gameState.homePending).toBe(false);
    });

    test('ending the zen session and going home invalidate the session so an in-flight swap aborts', () => {
      startZenMode();
      const zenSessionId = gameState.sessionId;

      endZenSession();

      // An async swap captured the pre-end session id; bumping it makes
      // its continuation ignore the stale Zen result.
      expect(gameState.sessionId).toBe(zenSessionId + 1);

      goHome();

      expect(gameState.sessionId).toBe(zenSessionId + 2);
      expect(gameState.mode).toBe('levels');
    });

    test('going home from zen saves nothing and returns to levels mode at the menu', () => {
      startZenMode();
      jest.clearAllMocks();

      goHome();

      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.saveLevelStart).not.toHaveBeenCalled();
      expect(gameState.mode).toBe('levels');
      expect(dom.container.classList.contains('game-active')).toBe(false);
    });

    test('starting a level game after zen restores levels mode and the timer', () => {
      startZenMode();
      jest.clearAllMocks();

      startGame();

      expect(gameState.mode).toBe('levels');
      expect(gameState.level).toBe(1);
      expect(gameState.movesLeft).toBe(mockLevels[0].moves);
      expect(timerMock.startTimer).toHaveBeenCalled();
      expect(dom.endZenSessionBtn.classList.contains('hidden')).toBe(true);
      expect(dom.timerDisplay.classList.contains('hidden')).toBe(false);
    });

    test('restartLevel in zen mode starts a fresh zen session instead of a level', () => {
      startZenMode();
      gameState.score = 500;
      gameState.matchCount = 4;
      jest.clearAllMocks();

      restartLevel();

      expect(gameState.mode).toBe('zen');
      expect(gameState.score).toBe(0);
      expect(gameState.matchCount).toBe(0);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });

    test('endZenSession shows and announces Zen best, marking only a new best', () => {
      jest.useFakeTimers();
      try {
        startZenMode();
        gameState.score = 1240;
        storageMock.saveZenBestScore.mockReturnValueOnce({ isNewBest: true, saved: true });
        storageMock.getZenBestScore.mockReturnValueOnce(1240);

        endZenSession();
        jest.runAllTimers();

        expect(storageMock.saveZenBestScore).toHaveBeenCalledWith(1240);
        expect(dom.zenSummaryBest.textContent).toBe('Zen best: 1,240');
        expect(dom.zenSummaryNewBest.classList.contains('hidden')).toBe(false);
        expect(dom.srAnnouncer.textContent).toContain('New Zen best: 1,240!');
        expect(storageMock.saveHighScore).not.toHaveBeenCalled();
        expect(storageMock.addLeaderboardEntry).not.toHaveBeenCalled();

        gameState.score = 0;
        storageMock.saveZenBestScore.mockReturnValueOnce({ isNewBest: false, saved: true });
        storageMock.getZenBestScore.mockReturnValueOnce(1240);

        endZenSession();
        jest.runAllTimers();

        expect(dom.zenSummaryBest.textContent).toBe('Zen best: 1,240');
        expect(dom.zenSummaryNewBest.classList.contains('hidden')).toBe(true);
        expect(dom.srAnnouncer.textContent).toContain('Zen best 1,240.');
        expect(dom.srAnnouncer.textContent).not.toContain('New Zen best');
      } finally {
        jest.useRealTimers();
      }
    });

    test('endZenSession hides New Zen best and reports failure when saving fails', () => {
      startZenMode();
      gameState.score = 500;
      storageMock.saveZenBestScore.mockReturnValueOnce({ isNewBest: true, saved: false });
      storageMock.getZenBestScore.mockReturnValueOnce(0);

      endZenSession();

      expect(dom.zenSummaryBest.textContent).toBe('Zen best: 0');
      expect(dom.zenSummaryNewBest.classList.contains('hidden')).toBe(true);
      expect(dom.saveFailedNotice.classList.contains('hidden')).toBe(false);
    });

    test('going home from zen saves the best without opening the summary, going home from a level does not', () => {
      startZenMode();
      gameState.score = 300;
      goHome();
      expect(storageMock.saveZenBestScore).toHaveBeenCalledWith(300);
      expect(dom.zenSummaryModal.classList.contains('hidden')).toBe(true);

      storageMock.saveZenBestScore.mockClear();
      startLevel(1);
      gameState.score = 400;
      goHome();
      expect(storageMock.saveZenBestScore).not.toHaveBeenCalled();
    });

    test('a saved game changing in another tab does not interrupt zen mode', () => {
      startZenMode();
      dom.gameBoardContainer.classList.remove('hidden');

      handleSavedGameChangedElsewhere();

      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(gameState.mode).toBe('zen');
      expect(gameState.timerActive).toBe(true);
    });
  });

  describe('setTimerMode', () => {
    test.each(['unknown', 'toString'])('leaves gameState.timerMode unchanged and saves nothing for unknown mode %s', (mode) => {
      gameState.timerMode = 'normal';

      setTimerMode(mode);

      expect(gameState.timerMode).toBe('normal');
      expect(storageMock.saveTimerMode).not.toHaveBeenCalled();
    });

    test('sets gameState.timerMode to extra and calls saveTimerMode', () => {
      gameState.timerMode = 'normal';

      setTimerMode('extra');

      expect(gameState.timerMode).toBe('extra');
      expect(storageMock.saveTimerMode).toHaveBeenCalledTimes(1);
      expect(storageMock.saveTimerMode).toHaveBeenCalledWith('extra');
    });
  });

  describe('leaderboard dialog', () => {
    afterEach(() => {
      storageMock.getLeaderboard.mockReturnValue([]);
      document.body.replaceChildren();
    });

    test('showLeaderboard renders the entries as a table and focuses Close', () => {
      document.body.append(dom.leaderboardBtn, dom.leaderboardModal);
      dom.leaderboardModal.append(dom.closeLeaderboard);
      storageMock.getLeaderboard.mockReturnValue([
        { score: 5400, level: mockLevels.length, date: Date.UTC(2026, 11, 12, 12), timerMode: 'normal', completed: true },
        { score: 1240, level: 1, date: Date.UTC(2026, 11, 11, 12), timerMode: 'off' }
      ]);

      showLeaderboard();

      expect(dom.leaderboardModal.classList.contains('hidden')).toBe(false);
      expect(document.activeElement).toBe(dom.closeLeaderboard);
      const rows = dom.leaderboardBody.querySelectorAll('tr');
      expect(rows).toHaveLength(2);
      expect(rows[0].querySelector('th').textContent).toBe('1');
      expect(rows[0].textContent).toContain('5,400');
      expect(rows[0].textContent).toContain(`All ${mockLevels.length} levels`);
      expect(rows[0].textContent).toContain('Normal');
      expect(rows[1].querySelector('th').textContent).toBe('2');
      expect(rows[1].textContent).toContain('Level 1');
      expect(rows[1].textContent).toContain('No timer');
      expect(dom.leaderboardEmpty.classList.contains('hidden')).toBe(true);
      expect(dom.leaderboardTable.classList.contains('hidden')).toBe(false);
    });

    test.each([
      ['not completed', { score: 5400, level: mockLevels.length, date: Date.UTC(2026, 11, 12, 12), timerMode: 'normal', completed: false }],
      ['missing completed', { score: 5400, level: mockLevels.length, date: Date.UTC(2026, 11, 12, 12), timerMode: 'normal' }]
    ])('showLeaderboard shows the level number for a last-level entry that is %s', (_label, entry) => {
      storageMock.getLeaderboard.mockReturnValue([entry]);

      showLeaderboard();

      const rows = dom.leaderboardBody.querySelectorAll('tr');
      expect(rows).toHaveLength(1);
      expect(rows[0].textContent).toContain(`Level ${mockLevels.length}`);
      expect(rows[0].textContent).not.toContain(`All ${mockLevels.length} levels`);
    });

    test('showLeaderboard shows the empty message and hides the table when there are no entries', () => {
      storageMock.getLeaderboard.mockReturnValue([]);

      showLeaderboard();

      expect(dom.leaderboardBody.querySelectorAll('tr')).toHaveLength(0);
      expect(dom.leaderboardEmpty.classList.contains('hidden')).toBe(false);
      expect(dom.leaderboardTable.classList.contains('hidden')).toBe(true);
    });

    test('hideLeaderboard hides the dialog and returns focus to the Leaderboard button', () => {
      document.body.append(dom.leaderboardBtn, dom.leaderboardModal);
      dom.leaderboardModal.classList.remove('hidden');

      hideLeaderboard();

      expect(dom.leaderboardModal.classList.contains('hidden')).toBe(true);
      expect(document.activeElement).toBe(dom.leaderboardBtn);
    });

    test('Escape and showMenu({ moveFocus: false }) close Leaderboard and return focus to its button', () => {
      dom.leaderboardModal.appendChild(dom.closeLeaderboard);
      document.body.append(dom.leaderboardBtn, dom.leaderboardModal);
      dom.leaderboardBtn.focus();

      showLeaderboard();
      expect(document.activeElement).toBe(dom.closeLeaderboard);

      dom.leaderboardModal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(dom.leaderboardModal.classList.contains('hidden')).toBe(true);
      expect(document.activeElement).toBe(dom.leaderboardBtn);

      showLeaderboard();
      showMenu({ moveFocus: false });
      expect(dom.leaderboardModal.classList.contains('hidden')).toBe(true);
      expect(document.activeElement).toBe(dom.leaderboardBtn);
    });
  });

  test('does not consume moves, time, or lives while the tutorial is shown and populates level-1 preview HUD', () => {
    const uiMock = require('../src/ui.js');
    uiMock.updateMovesDisplay.mockClear();
    uiMock.updateObjectiveCounters.mockClear();
    storageMock.hasTutorialCompleted.mockReturnValueOnce(false);

    startGame();

    expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
    expect(timerMock.startTimer).not.toHaveBeenCalled();
    expect(gameState.timerActive).toBe(false);
    expect(gameState.movesLeft).toBe(0);
    expect(gameState.lives).toBe(INITIAL_LIVES);
    // HUD shows level-1 values while the tutorial is open so steps 2-3 are meaningful.
    expect(dom.levelDisplay.textContent).toBe('Level 1');
    expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[0].timer}s`);
    expect(uiMock.updateMovesDisplay).toHaveBeenCalledWith(dom.movesDisplay, mockLevels[0].moves);
    expect(uiMock.updateObjectiveCounters).toHaveBeenCalledWith(
      dom.objectiveCounters,
      mockLevels[0].objectives,
      { objectivesLeft: { alpha: 2 } }
    );

    // Escaping the tutorial starts level 1 with its full resources intact.
    const overlay = document.querySelector('.tutorial-overlay');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.querySelector('.tutorial-overlay')).toBeNull();
    expect(timerMock.startTimer).toHaveBeenCalledTimes(1);
    expect(gameState.movesLeft).toBe(mockLevels[0].moves);
    expect(gameState.timer).toBe(mockLevels[0].timer);
    expect(gameState.lives).toBe(INITIAL_LIVES);
  });

  test('the tutorial shows no timer when the setting is No timer', () => {
    gameState.timerMode = 'off';
    dom.timerDisplay.classList.remove('hidden');
    storageMock.hasTutorialCompleted.mockReturnValueOnce(false);
    try {
      startGame();
      expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
      expect(dom.levelDisplay.textContent).toBe('Level 1');
      expect(dom.timerDisplay.classList.contains('hidden')).toBe(true);
    } finally {
      hideTutorialOverlay();
    }
  });

  test('with storage blocked, only the first game shows the tutorial unless replayed', () => {
    const storage = jest.requireActual('../src/storage.js');
    const blocked = () => { throw new Error('storage blocked'); };
    const read = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    storageMock.hasTutorialCompleted
      .mockImplementationOnce(storage.hasTutorialCompleted)
      .mockImplementationOnce(storage.hasTutorialCompleted);
    storageMock.markTutorialCompleted.mockImplementationOnce(storage.markTutorialCompleted);

    try {
      startGame();
      const overlay = document.querySelector('.tutorial-overlay');
      expect(overlay).not.toBeNull();
      overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(document.querySelector('.tutorial-overlay')).toBeNull();

      startGame();
      expect(document.querySelector('.tutorial-overlay')).toBeNull();

      replayTutorial();
      const replay = document.querySelector('.tutorial-overlay');
      expect(replay).not.toBeNull();
      replay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    } finally {
      read.mockRestore();
      write.mockRestore();
      storage.resetTutorialStatus();
    }
  });

  test('replayTutorial starts a new game with Keep Going available when there is no save', () => {
    gameState.keepGoingUsed = true;
    gameState.lives = 0;

    replayTutorial();
    const overlay = document.querySelector('.tutorial-overlay');
    expect(overlay).not.toBeNull();
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(gameState.level).toBe(1);
    expect(gameState.lives).toBe(INITIAL_LIVES);
    expect(gameState.movesLeft).toBe(mockLevels[0].moves);
    expect(gameState.keepGoingUsed).toBe(false);
  });

  test('replayTutorial preserves an existing saved game and returns to the menu on completion', () => {
    const savedProgress = {
      level: 2,
      lives: 4,
      score: 120,
      totalScore: 500,
      movesLeft: 8,
      timer: 25,
      timerMode: 'normal',
      objectivesLeft: { beta: 1 },
      boardState: validBoard(),
      keepGoingUsed: true,
    };
    storageMock.loadGameProgress.mockReturnValue(savedProgress);
    storageMock.clearGameProgress.mockClear();
    storageMock.hasTutorialCompleted.mockReturnValue(true);

    replayTutorial();

    // Must not wipe saved progress when replaying the tutorial
    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
    expect(timerMock.startTimer).not.toHaveBeenCalled();
    expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[0].timer}s`);

    // Closing the replayed tutorial returns to the home menu with the save intact
    const overlay = document.querySelector('.tutorial-overlay');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.querySelector('.tutorial-overlay')).toBeNull();
    expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    expect(timerMock.startTimer).not.toHaveBeenCalled();
    expect(dom.continueBtn.classList.contains('hidden')).toBe(false);

    gameState.keepGoingUsed = false;
    continueGame();
    expect(gameState.keepGoingUsed).toBe(true);
  });

  describe('saved game changed in another tab during the tutorial', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      const { startTimer, stopTimer } = jest.requireActual('../src/timer.js');
      timerMock.startTimer.mockImplementation(startTimer);
      timerMock.stopTimer.mockImplementation(stopTimer);

      dom.otherTabUseThisBtn = document.createElement('button');
      dom.otherTabUseThisBtn.textContent = 'Keep this game';
      dom.otherTabGoHomeBtn = document.createElement('button');
      dom.otherTabGoHomeBtn.textContent = "Keep the other tab's game";
      dom.otherTabModal.append(
        dom.otherTabMessage,
        dom.otherTabUseThisBtn,
        dom.otherTabGoHomeBtn
      );
      dom.otherTabModal.classList.add('modal');
      document.body.append(dom.levelDisplay, dom.otherTabModal);
    });

    afterEach(() => {
      hideTutorialOverlay();
      jest.clearAllTimers();
      jest.useRealTimers();
      timerMock.startTimer.mockReset();
      timerMock.stopTimer.mockReset();
      storageMock.loadGameProgress.mockReturnValue(null);
      dom.levelDisplay.remove();
      dom.otherTabModal.remove();
    });

    function startWithTutorialAndOtherTabSave() {
      storageMock.hasTutorialCompleted.mockReturnValueOnce(false);
      startGame();
      expect(document.querySelector('.tutorial-overlay')).not.toBeNull();

      storageMock.loadGameProgress.mockReturnValue(goodSave());
      handleSavedGameChangedElsewhere();
    }

    test.each([
      ['finish', () => {
        for (let i = 0; i < 4; i++) {
          document.querySelector('.tutorial-step-skip')?.click();
        }
      }],
      ['close button', () => {
        document.querySelector('.tutorial-close').click();
      }],
      ['Escape', () => {
        document.querySelector('.tutorial-overlay')
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }],
      ['finishTutorialAndStart', () => {
        finishTutorialAndStart();
      }],
    ])('waits until the tutorial closes via %s before opening the dialog, focuses Keep this game, and holds the timer', (_way, closeTutorial) => {
      startWithTutorialAndOtherTabSave();

      expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.clearGameProgress).not.toHaveBeenCalled();

      closeTutorial();

      expect(document.querySelector('.tutorial-overlay')).toBeNull();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(false);
      expect(dom.otherTabModal.inert).toBe(false);
      expect(document.activeElement).toBe(dom.otherTabUseThisBtn);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(gameState.timerActive).toBe(false);

      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(mockLevels[0].timer);
      expect(dom.timerDisplay.textContent).toBe(`Time: ${mockLevels[0].timer}s`);
      expect(gameState.lives).toBe(INITIAL_LIVES);
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    });

    test('Keep this game starts level 1 with full time and saves this game', () => {
      startWithTutorialAndOtherTabSave();
      document.querySelector('.tutorial-overlay')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(mockLevels[0].timer);

      useThisTab();

      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(storageMock.saveGameProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 1,
          movesLeft: mockLevels[0].moves,
          timer: mockLevels[0].timer,
        }),
        expect.any(Array)
      );
      expect(timerMock.startTimer).toHaveBeenCalledTimes(1);
      expect(gameState.timerActive).toBe(true);
      expect(gameState.timer).toBe(mockLevels[0].timer);

      jest.advanceTimersByTime(1000);
      expect(gameState.timer).toBe(mockLevels[0].timer - 1);
    });

    test('Keep the other tab game goes home and leaves that save alone', () => {
      startWithTutorialAndOtherTabSave();
      document.querySelector('.tutorial-overlay')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(mockLevels[0].timer);

      leaveForOtherTab();

      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(dom.container.classList.contains('game-active')).toBe(false);
      expect(dom.continueBtn.classList.contains('hidden')).toBe(false);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    });

    test('replaying the tutorial with a saved game does not open the dialog behind it and returns home hidden', () => {
      storageMock.loadGameProgress.mockReturnValue(goodSave());
      replayTutorial();
      handleSavedGameChangedElsewhere();

      expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);

      document.querySelector('.tutorial-close').click();

      expect(document.querySelector('.tutorial-overlay')).toBeNull();
      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);
      expect(dom.container.classList.contains('game-active')).toBe(false);
      expect(dom.continueBtn.classList.contains('hidden')).toBe(false);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
      expect(storageMock.clearGameProgress).not.toHaveBeenCalled();
    });

    test('replaying the tutorial without a saved game delays the dialog until close and holds the timer', () => {
      storageMock.loadGameProgress.mockReturnValue(null);
      replayTutorial();
      storageMock.loadGameProgress.mockReturnValue(goodSave());
      handleSavedGameChangedElsewhere();

      expect(dom.otherTabModal.classList.contains('hidden')).toBe(true);

      document.querySelector('.tutorial-overlay')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(dom.otherTabModal.classList.contains('hidden')).toBe(false);
      expect(document.activeElement).toBe(dom.otherTabUseThisBtn);
      expect(timerMock.startTimer).not.toHaveBeenCalled();
      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(mockLevels[0].timer);
      expect(storageMock.saveGameProgress).not.toHaveBeenCalled();
    });
  });
});


describe('first-play tutorial flow in startGame and finishTutorialAndStart', () => {
  test('shows tutorial on first play when hasTutorialCompleted returns false and marks completed on finish', () => {
    const storage = require('../src/storage.js');
    storage.hasTutorialCompleted.mockReturnValueOnce(false);
    storage.markTutorialCompleted.mockClear();

    startGame();
    expect(document.querySelector('.tutorial-overlay')).not.toBeNull();

    // Pressing Escape completes and persists tutorial status without throwing
    const overlay = document.querySelector('.tutorial-overlay');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.tutorial-overlay')).toBeNull();
    expect(storage.markTutorialCompleted).toHaveBeenCalledTimes(1);

    // Direct finishTutorialAndStart hides overlay and marks completed
    storage.hasTutorialCompleted.mockReturnValueOnce(false);
    startGame();
    expect(document.querySelector('.tutorial-overlay')).not.toBeNull();
    finishTutorialAndStart();
    expect(document.querySelector('.tutorial-overlay')).toBeNull();
    expect(storage.markTutorialCompleted).toHaveBeenCalledTimes(2);
  });
});

describe('replay mode preservation (#72)', () => {
  test('startReplayLevel and restartLevel keep gameState.mode as replay and do not overwrite bestTimerMode', () => {
    gameState.mode = 'levels';
    gameState.bestTimerMode = 'normal';
    gameState.timerMode = 'extra';
    gameState.lives = 3;
    gameState.totalScore = 500;
    dom.levelDisplay.textContent = '';

    expect(startReplayLevel(1)).toBe(true);
    expect(gameState.mode).toBe('replay');
    expect(gameState.level).toBe(1);
    expect(gameState.bestTimerMode).toBe('normal');
    expect(dom.levelDisplay.textContent).toBe('Level 1 (Replay)');

    // Restarting inside a replay stays in replay mode too.
    restartLevel();
    expect(gameState.mode).toBe('replay');
    expect(gameState.lives).toBe(3);
    expect(gameState.totalScore).toBe(500);

    // Exiting replay returns mode back to levels.
    returnToLevelMap();
    expect(gameState.mode).toBe('levels');
  });
});

describe('deferred timer mode preference (#235)', () => {
  test('setPendingTimerMode leaves the active level unchanged and applies on startLevel', () => {
    gameState.mode = 'levels';
    gameState.timerMode = 'normal';

    setPendingTimerMode('extra');
    expect(gameState.timerMode).toBe('normal');

    startLevel(1, null);
    expect(gameState.timerMode).toBe('extra');

    setPendingTimerMode(null);
    gameState.timerMode = 'normal';
  });
});
