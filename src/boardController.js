// boardController.js - Handles board swapping and match resolution logic
import { swapCellContents, scoreForMatch } from './game.js';
import { getLevelConfig } from './levels.js';
import {
  findMatches,
  dropAndRefill,
  findPossibleMove,
  hasPossibleMoves,
  updateCellClass,
  getSafeSymbol,
  getCellGrid,
  readGrid,
  getTileData,
  setTileData,
  createTile,
  getSpecialForMatch,
  clearDropClasses
} from './board.js';
import { updateMovesDisplay, updateScoreDisplay, updateObjectiveCounters, updateTotalScoreDisplay } from './ui.js';
import { gameState, isZenMode, isReplayMode, clearSelectedCell } from './gameState.js';
import {
  BOARD_SIZE,
  SYMBOLS,
  SYMBOL_TO_NAME,
  SPECIAL_TYPES,
  COMBO_CLEARS,
  SPECIAL_TO_LABEL,
  SPECIAL_BONUS,
  SPECIAL_TILE_BONUS,
  ZEN_MILESTONES,
  ZEN_MILESTONE_STEP,
  ZEN_MILESTONE_DURATION_MS,
  SWAP_DURATION_MS,
  MATCH_CLEAR_DURATION_MS,
  TILE_DROP_DURATION_MS,
  SPECIAL_LINE_FX_DURATION_MS,
  SPECIAL_BOMB_FX_DURATION_MS,
  SPECIAL_SPAWN_DURATION_MS,
  SHUFFLE_MESSAGE_DURATION_MS,
  COMBO_WORD_DURATION_MS,
  KEEP_GOING_MOVES,
  HINT_IDLE_DELAY_MS
} from './constants.js';
import { wireUpCellEvents } from './events.js';
import { boardEventHandlers } from './boardEventHandlers.js';
import { autoSaveProgress, endZenSession } from './gameController.js';
import { announce, formatScore, prefersReducedMotion } from './utils.js';
import {
  recordSwap,
  recordMatchInfo,
  recordMatchGroup,
  recordChain,
  recordComboStat,
  recordTilesMatched,
  recordClearAll,
  evaluateAchievements
} from './achievements.js';
import { pauseTimerForModal } from './timer.js';
import { openModal } from './modal.js';
import {
  confirmNextLevelBtn,
  confirmRestartBtn,
  keepGoingKeepBtn,
  keepGoingDescription,
  keepGoingModal,
  restartLevelModal,
  objectiveCounters
} from './domElements.js';

// These will be injected from script.js
let gameBoard, movesDisplay, scoreDisplay, totalScoreDisplay, matchesDisplay, openConfirmHomeModal;
let hintTimeoutId = null;
let hintTrackingEnabled = false;

function isAnyModalOpen() {
  return Boolean(document.querySelector('.modal:not(.hidden), dialog[open], .tutorial-overlay'));
}

function canShowHint() {
  if (!gameBoard || gameBoard.classList.contains('hidden')) { return false; }
  const container = document.getElementById('game-board-container');
  if (container && container.classList.contains('hidden')) { return false; }
  if (gameState.isResolving || gameState.isTransitioning || gameState.levelComplete) { return false; }
  if (!gameState.timerActive || gameState.timerPaused || gameState.modalTimerPaused) { return false; }
  if (!isZenMode() && gameState.movesLeft <= 0) { return false; }
  if (document.hidden || isAnyModalOpen()) { return false; }
  return true;
}

function formatHintAnnouncement(fromCell, move) {
  const { symbol } = getTileData(fromCell);
  const instrument = (SYMBOL_TO_NAME[symbol] || 'tile').toLowerCase();
  const row = move.from.row + 1;
  const col = move.from.col + 1;
  const dr = move.to.row - move.from.row;
  const dc = move.to.col - move.from.col;
  let direction = 'next to it';
  if (dc === 1) { direction = 'to its right'; }
  else if (dc === -1) { direction = 'to its left'; }
  else if (dr === 1) { direction = 'below it'; }
  else if (dr === -1) { direction = 'above it'; }
  return `Hint: swap the ${instrument} in row ${row}, column ${col} with the tile ${direction}.`;
}

function clearHint() {
  gameBoard?.querySelectorAll('.hint').forEach(el => el.classList.remove('hint'));
}

function stopHintTimer() {
  if (hintTimeoutId !== null) {
    clearTimeout(hintTimeoutId);
    hintTimeoutId = null;
  }
  clearHint();
}

function showIdleHint() {
  if (!canShowHint()) { return false; }
  const grid = readGrid(gameBoard, BOARD_SIZE);
  const move = findPossibleMove(grid);
  if (!move) { return false; }
  const cellGrid = getCellGrid(gameBoard, BOARD_SIZE);
  const fromCell = cellGrid[move.from.row]?.[move.from.col];
  const toCell = cellGrid[move.to.row]?.[move.to.col];
  if (!fromCell || !toCell) { return false; }
  clearHint();
  fromCell.classList.add('hint');
  toCell.classList.add('hint');
  announce(formatHintAnnouncement(fromCell, move));
  return true;
}

function resetHintTimer() {
  stopHintTimer();
  if (!canShowHint()) { return; }
  hintTimeoutId = setTimeout(() => {
    hintTimeoutId = null;
    showIdleHint();
  }, HINT_IDLE_DELAY_MS);
}

