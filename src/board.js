
// Board and match logic
import {
  SYMBOL_TO_CLASS,
  SYMBOL_TO_NAME,
  SPECIAL_TYPES,
  SPECIAL_TO_CLASS,
  SPECIAL_TO_LABEL
} from './constants.js';
import { prefersReducedMotion } from './utils.js';

/**
 * Creates a tile data object.
 * @param {string} [symbol]
 * @param {string|null} [special]
 * @returns {{symbol: string, special: string|null}}
 */
export function createTile(symbol = '', special = null) {
  return { symbol, special: special || null };
}

/**
 * Reads tile data { symbol, special } from a board cell element.
 * @param {HTMLElement} cell
 * @returns {{symbol: string, special: string|null}}
 */
export function getTileData(cell) {
  return {
    symbol: (cell?.textContent || '').trim(),
    special: cell?.dataset?.special || null
  };
}

/**
 * Writes tile data { symbol, special } to a board cell element and refreshes classes/labels.
 * @param {HTMLElement} cell
 * @param {{symbol: string, special: string|null}} tile
 */
export function setTileData(cell, tile) {
  if (!cell) {return;}
  const symbol = tile?.symbol || '';
  const special = symbol && tile?.special ? tile.special : null;
  cell.textContent = symbol;
  if (cell.dataset) {
    if (special) {
      cell.dataset.special = special;
    } else {
      delete cell.dataset.special;
    }
  }
  updateCellClass(cell);
}

/**
 * Applies the symbol-specific and special classes + aria-label to a cell, clearing any prior ones.
 * @param {HTMLElement} cell
 */
export function updateCellClass(cell) {
  Object.values(SYMBOL_TO_CLASS).forEach(cls => cell.classList.remove(cls));
  cell.classList.remove('cell-special', ...Object.values(SPECIAL_TO_CLASS));

  const { symbol, special } = getTileData(cell);
  const symbolClass = SYMBOL_TO_CLASS[symbol];
  if (symbolClass) {cell.classList.add(symbolClass);}

  const specialClass = symbol && special ? SPECIAL_TO_CLASS[special] : null;
  if (specialClass) {
    cell.classList.add('cell-special', specialClass);
  }

  const parent = cell.parentElement;
  if (parent) {
    const cells = Array.from(parent.children);
    const index = cells.indexOf(cell);
    const boardSize = Math.ceil(Math.sqrt(cells.length));

    if (index !== -1 && boardSize > 0) {
      const row = cell.dataset.row !== undefined
        ? Number(cell.dataset.row) + 1
        : Math.floor(index / boardSize) + 1;
      const col = cell.dataset.col !== undefined
        ? Number(cell.dataset.col) + 1
        : (index % boardSize) + 1;
      const name = symbol ? (SYMBOL_TO_NAME[symbol] || 'Unknown instrument') : 'Empty';
      const specialLabel = symbol && special ? SPECIAL_TO_LABEL[special] : '';
      const tileDesc = specialLabel ? `${name}, ${specialLabel}` : name;
      cell.setAttribute('aria-label', `Game tile: ${tileDesc}, row ${row}, column ${col}`);
    }
  }
}

/**
 * Returns all cell elements from the game board.
 * @param {HTMLElement} gameBoard
 * @returns {HTMLElement[]}
 */
function getBoardCells(gameBoard) {
  const cells = Array.from(gameBoard.querySelectorAll('.cell'));
  return cells.length > 0 ? cells : Array.from(gameBoard.children);
}


/**
 * Returns a 2D grid of cell elements.
 * @param {HTMLElement} gameBoard
 * @param {number} BOARD_SIZE
 * @returns {HTMLElement[][]}
 */
export function getCellGrid(gameBoard, BOARD_SIZE) {
  const allCells = getBoardCells(gameBoard);
  const grid = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    grid.push(allCells.slice(row * BOARD_SIZE, (row + 1) * BOARD_SIZE));
  }
  return grid;
}

function symbolOf(entry) {
  return typeof entry === 'string' ? entry : (entry?.symbol || '');
}

/**
 * Reads the board DOM into a 2D array of { symbol, special } tile objects.
 * Serves as the bridge between page elements and pure grid-based board logic.
 * @param {HTMLElement} gameBoard
 * @param {number} [boardSize]
 * @returns {{symbol: string, special: string|null}[][]}
 */
export function readGrid(gameBoard, boardSize) {
  const allCells = getBoardCells(gameBoard);
  const size = boardSize ?? Math.round(Math.sqrt(allCells.length));
  return getCellGrid(gameBoard, size).map(row => row.map(getTileData));
}

