// board.test.js - Unit tests for board.js
// Add your tests here
import {
  getSafeSymbol,
  readGrid,
  findMatches,
  findMatchesInGrid,
  getSpecialForMatch,
  createTile,
  getTileData,
  setTileData,
  dropAndRefill,
  hasPossibleMoves,
  generateGameBoard,
  updateCellClass,
  reshuffleBoard
} from '../src/board.js';
import {
  BOARD_SIZE,
  SYMBOLS,
  SYMBOL_TO_CLASS,
  SYMBOL_TO_NAME,
  SPECIAL_TYPES,
  SPECIAL_TO_CLASS
} from '../src/constants.js';

describe('board', () => {
  test('findMatches identifies horizontal and vertical matches on a plain string grid', () => {
    const grid = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill('A'));
    const matches = findMatches(grid);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].positions[0]).toEqual({ row: 0, col: 0 });
  });

  test('dropAndRefill drops symbols and refills the board', () => {
    const gameBoard = document.createElement('div');
    for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
      const cell = document.createElement('div');
      cell.textContent = i < BOARD_SIZE ? 'A' : '';
      gameBoard.appendChild(cell);
    }
    dropAndRefill(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol);
    for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
      expect(gameBoard.children[i].textContent).not.toBe('');
    }
  });

  test('hasPossibleMoves returns true when moves are available on a plain string grid', () => {
    const grid = Array.from({ length: BOARD_SIZE }, (_row, row) =>
      Array.from({ length: BOARD_SIZE }, (_col, col) => SYMBOLS[(row + col) % SYMBOLS.length])
    );
    // Swapping the 'B' at (0, 2) with the 'A' below it completes A A A.
    grid[0][0] = 'A';
    grid[0][1] = 'A';
    grid[0][2] = 'B';
    grid[1][2] = 'A';
    const snapshot = grid.map(row => [...row]);
    expect(hasPossibleMoves(grid)).toBe(true);
    expect(grid).toEqual(snapshot);
  });

  test('generateGameBoard creates a board with no initial matches', () => {
    const gameBoard = document.createElement('div');
    generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => {});
    const matches = findMatches(readGrid(gameBoard, BOARD_SIZE));
    expect(matches.length).toBe(0);
  });

  test ('dropAndRefill fills empty cells with new symbols', () => {
    const gameBoard = document.createElement('div');
    for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
      const cell = document.createElement('div');
      cell.textContent = i < BOARD_SIZE ? 'A' : '';
      gameBoard.appendChild(cell);
    }
    dropAndRefill(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol);
    for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
      expect(gameBoard.children[i].textContent).not.toBe('');
    }
  });

  test ('hasPossibleMoves returns false when no moves are available on a plain string grid', () => {
    const grid = Array.from({ length: BOARD_SIZE }, (_row, row) =>
      Array.from({ length: BOARD_SIZE }, (_col, col) => SYMBOLS[(row + col) % SYMBOLS.length])
    );
    const snapshot = grid.map(row => [...row]);
    expect(hasPossibleMoves(grid)).toBe(false);
    expect(grid).toEqual(snapshot);
  });

  test('readGrid bridges board DOM tiles to a 2D tile grid preserving specials', () => {
    const gameBoard = document.createElement('div');
    const tiles = [
      createTile('🎻', SPECIAL_TYPES.ROW_CLEAR),
      createTile('🎹'),
      createTile('🥁'),
      createTile('🎷')
    ];
    tiles.forEach((tile, idx) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = Math.floor(idx / 2);
      cell.dataset.col = idx % 2;
      gameBoard.appendChild(cell);
      setTileData(cell, tile);
    });

    expect(readGrid(gameBoard)).toEqual([
      [tiles[0], tiles[1]],
      [tiles[2], tiles[3]]
    ]);
  }); 

  test('board rendering and cell classes are correct after generateGameBoard', () => {
    const gameBoard = document.createElement('div');
    generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => {});
    for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
      const cell = gameBoard.children[i];
      expect(SYMBOLS).toContain(cell.textContent);
      // Check that the correct class is applied based on the symbol
      const symbolClassMap = {
        '🎻': 'cell-violin',
        '🎹': 'cell-piano',
        '🎺': 'cell-trumpet',
        '🥁': 'cell-drum',
        '🎷': 'cell-saxophone',
        '🎵': 'cell-musicalnote'
      };
      const expectedClass = symbolClassMap[cell.textContent];
      if (expectedClass) {
        expect(cell.classList.contains(expectedClass)).toBe(true);
      }
    }
  });

  test('cells have correct aria labels for accessibility', () => {
    const gameBoard = document.createElement('div');    
    generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => {});
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const idx = row * BOARD_SIZE + col;
        const cell = gameBoard.children[idx];
        const expectedLabel = `Game tile: ${SYMBOL_TO_NAME[cell.textContent]}, row ${row + 1}, column ${col + 1}`;
        expect(cell.getAttribute('aria-label')).toBe(expectedLabel);
      }
    }
  });
});