function setHintTrackingEnabled(enabled) {
  hintTrackingEnabled = Boolean(enabled);
  if (!hintTrackingEnabled) {
    stopHintTimer();
  }
}

// A swap captures the session it started in. Navigation (Home) or ending a
// Zen session invalidates that session while the swap is still awaiting
// animation; the continuation must then abort all bookkeeping rather than
// read the *new* mode and treat a stale Zen result as a level move.
function captureSwapSession() {
  return {
    sessionId: gameState.sessionId || 0,
    mode: gameState.mode,
    level: gameState.level
  };
}

function isStaleSwap(session) {
  return Boolean(session) && (
    session.sessionId !== (gameState.sessionId || 0) ||
    session.mode !== gameState.mode ||
    session.level !== gameState.level
  );
}

/**
 * Injects DOM and UI dependencies for the board controller.
 * @param {Object} deps
 */
export function setBoardControllerDeps(deps) {
  gameBoard = deps.gameBoard;
  movesDisplay = deps.movesDisplay;
  scoreDisplay = deps.scoreDisplay;
  totalScoreDisplay = deps.totalScoreDisplay;
  matchesDisplay = deps.matchesDisplay;
  openConfirmHomeModal = deps.openConfirmHomeModal;
}

function getGroupCells(group, cellGrid) {
  if (Array.isArray(group)) { return group; }
  return group.positions.map(({ row, col }) => cellGrid[row][col]);
}

function getAllBoardCells() {
  return Array.from(gameBoard.querySelectorAll('.cell'));
}

function findCellPosition(cellGrid, target) {
  for (let row = 0; row < cellGrid.length; row++) {
    const rowCells = cellGrid[row];
    for (let col = 0; col < rowCells.length; col++) {
      if (rowCells[col] === target) { return { row, col }; }
    }
  }
  return null;
}

/**
 * Expands a set of matched/triggered cells by activating any special pieces
 * and chaining into additional specials hit along the way.
 */
function collectSpecialClears(initialCells, initialQueue, cellGrid, allCells, preActivated = []) {
  const cellsToClear = new Set(initialCells);
  const activatedSet = new Set(preActivated);
  const activatedSpecials = [];
  const queue = [...initialQueue];

  while (queue.length > 0) {
    const item = queue.shift();
    const cell = item.cell;
    if (activatedSet.has(cell)) { continue; }

    const tile = getTileData(cell);
    const special = item.special || tile.special;

    activatedSet.add(cell);
    const pos = findCellPosition(cellGrid, cell);
    const affected = [];
    if (special === COMBO_CLEARS.BOARD) {
      allCells.forEach(c => {
        if (getTileData(c).symbol) { affected.push(c); }
      });
    } else if (special === COMBO_CLEARS.CROSS) {
      cellGrid[pos.row].forEach(c => affected.push(c));
      cellGrid.forEach(rowCells => affected.push(rowCells[pos.col]));
    } else if (special === SPECIAL_TYPES.ROW_CLEAR) {
      cellGrid[pos.row].forEach(c => affected.push(c));
    } else if (special === SPECIAL_TYPES.COL_CLEAR) {
      cellGrid.forEach(rowCells => affected.push(rowCells[pos.col]));
    } else if (special === SPECIAL_TYPES.COLOR_BOMB) {
      const targetSymbol = item.targetSymbol ?? tile.symbol;
      affected.push(cell);
      if (targetSymbol) {
        allCells.forEach(c => {
          if (getTileData(c).symbol === targetSymbol) { affected.push(c); }
        });
      }
    }

    activatedSpecials.push({
      cell,
      symbol: tile.symbol,
      special,
      row: pos.row,
      col: pos.col,
      affected
    });

    for (const affCell of affected) {
      cellsToClear.add(affCell);
      if (!activatedSet.has(affCell) && getTileData(affCell).special) {
        queue.push({ cell: affCell });
      }
    }
  }

  return { cellsToClear, activatedSpecials };
}


/**
 * Attempts to swap two cells and resolve matches if valid.
 * @param {HTMLElement} sourceCell
 * @param {HTMLElement} targetCell
 */
