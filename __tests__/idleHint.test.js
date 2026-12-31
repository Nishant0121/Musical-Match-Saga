import fs from 'fs';
import path from 'path';
import {
  findPossibleMove,
  hasPossibleMoves,
  findMatches,
  createTile,
  setTileData
} from '../src/board.js';
import {
  setBoardControllerDeps,
  resetHintTimer,
  stopHintTimer,
  clearHint,
  setHintTrackingEnabled
} from '../src/boardController.js';
import { gameState } from '../src/gameState.js';
import { BOARD_SIZE, SYMBOLS, SPECIAL_TYPES, HINT_IDLE_DELAY_MS } from '../src/constants.js';
import * as utils from '../src/utils.js';

function buildGrid(rows) {
  return rows.map(row => [...row]);
}

function buildBoardFromGrid(grid) {
  const gameBoard = document.createElement('div');
  gameBoard.id = 'gameBoard';
  grid.forEach((row, r) => {
    row.forEach((entry, c) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = r;
      cell.dataset.col = c;
      gameBoard.appendChild(cell);
      const tile = typeof entry === 'string' ? createTile(entry, null) : entry;
      setTileData(cell, tile);
    });
  });
  return gameBoard;
}

function buildNoMoveGrid(size = BOARD_SIZE) {
  return Array.from({ length: size }, (_row, row) =>
    Array.from({ length: size }, (_col, col) => SYMBOLS[(row + col) % SYMBOLS.length])
  );
}

describe('findPossibleMove', () => {
  test('returns a valid swap whose swap actually creates a match without mutating the grid', () => {
    const grid = buildNoMoveGrid();
    grid[2][1] = '🎻';
    grid[2][2] = '🎻';
    grid[2][3] = '🎹';
    grid[3][3] = '🎻';
    const snapshot = buildGrid(grid);

    const move = findPossibleMove(grid);
    expect(move).not.toBeNull();
    expect(grid).toEqual(snapshot);
    expect(hasPossibleMoves(grid)).toBe(true);

    // Performing the suggested swap must produce a real match containing one of the two tiles.
    const testGrid = buildGrid(grid);
    const { from, to } = move;
    [testGrid[from.row][from.col], testGrid[to.row][to.col]] = [
      testGrid[to.row][to.col],
      testGrid[from.row][from.col]
    ];
    const matches = findMatches(testGrid);
    expect(
      matches.some(group =>
        group.positions.some(
          pos =>
            (pos.row === from.row && pos.col === from.col) ||
            (pos.row === to.row && pos.col === to.col)
        )
      )
    ).toBe(true);
  });

  test('returns null when no move is available, even with a ready-made line', () => {
    const grid = [
      ['A', 'A', 'A', 'B'],
      ['C', 'D', 'E', 'C'],
      ['D', 'E', 'C', 'D'],
      ['E', 'C', 'D', 'E']
    ];
    expect(findPossibleMove(grid)).toBeNull();
    expect(hasPossibleMoves(grid)).toBe(false);
  });

  test('returns an adjacent color-bomb or special pair swap', () => {
    const bombGrid = [
      [createTile('🎻', SPECIAL_TYPES.COLOR_BOMB), createTile('🎹')],
      [createTile('🥁'), createTile('🎷')]
    ];
    expect(findPossibleMove(bombGrid)).toEqual({
      from: { row: 0, col: 0 },
      to: { row: 0, col: 1 }
    });
  });
});