describe('updateCellClass', () => {
  test('adds the matching symbol class', () => {
    const cell = document.createElement('div');
    cell.textContent = '🎻';
    updateCellClass(cell);
    expect(cell.classList.contains(SYMBOL_TO_CLASS['🎻'])).toBe(true);
  });

  test('removes a stale symbol class before applying the new one', () => {
    const cell = document.createElement('div');
    cell.classList.add(SYMBOL_TO_CLASS['🎻']);
    cell.textContent = '🥁';
    updateCellClass(cell);
    expect(cell.classList.contains(SYMBOL_TO_CLASS['🎻'])).toBe(false);
    expect(cell.classList.contains(SYMBOL_TO_CLASS['🥁'])).toBe(true);
  });

  test('leaves no symbol class for an empty cell', () => {
    const cell = document.createElement('div');
    cell.classList.add(SYMBOL_TO_CLASS['🎷']);
    cell.textContent = '';
    updateCellClass(cell);
    expect(Object.values(SYMBOL_TO_CLASS).some(cls => cell.classList.contains(cls))).toBe(false);
  });
});

describe('reshuffleBoard', () => {
  function buildBoard(symbols) {
    const gameBoard = document.createElement('div');
    symbols.forEach(symbol => {
      const cell = document.createElement('div');
      cell.textContent = symbol;
      gameBoard.appendChild(cell);
    });
    return gameBoard;
  }

  test('shuffles the existing symbols in place once a possible move exists', () => {
    const symbols = ['A', 'B', 'C', 'D', 'E', 'F'];
    const gameBoard = buildBoard(symbols);
    const wireUpCellEvents = jest.fn();
    const alwaysHasMoves = jest.fn(() => true);

    reshuffleBoard(gameBoard, 2, SYMBOLS, getSafeSymbol, alwaysHasMoves, wireUpCellEvents);

    // Same multiset of symbols, just reordered - not regenerated.
    const after = Array.from(gameBoard.children).map(c => c.textContent);
    expect(after.slice().sort()).toEqual(symbols.slice().sort());
    expect(wireUpCellEvents).toHaveBeenCalledTimes(1);
    expect(alwaysHasMoves).toHaveBeenCalledTimes(1);
  });

  test('falls back to generating a fresh board after 20 failed shuffle attempts', () => {
    const gameBoard = buildBoard(['A', 'B', 'C', 'D']);
    const neverHasMoves = jest.fn(() => false);

    reshuffleBoard(gameBoard, 2, SYMBOLS, getSafeSymbol, neverHasMoves, () => {});

    // generateGameBoard replaces the board with a fresh 2x2 grid drawn from
    // SYMBOLS, not the original placeholder letters - proof the fallback ran.
    expect(gameBoard.children.length).toBe(4);
    Array.from(gameBoard.children).forEach(cell => {
      expect(SYMBOLS).toContain(cell.textContent);
    });
  });

  test('fallback keeps every special piece on the regenerated board', () => {
    const tiles = [
      createTile('🎻', SPECIAL_TYPES.COLOR_BOMB),
      createTile('🎹', SPECIAL_TYPES.ROW_CLEAR),
      createTile('🥁'),
      createTile('🎷'),
      createTile('🎺'),
      createTile('🎵'),
      createTile('🎻'),
      createTile('🎹'),
      createTile('🥁')
    ];
    const gameBoard = document.createElement('div');
    tiles.forEach(tile => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      gameBoard.appendChild(cell);
      setTileData(cell, tile);
    });

    let calls = 0;
    const noMoveUntilFallback = jest.fn(() => {
      calls++;
      return calls > 21;
    });

    reshuffleBoard(gameBoard, 3, SYMBOLS, getSafeSymbol, noMoveUntilFallback, () => {});

    const after = Array.from(gameBoard.children).map(getTileData);
    expect(after.filter(t => t.special === SPECIAL_TYPES.COLOR_BOMB)).toHaveLength(1);
    expect(after.filter(t => t.special === SPECIAL_TYPES.ROW_CLEAR)).toHaveLength(1);
    const afterGrid = readGrid(gameBoard, 3);
    expect(findMatches(afterGrid)).toHaveLength(0);
    expect(hasPossibleMoves(afterGrid)).toBe(true);
  });

  test('hasPossibleMoves is false for a ready-made line with no real move', () => {
    // The A A A line is already made; swapping two of its identical tiles
    // changes nothing, and no other swap creates a match.
    const grid = [
      ['A', 'A', 'A', 'B'],
      ['C', 'D', 'E', 'C'],
      ['D', 'E', 'C', 'D'],
      ['E', 'C', 'D', 'E']
    ];
    expect(findMatches(grid)).toHaveLength(1);
    expect(hasPossibleMoves(grid)).toBe(false);
  });

  test('reshuffled board has no ready-made match and has a possible move', () => {
    const gameBoard = document.createElement('div');
    generateGameBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => {});
    for (let i = 0; i < 5; i++) {
      reshuffleBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => {});
      const grid = readGrid(gameBoard, BOARD_SIZE);
      expect(findMatches(grid)).toHaveLength(0);
      expect(hasPossibleMoves(grid)).toBe(true);
    }
  });

  test('does not throw when no wireUpCellEvents callback is provided', () => {
    const gameBoard = buildBoard(['A', 'B', 'C', 'D']);
    expect(() => {
      reshuffleBoard(gameBoard, 2, SYMBOLS, getSafeSymbol, () => true, undefined);
    }).not.toThrow();
  });
});