export async function trySwap(sourceCell, targetCell) {
  // Zen has no move limit, so running out of moves can never block a swap.
  if (gameState.isTransitioning || gameState.isResolving || gameState.levelComplete || !gameState.timerActive || (!isZenMode() && gameState.movesLeft <= 0)) { return; }
  gameState.isResolving = true;
  const session = captureSwapSession();
  const wasZen = session.mode === 'zen';
  const wasReplay = session.mode === 'replay';
  let reshuffled = false;
  let milestone = '';

  try {
    stopHintTimer();
    clearSelectedCell(gameBoard);

    const swapResult = await swapAndCheckMatch(sourceCell, targetCell, session);
    if (gameState.levelComplete || isStaleSwap(session)) { return; }

    if (swapResult) {
      if (!wasReplay) { recordSwap(); }
      const result = await resolveAllMatchesAndDrop(swapResult, session);
      if (gameState.levelComplete || isStaleSwap(session)) { return; }
      const { scoreGained, matchedCounts, config } = result;
      reshuffled = result.reshuffled;
      // An ended session goes straight to its summary, without a milestone.
      if (wasZen && !gameState.zenEndPending) { milestone = takeZenMilestone(gameState.score + scoreGained); }
      // The shuffle and milestone messages read out the score too, so a
      // separate score announcement can't replace them.
      updateScoreAndObjectives(scoreGained, matchedCounts, config, { announceScore: !reshuffled && !milestone });
      if (!wasReplay) {
        recordMatchInfo(matchedCounts);
        evaluateAchievements();
      }

      // Auto-save progress after each valid move (never in Zen mode or replay,
      // whose progress must not touch the saved level game). Decide from
      // the mode captured at swap start, not the current mode: the player
      // may have gone Home (or ended the Zen session) during the awaits.
      if (!wasZen && !wasReplay) { autoSaveProgress(); }

      if (!wasZen && checkWinCondition(config)) {
        const { handleLevelWin } = await import('./levelOutcomes.js');
        if (gameState.levelComplete || isStaleSwap(session)) { return; }
        // Awaited, so isResolving keeps the board locked (and Home stays
        // pending) while the win wave plays before the dialog.
        await handleLevelWin({ celebrate: true });
        return;
      }
    }

    // Timeout also applies to a reverted swap. A valid last-second move
    // gets its win check first, even when it used the final move.
    // Zen mode never ends this way: there is no timer and no move limit.
    const timedOut = !wasZen && gameState.timerMode !== 'off' && gameState.timer <= 0;
    if (!wasZen && (gameState.movesLeft <= 0 || timedOut)) {
      if (!timedOut && !isKeepGoingUsed()) {
        gameState.modalWasRunning = pauseTimerForModal(gameState);
        showKeepGoingModal(reshuffled);
        return;
      }
      const { handleLevelLose } = await import('./levelOutcomes.js');
      if (gameState.levelComplete || isStaleSwap(session)) { return; }

      // Awaited for the same reason: the board stays locked through the
      // calm pause before the dialog, out of moves or out of time alike.
      await handleLevelLose(restartLevelModal, confirmRestartBtn, confirmNextLevelBtn, {
        reason: timedOut ? 'time' : 'moves',
        pause: true
      });
      return;
    }

    // Only when play carries on: a win or a loss has its own dialog.
    if (milestone) { showZenMilestone(milestone); }
    if (reshuffled) {
      showShuffleMessage(milestone);
    } else if (milestone) {
      announce(`Score: ${formatScore(gameState.score)}. ${milestone}.`);
    }
  } finally {
    gameState.isResolving = false;
    if (hintTrackingEnabled) {
      resetHintTimer();
    }
    const stale = isStaleSwap(session);
    const endingZen = wasZen && gameState.zenEndPending && !stale;
    if (endingZen) {
      endZenSession();
    }
    if (gameState.homePending && !stale) {
      gameState.homePending = false;
      // A result dialog has its own way home, so don't open a second one over it.
      const keepGoingOpen = Boolean(keepGoingModal && !keepGoingModal.classList.contains('hidden'));
      if (!gameState.levelComplete && !endingZen && !keepGoingOpen) {
        openConfirmHomeModal?.();
      }
    }
  }
}


function getSwapOffset(sourceCell, targetCell) {
  const cellGrid = getCellGrid(gameBoard, BOARD_SIZE);
  const sourcePos = findCellPosition(cellGrid, sourceCell);
  const targetPos = findCellPosition(cellGrid, targetCell);
  return {
    dx: targetPos.col - sourcePos.col,
    dy: targetPos.row - sourcePos.row
  };
}

function setSwapOffset(cell, dx, dy) {
  cell.style.setProperty('--swap-x', String(dx));
  cell.style.setProperty('--swap-y', String(dy));
}

function clearSwapStyles(...cells) {
  cells.forEach(cell => {
    cell.classList.remove('swapping', 'swapping-back');
    cell.style.removeProperty('--swap-x');
    cell.style.removeProperty('--swap-y');
  });
}

/**
 * Slides two cells toward each other, swaps their tile data, checks for a match
 * or special swap, and slides them back if invalid.
 * @param {HTMLElement} sourceCell
 * @param {HTMLElement} targetCell
 * @returns {Promise<{sourceCell: HTMLElement, targetCell: HTMLElement, specialSwap: boolean}|null>}
 */
