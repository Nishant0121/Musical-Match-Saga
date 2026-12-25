// specialPieces.test.js - End-to-end tests for special piece creation,
// activation, special-to-special swaps, scoring, objectives, cascades, and screen reader announcements.

jest.mock('../src/levels.js', () => ({
  getLevelConfig: jest.fn(),
}));

jest.mock('../src/events.js', () => ({
  wireUpCellEvents: jest.fn(),
}));

jest.mock('../src/boardEventHandlers.js', () => ({
  boardEventHandlers: {
    onDragStart: jest.fn(),
    onDrop: jest.fn(),
    onTouchStart: jest.fn(),
    onTouchEnd: jest.fn(),
    onActivate: jest.fn(),
  },
}));

jest.mock('../src/gameController.js', () => ({
  autoSaveProgress: jest.fn(),
}));

jest.mock('../src/levelOutcomes.js', () => ({
  handleLevelWin: jest.fn(),
  handleLevelLose: jest.fn(),
}));

jest.mock('../src/utils.js', () => ({
  ...jest.requireActual('../src/utils.js'),
  announce: jest.fn(),
}));

import * as board from '../src/board.js';
import * as levelsMock from '../src/levels.js';
import { announce } from '../src/utils.js';
import { trySwap, setBoardControllerDeps } from '../src/boardController.js';
import { gameState } from '../src/gameState.js';
import {
  BOARD_SIZE,
  SYMBOLS,
  SPECIAL_TYPES,
  SPECIAL_TO_CLASS,
  SPECIAL_BONUS,
  SPECIAL_TILE_BONUS,
  SWAP_DURATION_MS,
  MATCH_CLEAR_DURATION_MS,
  TILE_DROP_DURATION_MS,
  SPECIAL_LINE_FX_DURATION_MS,
  SPECIAL_BOMB_FX_DURATION_MS,
  SPECIAL_SPAWN_DURATION_MS
} from '../src/constants.js';

/**
 * Generates a match-free 7x7 baseline board using 4 alternating symbols so
 * custom test patterns in a row/col won't collide with background tiles.
 */
function buildCalmBoard() {
  const gameBoard = document.createElement('div');
  const pattern = ['🎹', '🎺', '🥁', '🎷'];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = r;
      cell.dataset.col = c;
      const sym = pattern[(r * 2 + c) % pattern.length];
      gameBoard.appendChild(cell);
      board.setTileData(cell, board.createTile(sym, null));
    }
  }
  return gameBoard;
}

function cellAt(gameBoard, row, col) {
  return gameBoard.children[row * BOARD_SIZE + col];
}

function setCell(gameBoard, row, col, symbol, special = null) {
  board.setTileData(cellAt(gameBoard, row, col), board.createTile(symbol, special));
}