describe('dynamic tile accessibility labels', () => {
  test('updates the readable instrument name and position when a tile changes', () => {
    const board = document.createElement('div');
    const first = document.createElement('div');
    const second = document.createElement('div');
    first.className = second.className = 'cell';
    first.textContent = '🎻';
    second.textContent = '🎹';
    board.append(first, second);

    updateCellClass(first);
    updateCellClass(second);
    expect(first.getAttribute('aria-label')).toBe('Game tile: Violin, row 1, column 1');
    expect(second.getAttribute('aria-label')).toBe('Game tile: Piano, row 1, column 2');

    first.textContent = '🎺';
    updateCellClass(first);
    expect(first.getAttribute('aria-label')).toBe('Game tile: Trumpet, row 1, column 1');
  });

  test('labels empty and unknown symbols safely', () => {
    const board = document.createElement('div');
    const cell = document.createElement('div');
    cell.className = 'cell';
    board.appendChild(cell);

    updateCellClass(cell);
    expect(cell.getAttribute('aria-label')).toBe('Game tile: Empty, row 1, column 1');

    cell.textContent = '❓';
    expect(() => updateCellClass(cell)).not.toThrow();
    expect(cell.getAttribute('aria-label')).toBe('Game tile: Unknown instrument, row 1, column 1');
  });

  test('dropAndRefill keeps labels synchronized with current symbols and positions', () => {
    const board = document.createElement('div');
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.textContent = i < 3 ? '' : SYMBOLS[i % SYMBOLS.length];
      board.appendChild(cell);
    }

    dropAndRefill(board, 3, SYMBOLS, () => '🎻');

    Array.from(board.children).forEach((cell, index) => {
      const row = Math.floor(index / 3) + 1;
      const col = index % 3 + 1;
      expect(cell.getAttribute('aria-label')).toBe(
        `Game tile: ${SYMBOL_TO_NAME[cell.textContent]}, row ${row}, column ${col}`
      );
    });
  });
});