async function swapAndCheckMatch(sourceCell, targetCell, session) {
  const sourceBefore = getTileData(sourceCell);
  const targetBefore = getTileData(targetCell);
  const isBothSpecial = Boolean(sourceBefore.special && targetBefore.special);
  const isColorBombSwap =
    (sourceBefore.special === SPECIAL_TYPES.COLOR_BOMB && Boolean(targetBefore.symbol)) ||
    (targetBefore.special === SPECIAL_TYPES.COLOR_BOMB && Boolean(sourceBefore.symbol));
  const specialSwap = isBothSpecial || isColorBombSwap;

  const reduceMotion = prefersReducedMotion();
  const { dx, dy } = getSwapOffset(sourceCell, targetCell);

  try {
    if (!reduceMotion) {
      setSwapOffset(sourceCell, dx, dy);
      setSwapOffset(targetCell, -dx, -dy);
      sourceCell.classList.add('swapping');
      targetCell.classList.add('swapping');
    }

    await wait(SWAP_DURATION_MS);
    if (gameState.levelComplete || isStaleSwap(session)) { return null; }

    swapCellContents(sourceCell, targetCell);
    clearSwapStyles(sourceCell, targetCell);
    updateCellClass(sourceCell);
    updateCellClass(targetCell);

    if (!specialSwap) {
      const cellGrid = getCellGrid(gameBoard, BOARD_SIZE);
      const matches = findMatches(readGrid(gameBoard, BOARD_SIZE));
      const swappedInMatch = matches.some(group => {
        const cells = getGroupCells(group, cellGrid);
        return cells.includes(sourceCell) || cells.includes(targetCell);
      });
      if (matches.length === 0 || !swappedInMatch) {
        // Restore tile data first so each symbol slides back from the other tile's slot.
        swapCellContents(sourceCell, targetCell);
        updateCellClass(sourceCell);
        updateCellClass(targetCell);
        if (!reduceMotion) {
          setSwapOffset(sourceCell, dx, dy);
          setSwapOffset(targetCell, -dx, -dy);
          sourceCell.classList.add('swapping-back');
          targetCell.classList.add('swapping-back');
          await wait(SWAP_DURATION_MS);
          clearSwapStyles(sourceCell, targetCell);
        }
        sourceCell.classList.add('invalid');
      targetCell.classList.add('invalid');
      announce('No match. Tiles swapped back.');
      setTimeout(() => {
        sourceCell.classList.remove('invalid');
        targetCell.classList.remove('invalid');
      }, 250);
      return null;
      }
    }
  } finally {
    clearSwapStyles(sourceCell, targetCell);
  }

  // Decrement movesLeft and update display for a valid swap (Zen has no
  // move limit to spend). Use the mode captured at swap start: if the
  // session changed, the stale check above already returned, and a Zen
  // swap must never spend the new session's moves.
  if (session ? session.mode !== 'zen' : !isZenMode()) {
    gameState.movesLeft = Math.max(0, gameState.movesLeft - 1);
    updateMovesDisplay(movesDisplay, gameState.movesLeft);
  }
  return { sourceCell, targetCell, specialSwap };
}

function chooseSpawnCell(cells, swapContext) {
  if (swapContext) {
    if (cells.includes(swapContext.targetCell)) { return swapContext.targetCell; }
    if (cells.includes(swapContext.sourceCell)) { return swapContext.sourceCell; }
  }
  return cells[Math.floor(cells.length / 2)];
}

function formatSpecialAnnouncement(specialInfo) {
  const name = SYMBOL_TO_NAME[specialInfo.symbol] || 'Tile';
  const label = SPECIAL_TO_LABEL[specialInfo.special] || specialInfo.special;
  return `${name} ${label}`;
}

const SPECIAL_CLEAR_CLASSES = [
  'special-clearing-row',
  'special-clearing-col',
  'special-clearing-bomb'
];

const BIG_CLEARS = new Set([SPECIAL_TYPES.COLOR_BOMB, COMBO_CLEARS.BOARD, COMBO_CLEARS.CROSS]);

// Shakes the board, not the page, when a colour bomb goes off or two special
// pieces are combined. The animation is cancelled if the board is hidden.
function shakeBoard() {
  const board = gameBoard;
  const stopShaking = event => {
    if (event.target !== board) { return; }
    board.classList.remove('board-shake');
    board.removeEventListener('animationend', stopShaking);
    board.removeEventListener('animationcancel', stopShaking);
  };
  board.addEventListener('animationend', stopShaking);
  board.addEventListener('animationcancel', stopShaking);
  board.classList.add('board-shake');
}

function getSpecialFxDuration(activatedSpecials) {
  if (!activatedSpecials.length) { return 0; }
  const hasBomb = activatedSpecials.some(
    act => act.special === SPECIAL_TYPES.COLOR_BOMB || act.special === COMBO_CLEARS.BOARD
  );
  return hasBomb ? SPECIAL_BOMB_FX_DURATION_MS : SPECIAL_LINE_FX_DURATION_MS;
}