describe('special pieces integration', () => {
  let gameBoard;

  beforeEach(() => {
    jest.clearAllMocks();
    // Keep random refills deterministic and match-free by default.
    jest.spyOn(board, 'getSafeSymbol').mockImplementation((grid, row, col) => {
      const safe = ['🎵', '🎹', '🎺', '🥁', '🎷'];
      return safe[(row * 2 + col + 1) % safe.length];
    });
    // Avoid auto-reshuffling on minimal test boards unless tested explicitly.
    jest.spyOn(board, 'hasPossibleMoves').mockReturnValue(true);

    levelsMock.getLevelConfig.mockReturnValue({
      objectives: [{ symbol: '🎻', label: 'violin', count: 20 }],
    });

    gameBoard = buildCalmBoard();
    setBoardControllerDeps({
      gameBoard,
      movesDisplay: document.createElement('div'),
      scoreDisplay: document.createElement('div'),
      totalScoreDisplay: document.createElement('div'),
    });

    Object.assign(gameState, {
      isResolving: false,
      levelComplete: false,
      timerActive: true,
      timerMode: 'off',
      movesLeft: 10,
      timer: 0,
      level: 1,
      score: 0,
      totalScore: 0,
      objectivesLeft: { violin: 20 },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('matching 4 in a row creates a row-clear piece where the swapped tile landed and announces it', async () => {
    // Row 3: 🎻 🎻 [🥁] 🎻, with 🎻 at (2, 2) ready to swap down into (3, 2)
    setCell(gameBoard, 3, 0, '🎻');
    setCell(gameBoard, 3, 1, '🎻');
    setCell(gameBoard, 3, 2, '🥁');
    setCell(gameBoard, 3, 3, '🎻');
    setCell(gameBoard, 2, 2, '🎻');
    // Break any accidental vertical violin run
    setCell(gameBoard, 1, 2, '🎷');

    await trySwap(cellAt(gameBoard, 2, 2), cellAt(gameBoard, 3, 2));

    const landed = cellAt(gameBoard, 3, 2);
    expect(board.getTileData(landed)).toEqual({
      symbol: '🎻',
      special: SPECIAL_TYPES.ROW_CLEAR,
    });
    expect(landed.classList.contains(SPECIAL_TO_CLASS[SPECIAL_TYPES.ROW_CLEAR])).toBe(true);
    expect(landed.getAttribute('aria-label')).toBe('Game tile: Violin, row line clear, row 4, column 3');
    expect(gameState.score).toBe(20);
    // 3 of the 4 violins were cleared while 1 remained as the special piece
    expect(gameState.objectivesLeft.violin).toBe(17);
    expect(announce).toHaveBeenCalledWith(expect.stringContaining('Special piece created: Violin row line clear'));
  });

  test('matching 4 in a column creates a col-clear piece at the swapped tile', async () => {
    // Col 4: rows 1, 2, 4 are 🎻; row 3 col 4 is 🥁; row 3 col 3 is 🎻
    setCell(gameBoard, 1, 4, '🎻');
    setCell(gameBoard, 2, 4, '🎻');
    setCell(gameBoard, 3, 4, '🥁');
    setCell(gameBoard, 4, 4, '🎻');
    setCell(gameBoard, 3, 3, '🎻');
    setCell(gameBoard, 3, 2, '🎷');

    await trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));

    // (4, 4) was cleared in the vertical 4-match, so the col-clear spawned at (3, 4) drops to (4, 4).
    const settled = cellAt(gameBoard, 4, 4);
    expect(board.getTileData(settled)).toEqual({
      symbol: '🎻',
      special: SPECIAL_TYPES.COL_CLEAR,
    });
    expect(settled.getAttribute('aria-label')).toBe('Game tile: Violin, column line clear, row 5, column 5');
  });

  test('matching 5 in a row creates a clear-all piece', async () => {
    // Row 4: 🎻 🎻 [🥁] 🎻 🎻, with 🎻 at (3, 2)
    setCell(gameBoard, 4, 0, '🎻');
    setCell(gameBoard, 4, 1, '🎻');
    setCell(gameBoard, 4, 2, '🥁');
    setCell(gameBoard, 4, 3, '🎻');
    setCell(gameBoard, 4, 4, '🎻');
    setCell(gameBoard, 3, 2, '🎻');
    setCell(gameBoard, 2, 2, '🎷');

    await trySwap(cellAt(gameBoard, 3, 2), cellAt(gameBoard, 4, 2));

    const landed = cellAt(gameBoard, 4, 2);
    expect(board.getTileData(landed)).toEqual({
      symbol: '🎻',
      special: SPECIAL_TYPES.COLOR_BOMB,
    });
    expect(gameState.score).toBe(40);
  });

  test('an L or T shape of 3+3 does not create a special piece', async () => {
    // Row 2 cols 0..2 will be 🎻 🎻 🎻 after swapping (1, 2) 🎻 -> (2, 2) 🥁,
    // and col 2 rows 2..4 will also be 🎻 🎻 🎻 (an L-shape of 3 + 3).
    setCell(gameBoard, 2, 0, '🎻');
    setCell(gameBoard, 2, 1, '🎻');
    setCell(gameBoard, 2, 2, '🥁');
    setCell(gameBoard, 3, 2, '🎻');
    setCell(gameBoard, 4, 2, '🎻');
    setCell(gameBoard, 1, 2, '🎻');
    setCell(gameBoard, 0, 2, '🎷');

    await trySwap(cellAt(gameBoard, 1, 2), cellAt(gameBoard, 2, 2));

    const allSpecials = Array.from(gameBoard.children).filter(c => board.getTileData(c).special !== null);
    expect(allSpecials).toHaveLength(0);
    // 10 + 10 for two 3-matches + 20 simultaneous match bonus
    expect(gameState.score).toBe(40);
  });

  test('matching a row-clear piece clears the whole row, counts objectives, and awards bonus', async () => {
    // Row 5 has a row-clear 🎻 at (5,0), 🎻 at (5,1), 🥁 at (5,2), and extra 🎻 at (5,5) & (5,6)
    setCell(gameBoard, 5, 0, '🎻', SPECIAL_TYPES.ROW_CLEAR);
    setCell(gameBoard, 5, 1, '🎻');
    setCell(gameBoard, 5, 2, '🥁');
    setCell(gameBoard, 4, 2, '🎻');
    setCell(gameBoard, 5, 5, '🎻');
    setCell(gameBoard, 5, 6, '🎻');
    setCell(gameBoard, 5, 3, '🎹');
    setCell(gameBoard, 5, 4, '🎺');

    await trySwap(cellAt(gameBoard, 4, 2), cellAt(gameBoard, 5, 2));

    // 3 matched violins + 2 extra violins in the row = 5 violins cleared
    expect(gameState.objectivesLeft.violin).toBe(15);
    // 10 (3-match) + 30 (row-clear bonus) + 4 * 10 (4 extra tiles cleared in row 5)
    expect(gameState.score).toBe(10 + SPECIAL_BONUS[SPECIAL_TYPES.ROW_CLEAR] + 4 * SPECIAL_TILE_BONUS);
    expect(announce).toHaveBeenCalledWith(expect.stringContaining('Violin row line clear activated'));
  });

  test('matching a col-clear piece clears the whole column and counts objectives', async () => {
    setCell(gameBoard, 1, 1, '🎻', SPECIAL_TYPES.COL_CLEAR);
    setCell(gameBoard, 2, 1, '🎻');
    setCell(gameBoard, 3, 1, '🥁');
    setCell(gameBoard, 3, 0, '🎻');
    setCell(gameBoard, 6, 1, '🎻');

    await trySwap(cellAt(gameBoard, 3, 0), cellAt(gameBoard, 3, 1));

    // 3 matched violins + 1 extra violin at (6, 1) = 4 violins cleared
    expect(gameState.objectivesLeft.violin).toBe(16);
    expect(gameState.score).toBe(10 + SPECIAL_BONUS[SPECIAL_TYPES.COL_CLEAR] + 4 * SPECIAL_TILE_BONUS);
  });

  test('swapping a clear-all piece with an instrument clears every tile of that instrument', async () => {
    // Place 5 violins across the board plus a color-bomb 🥁 at (3, 3) adjacent to a 🎻 at (3, 4)
    setCell(gameBoard, 0, 0, '🎻');
    setCell(gameBoard, 1, 5, '🎻');
    setCell(gameBoard, 3, 4, '🎻');
    setCell(gameBoard, 4, 1, '🎻');
    setCell(gameBoard, 6, 6, '🎻');
    setCell(gameBoard, 3, 3, '🥁', SPECIAL_TYPES.COLOR_BOMB);

    await trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));

    // All 5 violins cleared!
    expect(gameState.objectivesLeft.violin).toBe(15);
    expect(gameState.movesLeft).toBe(9);
    // Color bomb + 5 violins = 6 cleared tiles
    expect(gameState.score).toBe(SPECIAL_BONUS[SPECIAL_TYPES.COLOR_BOMB] + 6 * SPECIAL_TILE_BONUS);
  });

  test('swapping two special pieces triggers a combined blast and chains hit specials', async () => {
    // Two line-clears swapped at (2, 2) -> clears row 2 and col 2,
    // and hits a col-clear at (2, 5) which chains to clear col 5!
    setCell(gameBoard, 2, 1, '🎹', SPECIAL_TYPES.ROW_CLEAR);
    setCell(gameBoard, 2, 2, '🎺', SPECIAL_TYPES.COL_CLEAR);
    setCell(gameBoard, 2, 5, '🎻', SPECIAL_TYPES.COL_CLEAR);
    setCell(gameBoard, 6, 5, '🎻');

    await trySwap(cellAt(gameBoard, 2, 1), cellAt(gameBoard, 2, 2));

    // Both violins in (2,5) and (6,5) were cleared by the cross clear + chained col-clear
    expect(gameState.objectivesLeft.violin).toBe(18);
    expect(gameState.movesLeft).toBe(9);
    // Bonus includes both swapped line-clears + chained col-clear + extra cleared tiles
    expect(gameState.score).toBeGreaterThanOrEqual(
      SPECIAL_BONUS[SPECIAL_TYPES.ROW_CLEAR] +
      SPECIAL_BONUS[SPECIAL_TYPES.COL_CLEAR] +
      SPECIAL_BONUS[SPECIAL_TYPES.COL_CLEAR]
    );
  });

  test('swapping two clear-all pieces clears the entire board', async () => {
    setCell(gameBoard, 0, 0, '🎻');
    setCell(gameBoard, 6, 6, '🎻');
    setCell(gameBoard, 3, 3, '🎹', SPECIAL_TYPES.COLOR_BOMB);
    setCell(gameBoard, 3, 4, '🎺', SPECIAL_TYPES.COLOR_BOMB);

    await trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));

    expect(gameState.objectivesLeft.violin).toBe(18);
    expect(gameState.score).toBe(
      SPECIAL_BONUS[SPECIAL_TYPES.COLOR_BOMB] * 2 +
      (BOARD_SIZE * BOARD_SIZE) * SPECIAL_TILE_BONUS
    );
    // Board refilled cleanly with valid symbols
    const cells = Array.from(gameBoard.querySelectorAll('.cell'));
    expect(cells).toHaveLength(BOARD_SIZE * BOARD_SIZE);
    cells.forEach(cell => {
      expect(SYMBOLS).toContain(board.getTileData(cell).symbol);
    });
  });

  test('swapping a clear-all piece with a line-clear piece clears all of that instrument and its line', async () => {
    // Color-bomb at (1, 2), row-clear 🎻 at (1, 3), plus extra 🎻 at (0, 0) and (6, 6),
    // and row 1 has non-violin tiles that also clear via the row-clear.
    setCell(gameBoard, 0, 0, '🎻');
    setCell(gameBoard, 6, 6, '🎻');
    setCell(gameBoard, 1, 2, '🎹', SPECIAL_TYPES.COLOR_BOMB);
    setCell(gameBoard, 1, 3, '🎻', SPECIAL_TYPES.ROW_CLEAR);

    await trySwap(cellAt(gameBoard, 1, 2), cellAt(gameBoard, 1, 3));

    // All 3 violins on the board were cleared (1,3 + 0,0 + 6,6)
    expect(gameState.objectivesLeft.violin).toBe(17);
    expect(gameState.movesLeft).toBe(9);
    expect(gameState.score).toBeGreaterThanOrEqual(
      SPECIAL_BONUS[SPECIAL_TYPES.COLOR_BOMB] + SPECIAL_BONUS[SPECIAL_TYPES.ROW_CLEAR]
    );
  });

  test('cascades after a special activation still resolve and award chain bonuses', async () => {
    // Row 2 has a row-clear match of 🎻 at (2,0)-(2,2) triggered by swapping (1,2) -> (2,2).
    // In col 4, (1,4) 🎵 sits above row 2, and (3,4) 🎵 and (4,4) 🎵 sit below row 2.
    // Clearing row 2 drops (1,4) into (2,4), forming a vertical 3-match of 🎵 on wave 2!
    setCell(gameBoard, 1, 4, '🎵');
    setCell(gameBoard, 3, 4, '🎵');
    setCell(gameBoard, 4, 4, '🎵');
    setCell(gameBoard, 2, 0, '🎻', SPECIAL_TYPES.ROW_CLEAR);
    setCell(gameBoard, 2, 1, '🎻');
    setCell(gameBoard, 2, 2, '🥁');
    setCell(gameBoard, 1, 2, '🎻');
    setCell(gameBoard, 0, 2, '🎷');
    setCell(gameBoard, 2, 4, '🎹');

    await trySwap(cellAt(gameBoard, 1, 2), cellAt(gameBoard, 2, 2));

    // Wave 1: 10 (3-match) + 30 (row-clear) + 40 (4 extra tiles in row 2) = 80
    // Wave 2 (cascade of 🎵 🎵 🎵 in col 4): 10 (3-match) + 40 (chainCount=2 * 20) = 50
    // Total = 130
    expect(gameState.score).toBe(130);
    expect(gameState.objectivesLeft.violin).toBe(17);
  });

  describe('special piece activation and spawn animations', () => {
    let originalMatchMedia;

    beforeEach(() => {
      originalMatchMedia = window.matchMedia;
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      if (originalMatchMedia === undefined) {
        delete window.matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    });

    test('row-clear shows an aria-hidden row beam and clear class, then removes both', async () => {
      setCell(gameBoard, 5, 0, '🎻', SPECIAL_TYPES.ROW_CLEAR);
      setCell(gameBoard, 5, 1, '🎻');
      setCell(gameBoard, 5, 2, '🥁');
      setCell(gameBoard, 4, 2, '🎻');
      setCell(gameBoard, 5, 5, '🎻');

      const move = trySwap(cellAt(gameBoard, 4, 2), cellAt(gameBoard, 5, 2));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      const beams = gameBoard.querySelectorAll('.special-fx-row');
      expect(beams).toHaveLength(1);
      expect(beams[0].getAttribute('aria-hidden')).toBe('true');
      expect(beams[0].style.getPropertyValue('--fx-row')).toBe('5');
      expect(beams[0].style.getPropertyValue('--fx-col')).toBe('0');
      expect(cellAt(gameBoard, 5, 5).classList.contains('special-clearing-row')).toBe(true);

      // Beam and tile fade overlap: once the longer duration elapses, both are cleared
      // and refill/drop begins immediately with no extra MATCH_CLEAR_DURATION_MS pause.
      await jest.advanceTimersByTimeAsync(Math.max(SPECIAL_LINE_FX_DURATION_MS, MATCH_CLEAR_DURATION_MS));
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
      expect(gameBoard.querySelectorAll('.special-clearing-row')).toHaveLength(0);
      expect(cellAt(gameBoard, 5, 5).classList.contains('dropping')).toBe(true);

      await jest.advanceTimersByTimeAsync(TILE_DROP_DURATION_MS);
      await move;
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
      expect(gameBoard.querySelectorAll('.special-clearing-row')).toHaveLength(0);
    });

    test('col-clear shows an aria-hidden column beam and clear class, then removes both', async () => {
      setCell(gameBoard, 1, 1, '🎻', SPECIAL_TYPES.COL_CLEAR);
      setCell(gameBoard, 2, 1, '🎻');
      setCell(gameBoard, 3, 1, '🥁');
      setCell(gameBoard, 3, 0, '🎻');
      setCell(gameBoard, 6, 1, '🎻');

      const move = trySwap(cellAt(gameBoard, 3, 0), cellAt(gameBoard, 3, 1));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      const beams = gameBoard.querySelectorAll('.special-fx-col');
      expect(beams).toHaveLength(1);
      expect(beams[0].getAttribute('aria-hidden')).toBe('true');
      expect(beams[0].style.getPropertyValue('--fx-row')).toBe('1');
      expect(beams[0].style.getPropertyValue('--fx-col')).toBe('1');
      expect(cellAt(gameBoard, 6, 1).classList.contains('special-clearing-col')).toBe(true);

      await jest.advanceTimersByTimeAsync(Math.max(SPECIAL_LINE_FX_DURATION_MS, MATCH_CLEAR_DURATION_MS) + TILE_DROP_DURATION_MS);
      await move;
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
      expect(gameBoard.querySelectorAll('.special-clearing-col')).toHaveLength(0);
    });

    test('clear-all shows a burst overlay and bomb clear class with stagger delay, then cleans up', async () => {
      setCell(gameBoard, 0, 0, '🎻');
      setCell(gameBoard, 3, 4, '🎻');
      setCell(gameBoard, 3, 3, '🥁', SPECIAL_TYPES.COLOR_BOMB);

      const move = trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      const bursts = gameBoard.querySelectorAll('.special-fx-burst');
      expect(bursts).toHaveLength(1);
      expect(bursts[0].getAttribute('aria-hidden')).toBe('true');
      expect(cellAt(gameBoard, 0, 0).classList.contains('special-clearing-bomb')).toBe(true);
      expect(cellAt(gameBoard, 0, 0).style.getPropertyValue('--special-clear-delay')).not.toBe('');

      // Burst and tile fade overlap: after the burst ends, effects clear and tiles drop immediately.
      await jest.advanceTimersByTimeAsync(Math.max(SPECIAL_BOMB_FX_DURATION_MS, MATCH_CLEAR_DURATION_MS));
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
      expect(gameBoard.querySelectorAll('.special-clearing-bomb')).toHaveLength(0);
      expect(cellAt(gameBoard, 0, 0).style.getPropertyValue('--special-clear-delay')).toBe('');
      expect(cellAt(gameBoard, 0, 0).classList.contains('dropping')).toBe(true);

      await jest.advanceTimersByTimeAsync(TILE_DROP_DURATION_MS);
      await move;
      expect(gameBoard.querySelectorAll('.special-clearing-bomb')).toHaveLength(0);
      expect(cellAt(gameBoard, 0, 0).style.getPropertyValue('--special-clear-delay')).toBe('');
    });

    test('cross clear and double clear-all swaps show both effects', async () => {
      // Cross clear (row + col line-clear swap)
      setCell(gameBoard, 2, 1, '🎹', SPECIAL_TYPES.ROW_CLEAR);
      setCell(gameBoard, 2, 2, '🎺', SPECIAL_TYPES.COL_CLEAR);

      const crossMove = trySwap(cellAt(gameBoard, 2, 1), cellAt(gameBoard, 2, 2));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      expect(gameBoard.querySelectorAll('.special-fx-row')).toHaveLength(1);
      expect(gameBoard.querySelectorAll('.special-fx-col')).toHaveLength(1);
      expect(cellAt(gameBoard, 2, 6).classList.contains('special-clearing-row')).toBe(true);
      expect(cellAt(gameBoard, 6, 2).classList.contains('special-clearing-col')).toBe(true);

      await jest.advanceTimersByTimeAsync(Math.max(SPECIAL_LINE_FX_DURATION_MS, MATCH_CLEAR_DURATION_MS) + TILE_DROP_DURATION_MS);
      await crossMove;
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);

      // Double clear-all (board clear)
      setCell(gameBoard, 3, 3, '🎹', SPECIAL_TYPES.COLOR_BOMB);
      setCell(gameBoard, 3, 4, '🎺', SPECIAL_TYPES.COLOR_BOMB);

      const boardMove = trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      expect(gameBoard.querySelectorAll('.special-fx-burst')).toHaveLength(1);
      expect(gameBoard.querySelectorAll('.special-fx-board-burst')).toHaveLength(1);

      await jest.advanceTimersByTimeAsync(Math.max(SPECIAL_BOMB_FX_DURATION_MS, MATCH_CLEAR_DURATION_MS) + TILE_DROP_DURATION_MS);
      await boardMove;
      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
    });

    test('newly created special piece gets .special-spawn at its landing cell, then cleans up', async () => {
      // Vertical 4-match in col 4: col-clear spawns at (3,4) and drops to (4,4)
      setCell(gameBoard, 1, 4, '🎻');
      setCell(gameBoard, 2, 4, '🎻');
      setCell(gameBoard, 3, 4, '🥁');
      setCell(gameBoard, 4, 4, '🎻');
      setCell(gameBoard, 3, 3, '🎻');
      setCell(gameBoard, 3, 2, '🎷');

      const move = trySwap(cellAt(gameBoard, 3, 3), cellAt(gameBoard, 3, 4));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS);

      expect(cellAt(gameBoard, 4, 4).classList.contains('special-spawn')).toBe(true);
      expect(cellAt(gameBoard, 3, 4).classList.contains('special-spawn')).toBe(false);

      await jest.advanceTimersByTimeAsync(Math.max(TILE_DROP_DURATION_MS, SPECIAL_SPAWN_DURATION_MS));
      await move;
      expect(gameBoard.querySelectorAll('.special-spawn')).toHaveLength(0);
    });

    test('skips all special effect overlays and classes when prefers-reduced-motion is reduce', async () => {
      window.matchMedia = jest.fn(() => ({ matches: true }));
      setCell(gameBoard, 5, 0, '🎻', SPECIAL_TYPES.ROW_CLEAR);
      setCell(gameBoard, 5, 1, '🎻');
      setCell(gameBoard, 5, 2, '🥁');
      setCell(gameBoard, 4, 2, '🎻');
      setCell(gameBoard, 5, 5, '🎻');

      const move = trySwap(cellAt(gameBoard, 4, 2), cellAt(gameBoard, 5, 2));
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      await move;

      expect(gameBoard.querySelectorAll('.special-fx')).toHaveLength(0);
      expect(gameBoard.querySelectorAll('.special-clearing-row, .special-clearing-col, .special-clearing-bomb, .special-spawn')).toHaveLength(0);
      expect(gameState.objectivesLeft.violin).toBe(16);
      expect(announce).toHaveBeenCalledWith(expect.stringContaining('Violin row line clear activated'));
    });

    test('keeps special effect durations under 400ms', () => {
      expect(SPECIAL_LINE_FX_DURATION_MS).toBeLessThan(400);
      expect(SPECIAL_BOMB_FX_DURATION_MS).toBeLessThan(400);
      expect(SPECIAL_SPAWN_DURATION_MS).toBeLessThan(400);
    });
  });
});