describe('idle hint', () => {
  let container;
  let gameBoard;
  let announceSpy;

  beforeEach(() => {
    jest.useFakeTimers();
    announceSpy = jest.spyOn(utils, 'announce').mockImplementation(() => {});

    document.body.innerHTML = '';
    container = document.createElement('div');
    container.id = 'game-board-container';

    const grid = buildNoMoveGrid();
    // Place a vertical swap: (1, 2) 🎻 below? Use (2, 1) 🎻 and (2, 2) 🎻 with (2, 3) 🎹 and (3, 3) 🎻
    // so swapping (2, 3) and (3, 3) makes a horizontal 🎻 match.
    grid[2][1] = '🎻';
    grid[2][2] = '🎻';
    grid[2][3] = '🎹';
    grid[3][3] = '🎻';

    gameBoard = buildBoardFromGrid(grid);
    container.appendChild(gameBoard);
    document.body.appendChild(container);

    setBoardControllerDeps({
      gameBoard,
      movesDisplay: document.createElement('div'),
      scoreDisplay: document.createElement('div'),
      totalScoreDisplay: document.createElement('div')
    });

    Object.assign(gameState, {
      mode: 'levels',
      isResolving: false,
      isTransitioning: false,
      levelComplete: false,
      timerActive: true,
      timerPaused: false,
      modalTimerPaused: false,
      movesLeft: 5
    });

    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    setHintTrackingEnabled(true);
  });

  afterEach(() => {
    stopHintTimer();
    setHintTrackingEnabled(false);
    announceSpy.mockRestore();
    jest.useRealTimers();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  });

  test('highlights and announces a valid swap after HINT_IDLE_DELAY_MS without input', () => {
    resetHintTimer();

    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS - 1);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);
    expect(announceSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    const hinted = gameBoard.querySelectorAll('.hint');
    expect(hinted).toHaveLength(2);
    expect(announceSpy).toHaveBeenCalledWith(expect.stringMatching(/^Hint: swap the .+ in row \d+, column \d+ with the tile /));
  });

  test('clears the hint and restarts the timer when resetHintTimer runs', () => {
    resetHintTimer();
    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(2);

    resetHintTimer();
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);

    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS - 1);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);

    jest.advanceTimersByTime(1);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(2);
  });

  test('clears the hint with clearHint', () => {
    resetHintTimer();
    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(2);

    clearHint();
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);
  });

  test('does not show a hint while a modal or native dialog is open', () => {
    const modal = document.createElement('div');
    modal.className = 'modal';
    document.body.appendChild(modal);

    resetHintTimer();
    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);
    expect(announceSpy).not.toHaveBeenCalled();

    modal.classList.add('hidden');
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.appendChild(dialog);

    resetHintTimer();
    jest.advanceTimersByTime(HINT_IDLE_DELAY_MS);
    expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);
  });

  test('does not show a hint while resolving, paused, level ended, or tab is hidden', () => {
    const blockedStates = [
      () => { gameState.isResolving = true; },
      () => { gameState.isTransitioning = true; },
      () => { gameState.levelComplete = true; },
      () => { gameState.timerPaused = true; },
      () => { gameState.modalTimerPaused = true; },
      () => { gameState.timerActive = false; },
      () => { gameState.movesLeft = 0; },
      () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); }
    ];

    blockedStates.forEach(applyBlock => {
      Object.assign(gameState, {
        isResolving: false,
        isTransitioning: false,
        levelComplete: false,
        timerActive: true,
        timerPaused: false,
        modalTimerPaused: false,
        movesLeft: 5
      });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });

      applyBlock();
      resetHintTimer();
      jest.advanceTimersByTime(HINT_IDLE_DELAY_MS);
      expect(gameBoard.querySelectorAll('.hint')).toHaveLength(0);
    });
  });

  test('defines pulse, forced-colors, and reduced-motion static outline styles for .cell.hint', () => {
    const rootDir = path.resolve(__dirname, '..');
    const css = fs.readFileSync(path.join(rootDir, 'styles', 'game.css'), 'utf8');
    expect(css).toMatch(/\.cell\.hint\s*\{[^}]*animation:\s*hintPulse/);
    expect(css).toMatch(/@media \(forced-colors: active\)\s*\{[\s\S]*\.cell\.hint\s*\{[^}]*outline:/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*\.cell\.hint\s*\{[^}]*animation:\s*none !important[\s\S]*outline:/);
  });

  test('starts the idle hint timer when a level starts', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'gameController.js'), 'utf8');
    expect(source).toMatch(/function startCountdownWhenReady\(\) \{\s*resetHintTimer\(\);/);
  });

  test('stops the idle hint when the clock runs out', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'gameController.js'), 'utf8');
    expect(source).toMatch(/stopHintTimer\(\);\s*handleLevelLose\(dom\.restartLevelModal/);
  });

  test('mentions idle hints in How to Play', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    expect(html).toMatch(/Need a hint\?/);
  });
});