function createSpecialFxElement(className, row, col) {
  const el = document.createElement('div');
  el.className = `special-fx ${className}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--fx-row', String(row));
  el.style.setProperty('--fx-col', String(col));
  el.style.setProperty('--board-size', String(BOARD_SIZE));
  return el;
}

function addSpecialFxOverlays(activatedSpecials) {
  const fxElements = [];

  for (const act of activatedSpecials) {
    const classes = [];
    if (act.special === COMBO_CLEARS.BOARD) {
      classes.push('special-fx-burst', 'special-fx-board-burst');
    } else if (act.special === COMBO_CLEARS.CROSS) {
      classes.push('special-fx-row', 'special-fx-col');
    } else if (act.special === SPECIAL_TYPES.ROW_CLEAR) {
      classes.push('special-fx-row');
    } else if (act.special === SPECIAL_TYPES.COL_CLEAR) {
      classes.push('special-fx-col');
    } else if (act.special === SPECIAL_TYPES.COLOR_BOMB) {
      classes.push('special-fx-burst');
    }

    for (const cls of classes) {
      const el = createSpecialFxElement(cls, act.row, act.col);
      gameBoard.appendChild(el);
      fxElements.push(el);
    }
  }
  return fxElements;
}

function removeSpecialFxOverlays(fxElements) {
  fxElements.forEach(el => el.remove());
}

function applySpecialClearClasses(activatedSpecials, cellGrid, spawnMap) {
  const taggedCells = [];
  for (const act of activatedSpecials) {
    for (const cell of act.affected) {
      if (spawnMap.has(cell)) { continue; }
      if (act.special === COMBO_CLEARS.BOARD || act.special === SPECIAL_TYPES.COLOR_BOMB) {
        cell.classList.add('special-clearing-bomb');
        const pos = findCellPosition(cellGrid, cell);
        const dist = Math.abs(pos.row - act.row) + Math.abs(pos.col - act.col);
        const delayMs = Math.min(dist * 10, 60);
        cell.style.setProperty('--special-clear-delay', `${delayMs}ms`);
      } else if (act.special === COMBO_CLEARS.CROSS) {
        const pos = findCellPosition(cellGrid, cell);
        if (pos.row === act.row) { cell.classList.add('special-clearing-row'); }
        if (pos.col === act.col) { cell.classList.add('special-clearing-col'); }
      } else if (act.special === SPECIAL_TYPES.ROW_CLEAR) {
        cell.classList.add('special-clearing-row');
      } else if (act.special === SPECIAL_TYPES.COL_CLEAR) {
        cell.classList.add('special-clearing-col');
      }
      taggedCells.push(cell);
    }
  }
  return taggedCells;
}

function clearSpecialClearClasses(cells) {
  cells.forEach(cell => {
    cell.classList.remove(...SPECIAL_CLEAR_CLASSES);
    cell.style.removeProperty('--special-clear-delay');
  });
}

function getSpawnLandingCells(spawnMap, cellGrid) {
  const landings = [];
  for (const spawnCell of spawnMap.keys()) {
    const pos = findCellPosition(cellGrid, spawnCell);
    let emptyBelow = 0;
    for (let r = pos.row + 1; r < cellGrid.length; r++) {
      const below = cellGrid[r][pos.col];
      if (!getTileData(below).symbol) { emptyBelow++; }
    }
    landings.push(cellGrid[pos.row + emptyBelow][pos.col]);
  }
  return landings;
}

function clearSpawnClasses(cells) {
  cells.forEach(cell => cell.classList.remove('special-spawn'));
}

function resolveSpecialSwapClears(sourceCell, targetCell, cellGrid, allCells) {
  const tileA = getTileData(sourceCell);
  const tileB = getTileData(targetCell);
  const initialCells = new Set([sourceCell, targetCell]);
  const queue = [];

  if (tileA.special === SPECIAL_TYPES.COLOR_BOMB && tileB.special === SPECIAL_TYPES.COLOR_BOMB) {
    queue.push({ cell: targetCell, special: COMBO_CLEARS.BOARD });
    const result = collectSpecialClears(initialCells, queue, cellGrid, allCells, [sourceCell]);
    return {
      ...result,
      bonusOverride: SPECIAL_BONUS[SPECIAL_TYPES.COLOR_BOMB] * 2
    };
  }

  if (tileA.special === SPECIAL_TYPES.COLOR_BOMB || tileB.special === SPECIAL_TYPES.COLOR_BOMB) {
    const bombCell = tileA.special === SPECIAL_TYPES.COLOR_BOMB ? sourceCell : targetCell;
    const otherCell = bombCell === sourceCell ? targetCell : sourceCell;
    const otherTile = getTileData(otherCell);
    queue.push({ cell: bombCell, special: SPECIAL_TYPES.COLOR_BOMB, targetSymbol: otherTile.symbol });
    if (otherTile.special) {
      queue.push({ cell: otherCell, special: otherTile.special });
    }
    return collectSpecialClears(initialCells, queue, cellGrid, allCells);
  }

  // Line-clear + line-clear swap: trigger a row+column cross clear at targetCell
  queue.push({ cell: targetCell, special: COMBO_CLEARS.CROSS });
  const result = collectSpecialClears(initialCells, queue, cellGrid, allCells, [sourceCell]);
  return {
    ...result,
    bonusOverride: SPECIAL_BONUS[tileA.special] + SPECIAL_BONUS[tileB.special]
  };
}


/**
 * Resolves all matches, special piece activations, drops, combos, and reshuffles.
 * @param {{sourceCell: HTMLElement, targetCell: HTMLElement, specialSwap: boolean}} swapContext
 * @returns {Promise<{scoreGained: number, matchedCounts: Object, config: Object, reshuffled: boolean}>}
 */
async function resolveAllMatchesAndDrop(swapContext, session) {
  let scoreGained = 0;
  let chainCount = 0;
  let reshuffled = false;
  // Zen has no objectives, so it borrows no level's targets.
  const config = (session ? session.mode === 'zen' : isZenMode()) ? { objectives: [] } : getLevelConfig(gameState.level);
  const matchedCounts = {};
  config.objectives.forEach(obj => { matchedCounts[obj.label] = 0; });

  let pendingSpecialSwap = Boolean(swapContext.specialSwap);
  let matches = pendingSpecialSwap ? [] : findMatches(readGrid(gameBoard, BOARD_SIZE));
  let currentSwapContext = swapContext;

  while (pendingSpecialSwap || matches.length > 0) {
    if (isStaleSwap(session)) { return { scoreGained, matchedCounts, config }; }
    chainCount++;
    recordChain(chainCount);
    recordComboStat(chainCount);
    const cellGrid = getCellGrid(gameBoard, BOARD_SIZE);
    const allCells = getAllBoardCells();
    const spawnMap = new Map();
    const matchedCells = new Set();
    let waveMatchScore = 0;
    let specialResult;

    if (pendingSpecialSwap) {
      pendingSpecialSwap = false;
      specialResult = resolveSpecialSwapClears(
        currentSwapContext.sourceCell,
        currentSwapContext.targetCell,
        cellGrid,
        allCells
      );
    } else {
      for (const group of matches) {
        const cells = getGroupCells(group, cellGrid);
        gameState.matchCount = (gameState.matchCount || 0) + 1;
        if (!session || session.mode !== 'replay') { recordMatchGroup(cells.length); }
        const matchScore = scoreForMatch(cells.length);
        scoreGained += matchScore;
        waveMatchScore += matchScore;
        cells.forEach(cell => matchedCells.add(cell));

        const newSpecial = getSpecialForMatch(group);
        if (newSpecial) {
          const spawnCell = chooseSpawnCell(cells, currentSwapContext);
          const existing = spawnMap.get(spawnCell);
          if (!existing || newSpecial === SPECIAL_TYPES.COLOR_BOMB) {
            spawnMap.set(
              spawnCell,
              createTile(group.symbol, newSpecial)
            );
          }
        }
      }

      const initialSpecialQueue = [];
      for (const cell of matchedCells) {
        if (getTileData(cell).special) {
          initialSpecialQueue.push({ cell });
        }
      }
      specialResult = collectSpecialClears(matchedCells, initialSpecialQueue, cellGrid, allCells);
    }

    currentSwapContext = null;

    const { cellsToClear, activatedSpecials, bonusOverride } = specialResult;
    if (activatedSpecials.some((act) => act.special === COMBO_CLEARS.BOARD || act.special === SPECIAL_TYPES.COLOR_BOMB)) { recordClearAll(); }
    let specialBonus = 0;
    if (activatedSpecials.length > 0) {
      if (typeof bonusOverride === 'number') {
        specialBonus += bonusOverride;
        for (let i = 1; i < activatedSpecials.length; i++) {
          const chained = activatedSpecials[i];
          if (chained.special !== COMBO_CLEARS.BOARD && chained.special !== COMBO_CLEARS.CROSS) {
            specialBonus += SPECIAL_BONUS[chained.special];
          }
        }
      } else {
        for (const act of activatedSpecials) {
          specialBonus += SPECIAL_BONUS[act.special];
        }
      }

      let extraCleared = 0;
      for (const cell of cellsToClear) {
        if (!matchedCells.has(cell) && !spawnMap.has(cell) && getTileData(cell).symbol) {
          extraCleared++;
        }
      }
      specialBonus += extraCleared * SPECIAL_TILE_BONUS;
      scoreGained += specialBonus;
    }

    const reduceMotion = prefersReducedMotion();

    // Mark cleared cells and count them toward objectives (newly spawned specials stay on the board).
    const clearedCellsList = [];
    const clearedSymbolCounts = {};
    for (const cell of cellsToClear) {
      if (spawnMap.has(cell)) { continue; }
      clearedCellsList.push(cell);
      if (!reduceMotion) { cell.classList.add('matched'); }
      const { symbol } = getTileData(cell);
      if (symbol) {
        clearedSymbolCounts[symbol] = (clearedSymbolCounts[symbol] || 0) + 1;
      }
      config.objectives.forEach(obj => {
        if (symbol === obj.symbol) { matchedCounts[obj.label]++; }
      });
    }
    recordTilesMatched(clearedSymbolCounts);

    const totalWavePoints = waveMatchScore + specialBonus;
    if (totalWavePoints > 0) {
      showScorePopup(totalWavePoints, clearedCellsList.length ? clearedCellsList : Array.from(cellsToClear));
    }

    const comboLevel = matches.length > 0 ? getComboLevel(matches, chainCount) : 1;
    if (comboLevel > (gameState.longestCombo || 0)) {
      gameState.longestCombo = comboLevel;
    }
    const comboBonus = matches.length > 0 ? getComboBonus(matches, chainCount) : 0;
    if (comboBonus > 0) {
      scoreGained += comboBonus;
      showScorePopup(comboBonus, clearedCellsList.length ? clearedCellsList : Array.from(cellsToClear), 'combo', comboLevel);
      showComboWord(comboLevel);
    }

    const announcementParts = [];
    if (comboBonus > 0) {
      announcementParts.push(`Combo times ${comboLevel}! Plus ${comboBonus} points.`);
    } else if (matches.length > 0 && waveMatchScore > 0) {
      const matchCount = matches.length;
      announcementParts.push(`${matchCount} match${matchCount > 1 ? 'es' : ''} found! Plus ${waveMatchScore} points.`);
    }
    if (activatedSpecials.length > 0) {
      const activatedDesc = activatedSpecials
        .map(s => (s.special === COMBO_CLEARS.BOARD
          ? 'Double clear all'
          : s.special === COMBO_CLEARS.CROSS
            ? 'Cross line clear'
            : formatSpecialAnnouncement(s)))
        .join(', ');
      announcementParts.push(`${activatedDesc} activated! Plus ${specialBonus} bonus points.`);
    }
    if (spawnMap.size > 0) {
      for (const [cell, tile] of spawnMap.entries()) {
        const pos = findCellPosition(cellGrid, cell);
        announcementParts.push(`Special piece created: ${formatSpecialAnnouncement(tile)} at row ${pos.row + 1}, column ${pos.col + 1}.`);
      }
    }
    if (announcementParts.length > 0) {
      announce(announcementParts.join(' '));
    }

    const fxDuration = reduceMotion ? 0 : getSpecialFxDuration(activatedSpecials);
    const fxElements = fxDuration > 0 ? addSpecialFxOverlays(activatedSpecials) : [];
    const specialTaggedCells = (!reduceMotion && activatedSpecials.length > 0)
      ? applySpecialClearClasses(activatedSpecials, cellGrid, spawnMap)
      : [];
    if (!reduceMotion && activatedSpecials.some(act => BIG_CLEARS.has(act.special))) {
      shakeBoard();
    }
    let spawnLandingCells = [];

    try {
      if (!reduceMotion) {
        // Overlap the beam/burst with the tile fade so the board does not pause on empty gaps.
        const clearWaitMs = Math.max(fxDuration, MATCH_CLEAR_DURATION_MS);
        await wait(clearWaitMs);
        removeSpecialFxOverlays(fxElements);
        if (gameState.levelComplete || isStaleSwap(session)) { return { scoreGained, matchedCounts, config }; }
      }

      for (const cell of cellsToClear) {
        cell.classList.remove('matched');
        if (spawnMap.has(cell)) {
          setTileData(cell, spawnMap.get(cell));
        } else {
          setTileData(cell, createTile('', null));
        }
      }
      clearSpecialClearClasses(specialTaggedCells);

      if (!reduceMotion && spawnMap.size > 0) {
        spawnLandingCells = getSpawnLandingCells(spawnMap, cellGrid);
      }

      dropAndRefill(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol);

      if (spawnLandingCells.length > 0) {
        spawnLandingCells.forEach(cell => cell.classList.add('special-spawn'));
      }

      if (!reduceMotion) {
        const dropWaitMs = Math.max(
          TILE_DROP_DURATION_MS,
          spawnLandingCells.length > 0 ? SPECIAL_SPAWN_DURATION_MS : 0
        );
        await wait(dropWaitMs);
        clearDropClasses(gameBoard);
        clearSpawnClasses(spawnLandingCells);
        if (gameState.levelComplete || isStaleSwap(session)) { return { scoreGained, matchedCounts, config }; }
      }
    } finally {
      removeSpecialFxOverlays(fxElements);
      clearSpecialClearClasses(specialTaggedCells);
      clearSpawnClasses(spawnLandingCells);
    }
    wireUpCellEvents(
      gameBoard,
      boardEventHandlers.onDragStart,
      boardEventHandlers.onDrop,
      boardEventHandlers.onTouchStart,
      boardEventHandlers.onTouchEnd,
      boardEventHandlers.onActivate
    );

    const grid = readGrid(gameBoard, BOARD_SIZE);
    matches = findMatches(grid);
    if (matches.length === 0 && !hasPossibleMoves(grid)) {
      const { reshuffleBoard } = await import('./board.js');
      if (gameState.levelComplete || isStaleSwap(session)) { return { scoreGained, matchedCounts, config }; }
      reshuffleBoard(gameBoard, BOARD_SIZE, SYMBOLS, getSafeSymbol, hasPossibleMoves, () => wireUpCellEvents(
        gameBoard,
        boardEventHandlers.onDragStart,
        boardEventHandlers.onDrop,
        boardEventHandlers.onTouchStart,
        boardEventHandlers.onTouchEnd,
        boardEventHandlers.onActivate
      ));
      reshuffled = true;
      break;
    }
  }
  return { scoreGained, matchedCounts, config, reshuffled };
}


/**
 * Updates the score, total score, and objectives after matches.
 * @param {number} scoreGained
 * @param {Object} matchedCounts
 * @param {Object} config
 * @param {{announceScore?: boolean}} [options]
 */
function updateScoreAndObjectives(scoreGained, matchedCounts, config, { announceScore = true } = {}) {
  gameState.score += scoreGained;
  if (!isReplayMode()) {
    gameState.totalScore += scoreGained;
    updateTotalScoreDisplay(totalScoreDisplay, gameState.totalScore);
  }
  updateScoreDisplay(scoreDisplay, gameState.score, { announceResult: announceScore });
  if (matchesDisplay) {
    matchesDisplay.textContent = `Matches: ${gameState.matchCount || 0}`;
  }
  if (isZenMode()) {
    // Score and the match count are all Zen tracks: no objectives to move.
    return;
  }
  gameState.objectivesLeft = gameState.objectivesLeft || {};
  config.objectives.forEach(obj => {
    const left = gameState.objectivesLeft[obj.label];
    if (typeof left !== 'number') { gameState.objectivesLeft[obj.label] = obj.count; }
    if (matchedCounts[obj.label] > 0) {
      gameState.objectivesLeft[obj.label] = Math.max(0, gameState.objectivesLeft[obj.label] - matchedCounts[obj.label]);
    }
  });
  updateObjectiveCounters(objectiveCounters, config.objectives, gameState, true);
}


/**
 * Checks if all objectives are complete for the current level.
 * @param {Object} config
 * @returns {boolean}
 */
function checkWinCondition(config) {
  if (isZenMode()) { return false; }
  return config.objectives.every(obj => gameState.objectivesLeft?.[obj.label] === 0);
}


/**
 * Waits for a specified number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(ms) {
  return new Promise(res => setTimeout(res, ms));
}


/**
 * Returns the combo level for a match chain.
 * @param {Array} matches
 * @param {number} chainCount
 * @returns {number}
 */
function getComboLevel(matches, chainCount) {
  return Math.max(matches.length, chainCount);
}


/**
 * Calculates the combo bonus for a match chain.
 * @param {Array} matches
 * @param {number} chainCount
 * @returns {number}
 */
function getComboBonus(matches, chainCount) {
  let bonus = 0;
  if (matches.length > 1) {
    bonus += (matches.length - 1) * 20;
  }
  if (chainCount > 1) {
    bonus += chainCount * 20;
  }
  return bonus;
}


/**
 * Shows a score popup animation at the center of matched cells.
 * @param {number} points
 * @param {HTMLElement[]} cells
 * @param {string} [type]
 * @param {number} [comboLevel]
 */
function showScorePopup(points, cells, type = 'score', comboLevel = 1) {
  if (!gameBoard || !points || !cells?.length) { return; }

  const popup = document.createElement('div');
  popup.className = `score-popup${type === 'combo' ? ' combo-popup' : ''}`;
  popup.setAttribute('aria-hidden', 'true');
  popup.textContent = type === 'combo'
    ? `Combo x${comboLevel} +${points}`
    : `+${points}`;

  const centerX = cells.reduce((sum, cell) => sum + cell.offsetLeft + (cell.offsetWidth / 2), 0) / cells.length;
  const centerY = cells.reduce((sum, cell) => sum + cell.offsetTop + (cell.offsetHeight / 2), 0) / cells.length;

  popup.style.left = `${centerX}px`;
  popup.style.top = `${centerY}px`;

  gameBoard.appendChild(popup);

  window.setTimeout(() => {
    popup.remove();
  }, 700);
}


const COMBO_WORDS = { 2: 'Great!', 3: 'Brilliant!' };

/**
 * Shows a word of praise in the middle of the board. Screen readers get the
 * "Combo times N!" announcement instead.
 * @param {number} comboLevel 2 or more
 */
function showComboWord(comboLevel) {
  document.querySelector('.combo-word')?.remove();
  const word = document.createElement('div');
  word.className = 'combo-word';
  word.setAttribute('aria-hidden', 'true');
  word.textContent = COMBO_WORDS[comboLevel] || 'Encore!';
  gameBoard.appendChild(word);
  window.setTimeout(() => word.remove(), COMBO_WORD_DURATION_MS);
}


/**
 * Returns the message for the highest Zen milestone this score reaches, or ''
 * when it was already shown in this session. A move that passes two
 * milestones only gets the higher one.
 * @param {number} score
 * @returns {string}
 */
function takeZenMilestone(score) {
  const milestone = score >= 2 * ZEN_MILESTONE_STEP
    ? { points: Math.floor(score / ZEN_MILESTONE_STEP) * ZEN_MILESTONE_STEP, words: 'keep going gently' }
    : ZEN_MILESTONES.find(({ points }) => score >= points);
  if (!milestone || milestone.points <= gameState.lastZenMilestone) { return ''; }
  gameState.lastZenMilestone = milestone.points;
  return `${formatScore(milestone.points)} points, ${milestone.words}`;
}


/**
 * Shows a Zen milestone in a small pill under the top bar, clear of the
 * tiles. It lets taps through and removes itself.
 * @param {string} text
 */
function showZenMilestone(text) {
  document.querySelector('.zen-milestone')?.remove();

  const pill = document.createElement('div');
  pill.className = 'zen-milestone';
  pill.setAttribute('aria-hidden', 'true');
  pill.textContent = text;
  document.querySelector('.top-bar-inner')?.appendChild(pill);

  window.setTimeout(() => {
    pill.remove();
  }, ZEN_MILESTONE_DURATION_MS);
}


/**
 * Tells the player that the board was shuffled because no moves were left.
 * The message sits over the board, lets taps through and removes itself.
 * @param {string} milestone Zen milestone reached by the same move, or ''
 */
function showShuffleMessage(milestone) {
  gameBoard.querySelector('.shuffle-message')?.remove();

  const message = document.createElement('div');
  message.className = 'shuffle-message';
  message.setAttribute('aria-hidden', 'true');
  message.textContent = 'No moves left. Shuffling the board!';
  gameBoard.appendChild(message);

  window.setTimeout(() => {
    message.remove();
  }, SHUFFLE_MESSAGE_DURATION_MS);

  const ending = milestone ? ` ${milestone}.` : '';
  announce(`No moves left. The board has been shuffled. Score: ${formatScore(gameState.score)}.${ending}`);
}


function isKeepGoingUsed() {
  // The one-use-per-level flag lives in gameState, not in storage: reading
  // the store made the offer unlimited when storage is blocked and stale
  // after a retry save. continueSavedGame() restores it from the save.
  return gameState.keepGoingUsed === true;
}


function showKeepGoingModal(reshuffled = false) {
  if (keepGoingModal) {
    // The dialog covers the board, so it says when the last move also shuffled it.
    const shuffleText = reshuffled ? ' and the board has been shuffled' : '';

    if (keepGoingDescription) {
      keepGoingDescription.textContent = `You've run out of moves${shuffleText}. Keep going with +${KEEP_GOING_MOVES} moves or end the level?`;
    }

    if (keepGoingKeepBtn) {
      keepGoingKeepBtn.textContent = `Keep Going (+${KEEP_GOING_MOVES} moves)`;
    }

    openModal(keepGoingModal, {
      initialFocus: keepGoingKeepBtn,
      dismissable: false
    });

    announce(
      `You have run out of moves${shuffleText}. Choose Keep Going with +${KEEP_GOING_MOVES} moves or End the Level.`
    );
  }
}


export {
  getComboLevel,
  getComboBonus,
  updateScoreAndObjectives,
  checkWinCondition,
  showScorePopup,
  showComboWord,
  showKeepGoingModal,
  clearHint,
  stopHintTimer,
  showIdleHint,
  resetHintTimer,
  setHintTrackingEnabled
};