/**
 * Finds all straight horizontal and vertical match runs (3+ in a row) in a plain grid.
 * Accepts either string[][] or { symbol, special }[][] and never touches the DOM.
 * Each straight line is reported with its positions, direction, length, and symbol,
 * so T and L shapes score each straight line separately without merging into a 5-match.
 * @param {(string|{symbol: string, special?: string|null})[][]} grid
 * @returns {Array<{positions: {row: number, col: number}[], direction: 'horizontal'|'vertical', length: number, symbol: string}>}
 */
export function findMatches(grid) {
  const rows = grid.length;
  const matchedGroups = [];

  for (let row = 0; row < rows; row++) {
    const rowTiles = grid[row] || [];
    const cols = rowTiles.length;
    let col = 0;
    while (col <= cols - 3) {
      const symbol = symbolOf(rowTiles[col]);
      if (!symbol) { col++; continue; }
      let endCol = col + 1;
      while (endCol < cols && symbolOf(rowTiles[endCol]) === symbol) { endCol++; }
      const length = endCol - col;
      if (length >= 3) {
        const positions = [];
        for (let c = col; c < endCol; c++) { positions.push({ row, col: c }); }
        matchedGroups.push({ positions, direction: 'horizontal', length, symbol });
      }
      col = endCol;
    }
  }

  const maxCols = grid.reduce((max, row) => Math.max(max, (row || []).length), 0);
  for (let col = 0; col < maxCols; col++) {
    let row = 0;
    while (row <= rows - 3) {
      const symbol = symbolOf(grid[row]?.[col]);
      if (!symbol) { row++; continue; }
      let endRow = row + 1;
      while (endRow < rows && symbolOf(grid[endRow]?.[col]) === symbol) { endRow++; }
      const length = endRow - row;
      if (length >= 3) {
        const positions = [];
        for (let r = row; r < endRow; r++) { positions.push({ row: r, col }); }
        matchedGroups.push({ positions, direction: 'vertical', length, symbol });
      }
      row = endRow;
    }
  }

  return matchedGroups;
}

/**
 * Determines the special piece type produced by a match group, if any.
 * @param {{length: number, direction: string}|Array} match
 * @returns {string|null}
 */
export function getSpecialForMatch(match) {
  if (!match || Array.isArray(match) || match.length < 4) {return null;}
  if (match.length >= 5) {return SPECIAL_TYPES.COLOR_BOMB;}
  return match.direction === 'vertical'
    ? SPECIAL_TYPES.COL_CLEAR
    : SPECIAL_TYPES.ROW_CLEAR;
}


/**
 * Returns a random symbol that won't create an immediate match at (row, col).
 * @param {(string|{symbol: string})[][]} grid
 * @param {number} row
 * @param {number} col
 * @param {string[]} SYMBOLS
 * @returns {string}
 */
export function getSafeSymbol(grid, row, col, SYMBOLS) {
  const symbolAt = (r, c) => {
    const entry = grid[r]?.[c];
    return typeof entry === 'string' ? entry : entry?.symbol;
  };
  const forbiddenSymbols = new Set();
  if (col >= 2 && symbolAt(row, col - 1) === symbolAt(row, col - 2)) {forbiddenSymbols.add(symbolAt(row, col - 1));}
  if (row >= 2 && symbolAt(row - 1, col) === symbolAt(row - 2, col)) {forbiddenSymbols.add(symbolAt(row - 1, col));}
  const availableSymbols = SYMBOLS.filter(symbol => !forbiddenSymbols.has(symbol));
  return availableSymbols[Math.floor(Math.random() * availableSymbols.length)];
}


// Far more than a real board ever needs; it only keeps a bug from freezing the page.
const MAX_GENERATION_ATTEMPTS = 1000;

// Puts three equal symbols one swap away from a line of 3, on cells without a
// special piece and without making a ready line:
//   X X .
//   . . X
function placeNearMatch(tileGrid, SYMBOLS) {
  const directions = [(line, pos) => [line, pos], (line, pos) => [pos, line]];
  for (const cellAt of directions) {
    for (let line = 0; line + 1 < tileGrid.length; line++) {
      for (let pos = 0; pos + 2 < tileGrid.length; pos++) {
        const same = [cellAt(line, pos), cellAt(line, pos + 1), cellAt(line + 1, pos + 2)];
        const gap = cellAt(line, pos + 2);
        const before = [...same, gap].map(([row, col]) => tileGrid[row][col]);
        if (before.some(tile => tile.special)) {continue;}
        for (const symbol of SYMBOLS) {
          for (const other of SYMBOLS) {
            if (other === symbol) {continue;}
            same.forEach(([row, col]) => { tileGrid[row][col] = createTile(symbol); });
            tileGrid[gap[0]][gap[1]] = createTile(other);
            if (findMatches(tileGrid).length === 0) {return;}
          }
        }
        [...same, gap].forEach(([row, col], index) => { tileGrid[row][col] = before[index]; });
      }
    }
  }
}