describe('tile data, match shapes, and special pieces', () => {
  function makeBoardFromGrid(rows) {
    const size = rows.length;
    const board = document.createElement('div');
    rows.forEach((row, r) => {
      row.forEach((entry, c) => {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.row = r;
        cell.dataset.col = c;
        board.appendChild(cell);
        const tile = typeof entry === 'string' ? createTile(entry, null) : entry;
        setTileData(cell, tile);
      });
    });
    return { board, size };
  }

  test('findMatches returns length, direction, symbol, and positions for straight matches', () => {
    const grid = [
      ['🎻', '🎻', '🎻', '🎻', '🎹'],
      ['🎹', '🥁', '🎷', '🎺', '🎹'],
      ['🎺', '🥁', '🎵', '🎻', '🎹'],
      ['🎷', '🥁', '🎹', '🎺', '🎹'],
      ['🎵', '🥁', '🎷', '🎻', '🎹'],
    ];

    const matches = findMatches(grid);
    const horizontal = matches.find(m => m.direction === 'horizontal');
    const verticals = matches.filter(m => m.direction === 'vertical');

    expect(horizontal).toBeDefined();
    expect(horizontal.length).toBe(4);
    expect(horizontal.symbol).toBe('🎻');
    expect(horizontal.positions).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 0, col: 3 },
    ]);
    expect(horizontal.cells).toBeUndefined();
    expect(getSpecialForMatch(horizontal)).toBe(SPECIAL_TYPES.ROW_CLEAR);

    expect(verticals).toHaveLength(2);
    const drumMatch = verticals.find(m => m.symbol === '🥁');
    const pianoMatch = verticals.find(m => m.symbol === '🎹');
    expect(drumMatch.length).toBe(4);
    expect(getSpecialForMatch(drumMatch)).toBe(SPECIAL_TYPES.COL_CLEAR);
    expect(pianoMatch.length).toBe(5);
    expect(getSpecialForMatch(pianoMatch)).toBe(SPECIAL_TYPES.COLOR_BOMB);
  });

  test('T and L shapes report each straight 3-match independently and create no special piece', () => {
    const tGrid = [
      ['🎻', '🎻', '🎻', '🎹'],
      ['🥁', '🎻', '🎷', '🎹'],
      ['🎺', '🎻', '🎵', '🥁'],
      ['🎹', '🥁', '🎷', '🎺'],
    ].map(r => r.map(s => createTile(s)));

    const matches = findMatchesInGrid(tGrid);
    expect(matches).toHaveLength(2);
    expect(matches.every(m => m.length === 3)).toBe(true);
    expect(matches.every(m => getSpecialForMatch(m) === null)).toBe(true);
  });

  test('setTileData applies special classes and accessible aria-labels', () => {
    const { board } = makeBoardFromGrid([
      [
        createTile('🎻', SPECIAL_TYPES.ROW_CLEAR),
        createTile('🎹', SPECIAL_TYPES.COL_CLEAR),
        createTile('🎺', SPECIAL_TYPES.COLOR_BOMB),
      ],
      [createTile('🥁'), createTile('🎷'), createTile('🎵')],
      [createTile('🎻'), createTile('🎹'), createTile('🎺')],
    ]);

    const [rowClear, colClear, colorBomb] = Array.from(board.children);
    expect(rowClear.classList.contains('cell-special')).toBe(true);
    expect(rowClear.classList.contains(SPECIAL_TO_CLASS[SPECIAL_TYPES.ROW_CLEAR])).toBe(true);
    expect(rowClear.getAttribute('aria-label')).toBe('Game tile: Violin, row line clear, row 1, column 1');

    expect(colClear.classList.contains(SPECIAL_TO_CLASS[SPECIAL_TYPES.COL_CLEAR])).toBe(true);
    expect(colClear.getAttribute('aria-label')).toBe('Game tile: Piano, column line clear, row 1, column 2');

    expect(colorBomb.classList.contains(SPECIAL_TO_CLASS[SPECIAL_TYPES.COLOR_BOMB])).toBe(true);
    expect(colorBomb.getAttribute('aria-label')).toBe('Game tile: Trumpet, clear all, row 1, column 3');
  });

  test('dropAndRefill preserves special properties on falling tiles', () => {
    const { board, size } = makeBoardFromGrid([
      [createTile('🎻', SPECIAL_TYPES.ROW_CLEAR), createTile('🎹'), createTile('🥁')],
      [createTile(''), createTile('🎷'), createTile('🎺')],
      [createTile(''), createTile('🎵'), createTile('🎹')],
    ]);

    dropAndRefill(board, size, SYMBOLS, () => '🎷');

    const bottomLeft = board.children[2 * size + 0];
    expect(getTileData(bottomLeft)).toEqual({
      symbol: '🎻',
      special: SPECIAL_TYPES.ROW_CLEAR
    });
    expect(bottomLeft.classList.contains(SPECIAL_TO_CLASS[SPECIAL_TYPES.ROW_CLEAR])).toBe(true);
  });

  test('hasPossibleMoves returns true when a color-bomb or two specials are adjacent', () => {
    const bombGrid = [
      [createTile('🎻', SPECIAL_TYPES.COLOR_BOMB), createTile('🎹'), createTile('🥁')],
      [createTile('🎷'), createTile('🎺'), createTile('🎵')],
      [createTile('🎻'), createTile('🎹'), createTile('🥁')],
    ];
    expect(hasPossibleMoves(bombGrid)).toBe(true);

    const pairGrid = [
      [createTile('🎻', SPECIAL_TYPES.ROW_CLEAR), createTile('🎹', SPECIAL_TYPES.COL_CLEAR), createTile('🥁')],
      [createTile('🎷'), createTile('🎺'), createTile('🎵')],
      [createTile('🎻'), createTile('🎹'), createTile('🥁')],
    ];
    expect(hasPossibleMoves(pairGrid)).toBe(true);
  });

  test('reshuffleBoard preserves special pieces', () => {
    const { board, size } = makeBoardFromGrid([
      [createTile('🎻', SPECIAL_TYPES.COLOR_BOMB), createTile('🎹'), createTile('🥁')],
      [createTile('🎷'), createTile('🎺'), createTile('🎵')],
      [createTile('🎻'), createTile('🎹'), createTile('🥁')],
    ]);

    reshuffleBoard(board, size, SYMBOLS, getSafeSymbol, () => true, () => {});
    const tiles = Array.from(board.children).map(getTileData);
    expect(tiles.some(t => t.special === SPECIAL_TYPES.COLOR_BOMB)).toBe(true);
  });

  test('dropAndRefill sets dropping, cell-refill, and --fall-rows based on rows fallen', () => {
    const { board, size } = makeBoardFromGrid([
      [createTile('🎻'), createTile('🎹'), createTile('🥁')],
      [createTile(''), createTile('🎷'), createTile('🎺')],
      [createTile(''), createTile('🎵'), createTile('🎹')],
    ]);

    dropAndRefill(board, size, SYMBOLS, () => '🎷');

    // Col 0: bottom tile fell 2 rows from row 0; top two rows are newly refilled (2 rows from above)
    const col0Row0 = board.children[0 * size + 0];
    const col0Row1 = board.children[1 * size + 0];
    const col0Row2 = board.children[2 * size + 0];
    expect(col0Row2.classList.contains('dropping')).toBe(true);
    expect(col0Row2.classList.contains('cell-refill')).toBe(false);
    expect(col0Row2.style.getPropertyValue('--fall-rows')).toBe('2');

    expect(col0Row0.classList.contains('dropping')).toBe(true);
    expect(col0Row0.classList.contains('cell-refill')).toBe(true);
    expect(col0Row0.style.getPropertyValue('--fall-rows')).toBe('2');

    expect(col0Row1.classList.contains('dropping')).toBe(true);
    expect(col0Row1.classList.contains('cell-refill')).toBe(true);
    expect(col0Row1.style.getPropertyValue('--fall-rows')).toBe('2');

    // Col 1 had no gaps, so its tiles did not move
    const col1Row2 = board.children[2 * size + 1];
    expect(col1Row2.classList.contains('dropping')).toBe(false);
    expect(col1Row2.style.getPropertyValue('--fall-rows')).toBe('');
  });

  test('dropAndRefill adds no motion classes when prefers-reduced-motion is reduce', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn(() => ({ matches: true }));
    try {
      const { board, size } = makeBoardFromGrid([
        [createTile('🎻'), createTile('🎹'), createTile('🥁')],
        [createTile(''), createTile('🎷'), createTile('🎺')],
        [createTile(''), createTile('🎵'), createTile('🎹')],
      ]);

      dropAndRefill(board, size, SYMBOLS, () => '🎷');

      Array.from(board.children).forEach(cell => {
        expect(cell.classList.contains('dropping')).toBe(false);
        expect(cell.classList.contains('cell-refill')).toBe(false);
        expect(cell.style.getPropertyValue('--fall-rows')).toBe('');
      });
    } finally {
      if (originalMatchMedia === undefined) {
        delete window.matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    }
  });
});
