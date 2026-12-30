import { readFileSync } from 'node:fs';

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
  loadStats: jest.fn(jest.requireActual('../src/storage.js').loadStats),
  saveStats: jest.fn(() => true),
  saveLevelStart: jest.fn(() => true),
  saveTimerMode: jest.fn(() => true),
  getLeaderboard: jest.fn(() => []),
  canSave: jest.fn(() => true),
  hasTutorialCompleted: jest.fn(() => true),
  markTutorialCompleted: jest.fn(),
  resetTutorialStatus: jest.fn(),
  isValidSaveExceptBoard: jest.fn(() => true),
  isValidBoardState: jest.fn(() => true),
}));

describe('screen transitions', () => {
  let controller;
  let gameState;
  let originalMatchMedia;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    localStorage.clear();
    document.body.innerHTML = readFileSync('index.html', 'utf8').split('<body>')[1].split('</body>')[0];
    originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn(() => ({ matches: false }));
    controller = require('../src/gameController.js');
    ({ gameState } = require('../src/gameState.js'));
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    window.matchMedia = originalMatchMedia;
    document.body.innerHTML = '';
  });

  function finishAnimation(element, animationName = 'levelScreenFade') {
    const event = new Event('animationend', { bubbles: true });
    Object.defineProperty(event, 'animationName', { value: animationName });
    element.dispatchEvent(event);
  }

  const tiles = () => Array.from(document.querySelectorAll('#gameBoard .cell'));
  const landTiles = () => tiles().forEach(tile => finishAnimation(tile, 'levelTileArrival'));

  test('starting a game focuses the heading immediately and waits before accepting moves or starting the timer', () => {
    controller.startGame();
    const screen = document.getElementById('game-board-container');
    expect(screen.classList.contains('game-entering')).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('levelDisplay'));
    expect(gameState.timerInterval).toBeNull();
    const time = gameState.timer;
    document.querySelector('.cell').click();
    expect(gameState.selectedCell).toBeNull();

    jest.advanceTimersByTime(200);
    expect(gameState.timer).toBe(time);
    finishAnimation(screen);
    expect(gameState.isTransitioning).toBe(true);
    landTiles();
    expect(gameState.isTransitioning).toBe(false);
    expect(screen.classList.contains('game-entering')).toBe(false);
    jest.advanceTimersByTime(1000);
    expect(gameState.timer).toBe(time - 1);
  });

  test('next level reveals its heading and starts its timer after the board transition', () => {
    controller.startGame();
    landTiles();
    controller.nextLevel();
    const board = document.getElementById('gameBoard');
    expect(document.getElementById('levelDisplay').textContent).toBe('Level 2');
    expect(document.activeElement).toBe(document.getElementById('levelDisplay'));
    expect(board.classList.contains('level-entering')).toBe(true);
    expect(gameState.timerInterval).toBeNull();
    controller.nextLevel();
    expect(gameState.level).toBe(2);
    landTiles();
    expect(board.classList.contains('level-entering')).toBe(false);
    expect(gameState.timerInterval).not.toBeNull();
  });

  test.each([
    ['the first level', () => controller.startGame()],
    ['the next level', () => controller.nextLevel()],
    ['a restarted level', () => controller.restartLevel()],
  ])('%s drops the tiles in from the bottom row up and blocks input until the last one lands', (_name, start) => {
    controller.startGame();
    landTiles();
    controller.showMenu();
    start();

    const cells = tiles();
    const delays = cells.map(cell => cell.style.getPropertyValue('--level-tile-delay'));
    expect(delays.filter((_delay, index) => index % 7 === 0))
      .toEqual(['240ms', '200ms', '160ms', '120ms', '80ms', '40ms', '0ms']);

    cells.slice(1).forEach(cell => finishAnimation(cell, 'levelTileArrival'));
    cells[10].click();
    expect(gameState.selectedCell).toBeNull();
    expect(gameState.timerInterval).toBeNull();

    finishAnimation(cells[0], 'levelTileArrival');
    expect(cells[0].style.getPropertyValue('--level-tile-delay')).toBe('');
    expect(gameState.timerInterval).not.toBeNull();
    cells[10].click();
    expect(gameState.selectedCell).toBe(cells[10]);
  });

  test('switching reduced motion on while the tiles drop shows the board and starts the timer', () => {
    let onChange;
    window.matchMedia.mockReturnValue({
      matches: false,
      addEventListener: (_type, listener) => { onChange = listener; },
      removeEventListener: jest.fn(),
    });
    controller.startGame();
    jest.advanceTimersByTime(200);
    expect(gameState.isTransitioning).toBe(true);

    onChange({ matches: true });
    expect(gameState.isTransitioning).toBe(false);
    expect(document.getElementById('gameBoard').classList.contains('level-entering')).toBe(false);
    expect(gameState.timerInterval).not.toBeNull();
  });

  test('switching reduced motion on during the fade into a saved game starts the level once', () => {
    const { loadGameProgress } = require('../src/storage.js');
    loadGameProgress.mockReturnValue({
      level: 1, lives: 3, score: 0, totalScore: 0, movesLeft: 8, timer: 20, timerMode: 'normal',
      boardState: Array.from({ length: 7 }, () => Array(7).fill('🎻')),
    });
    let onChange;
    window.matchMedia.mockReturnValue({
      matches: false,
      addEventListener: (_type, listener) => { onChange = listener; },
      removeEventListener: jest.fn(),
    });
    controller.continueGame();
    const screen = document.getElementById('game-board-container');
    expect(screen.classList.contains('game-entering')).toBe(true);

    // Reduced motion being switched off changes nothing.
    onChange({ matches: false });
    expect(gameState.isTransitioning).toBe(true);
    expect(gameState.timerInterval).toBeNull();

    onChange({ matches: true });
    expect(screen.classList.contains('game-entering')).toBe(false);
    expect(gameState.isTransitioning).toBe(false);

    // A late second change must not start another countdown.
    onChange({ matches: true });
    jest.advanceTimersByTime(1000);
    expect(gameState.timer).toBe(19);
    expect(document.getElementById('timerDisplay').textContent).toContain('19');
  });

  test('another animation ending on the board does not start the level early', () => {
    controller.startGame();
    tiles().forEach(tile => finishAnimation(tile, 'somethingElse'));
    expect(gameState.isTransitioning).toBe(true);
    expect(gameState.timerInterval).toBeNull();
  });

  describe('a second press while the level is fading in', () => {
    let board;
    beforeEach(() => {
      controller.startGame();
      board = tiles();
    });

    // The same tiles are still on the board, and one countdown runs once they land.
    function expectFirstLevelOnly() {
      expect(tiles()).toEqual(board);
      expect(document.getElementById('levelDisplay').textContent).toBe('Level 1');
      expect(document.querySelector('.tutorial-overlay')).toBeNull();
      expect(gameState.mode).toBe('levels');
      const time = gameState.timer;
      landTiles();
      jest.advanceTimersByTime(1000);
      expect(gameState.timer).toBe(time - 1);
    }

    test('of Play does not start a second game', () => {
      expect(controller.startGame()).toBe(false);
      expectFirstLevelOnly();
    });

    test('of Zen mode does not leave the level', () => {
      expect(controller.startZenMode()).toBe(false);
      expect(document.getElementById('matchesDisplay').classList.contains('hidden')).toBe(true);
      expectFirstLevelOnly();
    });

    test('of the tutorial does not open it over the level', () => {
      controller.replayTutorial();
      expectFirstLevelOnly();
    });

    test('of Continue does not load the saved game again', () => {
      const { loadGameProgress } = require('../src/storage.js');
      loadGameProgress.mockClear();
      controller.continueGame();
      expect(loadGameProgress).not.toHaveBeenCalled();
      expectFirstLevelOnly();
    });
  });

  test('the drop takes about half a second and only animates transform and opacity', () => {
    const css = readFileSync('styles/game.css', 'utf8');
    const { BOARD_SIZE, LEVEL_TILE_DROP_DURATION_MS, LEVEL_TILE_ROW_DELAY_MS } = require('../src/constants.js');
    expect((BOARD_SIZE - 1) * LEVEL_TILE_ROW_DELAY_MS + LEVEL_TILE_DROP_DURATION_MS).toBe(500);
    expect(css).toContain(`--level-tile-drop-duration: ${LEVEL_TILE_DROP_DURATION_MS}ms;`);

    const keyframes = css.match(/@keyframes levelTileArrival\s*\{([\s\S]*?)\r?\n\}/)[1];
    const properties = Array.from(keyframes.matchAll(/([a-z-]+)\s*:/g), match => match[1]);
    expect(new Set(properties)).toEqual(new Set(['opacity', 'transform', 'animation-timing-function']));
  });

  test('returning home cancels the pending countdown', () => {
    controller.startGame();
    controller.goHome();
    jest.advanceTimersByTime(2000);
    expect(gameState.isTransitioning).toBe(false);
    expect(gameState.timerActive).toBe(false);
    expect(gameState.timerInterval).toBeNull();
  });

  test('reduced motion skips transitions and starts the countdown immediately', () => {
    window.matchMedia.mockReturnValue({ matches: true });
    controller.startGame();
    expect(gameState.isTransitioning).toBe(false);
    expect(gameState.timerInterval).not.toBeNull();
    expect(document.getElementById('game-board-container').classList.contains('game-entering')).toBe(false);
  });

  test('no-timer mode still ignores input during the transition', () => {
    controller.setTimerMode('off');
    controller.startGame();
    const cell = document.querySelector('.cell');
    cell.click();
    expect(gameState.selectedCell).toBeNull();
    landTiles();
    cell.click();
    expect(gameState.selectedCell).toBe(cell);
    expect(gameState.timerInterval).toBeNull();
  });

  test('fallback releases the input lock if animationend is missing', () => {
    controller.startGame();
    jest.advanceTimersByTime(999);
    expect(gameState.isTransitioning).toBe(true);
    jest.advanceTimersByTime(1);
    expect(gameState.isTransitioning).toBe(false);
    expect(gameState.timerInterval).not.toBeNull();
  });
});