/**
 * Generates a new game board with random symbols, ensuring at least one possible move.
 * @param {HTMLElement} gameBoard
 * @param {number} BOARD_SIZE
 * @param {string[]} SYMBOLS
 * @param {Function} getSafeSymbolFn
 * @param {Function} hasPossibleMovesFn
 * @param {Function} wireUpCellEvents
 * @param {{symbol: string, special: string|null}[]} [specialTiles] special pieces to carry over
 */
export function generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbolFn, hasPossibleMovesFn, wireUpCellEvents, specialTiles = []) {
  const specials = specialTiles.filter(tile => tile?.symbol && tile?.special);
  const positions = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      positions.push({ row, col });
    }
  }
  let attempts = 0;
  let hasMove;
  let hasImmediateMatch;
  let tileGrid;
  let lastGridWithoutLine;
  do {
    const grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
    const specialAt = new Map();

    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    specials.forEach((tile, index) => {
      const position = positions[index];
      if (!position) {return;}
      grid[position.row][position.col] = tile.symbol;
      specialAt.set(`${position.row},${position.col}`, tile);
    });

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (!specialAt.has(`${row},${col}`)) {grid[row][col] = getSafeSymbolFn(grid, row, col, SYMBOLS);}
      }
    }
    tileGrid = grid.map((symbols, row) => symbols.map((symbol, col) =>
      createTile(symbol, specialAt.get(`${row},${col}`)?.special || null)));
    // Check for at least one possible move and no ready-made matches
    hasMove = hasPossibleMovesFn(tileGrid);
    hasImmediateMatch = findMatches(tileGrid).length > 0;
    if (!hasImmediateMatch) {lastGridWithoutLine = tileGrid;}
    attempts++;
  } while ((!hasMove || hasImmediateMatch) && attempts < MAX_GENERATION_ATTEMPTS);

  if (!hasMove || hasImmediateMatch) {
    tileGrid = lastGridWithoutLine || tileGrid;
    placeNearMatch(tileGrid, SYMBOLS);
  }

  gameBoard.innerHTML = '';
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.draggable = true;
      cell.tabIndex = 0;
      cell.setAttribute('role', 'button');
      cell.dataset.row = row;
      cell.dataset.col = col;
      gameBoard.appendChild(cell);
      setTileData(cell, tileGrid[row][col]);
    }
  }
  // Always re-attach listeners after board generation
  if (typeof wireUpCellEvents === 'function') {
    wireUpCellEvents();
  }
}


/**
 * Finds one valid swap in a plain grid by swapping array entries.
 * Accepts either string[][] or { symbol, special }[][] and never touches the DOM.
 * Leaves the grid unchanged before returning.
 * @param {(string|{symbol: string, special?: string|null})[][]} grid
 * @returns {{from: {row: number, col: number}, to: {row: number, col: number}}|null}
 */
export function findPossibleMove(grid) {
  function specialOf(entry) {
    return typeof entry === 'string' ? null : (entry?.special || null);
  }

  function canActivatePair(tileA, tileB) {
    if (!symbolOf(tileA) || !symbolOf(tileB)) { return false; }
    const specialA = specialOf(tileA);
    const specialB = specialOf(tileB);
    if (specialA === SPECIAL_TYPES.COLOR_BOMB || specialB === SPECIAL_TYPES.COLOR_BOMB) {
      return true;
    }
    return Boolean(specialA && specialB);
  }

  function trySwapAndCheck(r1, c1, r2, c2) {
    const tileA = grid[r1]?.[c1];
    const tileB = grid[r2]?.[c2];
    if (tileA === undefined || tileB === undefined || tileA === null || tileB === null) { return false; }
    if (canActivatePair(tileA, tileB)) { return true; }
    // Swapping two identical symbols changes nothing, so it is not a move,
    // even when the tiles already sit in a ready-made line.
    if (symbolOf(tileA) === symbolOf(tileB)) { return false; }
    [grid[r1][c1], grid[r2][c2]] = [tileB, tileA];
    // Only a match that includes one of the swapped tiles counts: a line
    // that was already on the board must not make every swap look valid.
    const hasMatch = findMatches(grid).some(match =>
      match.positions.some(({ row, col }) =>
        (row === r1 && col === c1) || (row === r2 && col === c2)));
    [grid[r1][c1], grid[r2][c2]] = [tileA, tileB];
    return hasMatch;
  }

  for (let row = 0; row < grid.length; row++) {
    const rowTiles = grid[row] || [];
    for (let col = 0; col < rowTiles.length; col++) {
      if (col + 1 < rowTiles.length && trySwapAndCheck(row, col, row, col + 1)) {
        return { from: { row, col }, to: { row, col: col + 1 } };
      }
      if (row + 1 < grid.length && trySwapAndCheck(row, col, row + 1, col)) {
        return { from: { row, col }, to: { row: row + 1, col } };
      }
    }
  }
  return null;
}

/**
 * Checks if there is at least one possible move in a plain grid.
 * Accepts either string[][] or { symbol, special }[][] and never touches the DOM.
 * @param {(string|{symbol: string, special?: string|null})[][]} grid
 * @returns {boolean}
 */
export function hasPossibleMoves(grid) {
  return findPossibleMove(grid) !== null;
}


/**
 * Reshuffles the board if no moves are possible, preserving special pieces.
 * @param {HTMLElement} gameBoard
 * @param {number} BOARD_SIZE
 * @param {string[]} SYMBOLS
 * @param {Function} getSafeSymbolFn
 * @param {Function} hasPossibleMovesFn
 * @param {Function} wireUpCellEvents
 */
export function reshuffleBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbolFn, hasPossibleMovesFn, wireUpCellEvents) {
  const allCells = getBoardCells(gameBoard);
  const tiles = allCells.map(getTileData).filter(tile => tile.symbol !== '');
  let attempts = 0;
  let hasMove;
  let hasReadyMatch;
  do {
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    allCells.forEach((cell, idx) => {
      setTileData(cell, tiles[idx] || createTile());
    });
    attempts++;
    if (attempts > 20) {
      const specialTiles = tiles.filter(tile => tile.special);
      generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbolFn, hasPossibleMovesFn, wireUpCellEvents, specialTiles);
      break;
    }
    // Keep shuffling while the shuffle itself made a line of 3 or left the
    // board with no real move, so a reshuffled board starts clean.
    const tileGrid = readGrid(gameBoard, BOARD_SIZE);
    hasMove = hasPossibleMovesFn(tileGrid);
    hasReadyMatch = findMatches(tileGrid).length > 0;
  } while (hasReadyMatch || !hasMove);
  if (typeof wireUpCellEvents === 'function') {
    wireUpCellEvents();
  }
}


export function clearDropClasses(gameBoard) {
  if (!gameBoard) {return;}
  getBoardCells(gameBoard).forEach(cell => {
    cell.classList.remove('dropping', 'cell-refill');
    cell.style?.removeProperty('--fall-rows');
  });
}

/**
 * Drops { symbol, special } tiles down to fill empty spaces and refills the board after matches.
 * Records fall distance (--fall-rows) and dropping/refill classes unless reduced motion is active.
 * @param {HTMLElement} gameBoard
 * @param {number} BOARD_SIZE
 * @param {string[]} SYMBOLS
 * @param {Function} getSafeSymbolFn
 */
export function dropAndRefill(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbolFn) {
  const cellGrid = getCellGrid(gameBoard, BOARD_SIZE);
  const tileGrid = cellGrid.map(row => row.map(getTileData));
  const allCells = getBoardCells(gameBoard);
  const fallDistances = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(0));
  const refillFlags = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(false));

  for (let col = 0; col < BOARD_SIZE; col++) {
    let emptySpots = 0;
    for (let row = BOARD_SIZE - 1; row >= 0; row--) {
      if (!tileGrid[row][col]?.symbol) {
        emptySpots++;
      } else if (emptySpots > 0) {
        tileGrid[row + emptySpots][col] = tileGrid[row][col];
        fallDistances[row + emptySpots][col] = emptySpots;
        tileGrid[row][col] = createTile();
      }
    }
    for (let row = 0; row < emptySpots; row++) {
      const symbol = getSafeSymbolFn(
        tileGrid.map(r => r.map(t => t.symbol)),
        row,
        col,
        SYMBOLS
      );
      tileGrid[row][col] = createTile(symbol, null);
      fallDistances[row][col] = emptySpots;
      refillFlags[row][col] = true;
    }
  }

  const animate = !prefersReducedMotion();

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = cellGrid[row]?.[col];
      if (!cell) {continue;}
      if (cell.dataset && cell.dataset.row === undefined) {
        const index = allCells.indexOf(cell);
        cell.dataset.row = Math.floor(index / BOARD_SIZE);
        cell.dataset.col = index % BOARD_SIZE;
      }
      setTileData(cell, tileGrid[row][col]);
      cell.classList.remove('dropping', 'cell-refill');
      cell.style?.removeProperty('--fall-rows');
      const fallRows = fallDistances[row][col];
      if (animate && fallRows > 0) {
        cell.style?.setProperty('--fall-rows', String(fallRows));
        cell.classList.add('dropping');
        if (refillFlags[row][col]) {
          cell.classList.add('cell-refill');
        }
      }
    }
  }
}

