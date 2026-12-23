// gameState.js - Handles game state object and state-reset logic
import { INITIAL_LIVES, TIMER_MODES } from './constants.js';

export const gameState = {
  mode: 'levels',
  sessionId: 0,
  matchCount: 0,
  longestCombo: 0,
  movesLeft: 0,
  score: 0,
  totalScore: 0,
  isResolving: false,
  isTransitioning: false,
  level: 1,
  levelComplete: false,
  timer: 0,
  timerInterval: null,
  timerActive: false,
  timerPaused: false,
  modalTimerPaused: false,
  timerMode: 'normal',
  // The most generous timer setting used so far this game (No timer >
  // Extra time > Normal), so the finished game's leaderboard entry is not
  // just the last setting the player chose. Reset per game by resetGame().
  bestTimerMode: 'normal',
  lives: INITIAL_LIVES,
  objectivesLeft: {},
  draggedCell: null,
  touchStartCell: null,
  touchStartX: null,
  touchStartY: null,
  selectedCell: null,
};

export function isZenMode() {
  return gameState.mode === 'zen';
}

// Bumping the session id invalidates any async swap/match resolution that
// started in the previous session, so its continuation can recognise that
// its game is gone and skip all post-await bookkeeping (score, objectives,
// auto-save, win/lose) instead of applying it to the new session.
export function invalidateGameSession() {
  gameState.sessionId = (gameState.sessionId || 0) + 1;
}

// Zen has no move limit, timer, lives or objectives. Its score starts at
// zero, and only the session's match count and longest combo are tracked
// alongside it. Level and lives are left untouched: Zen is not a level.
export function resetZenState() {
  invalidateGameSession();
  gameState.mode = 'zen';
  gameState.movesLeft = Infinity;
  gameState.score = 0;
  gameState.totalScore = 0;
  gameState.matchCount = 0;
  gameState.longestCombo = 0;
  gameState.objectivesLeft = {};
  gameState.levelComplete = false;
  gameState.timer = 0;
  // Like No timer, timerActive stays true because it also lets the player move.
  gameState.timerActive = true;
  gameState.keepGoingUsed = false;
}


export function resetGameState(config) {
  if (isZenMode()) {
    resetZenState();
    return;
  }
  invalidateGameSession();
  gameState.movesLeft = config.moves;
  gameState.score = 0;
  gameState.objectivesLeft = {};
  if (config.objectives && Array.isArray(config.objectives)) {
    config.objectives.forEach(obj => {
      gameState.objectivesLeft[obj.label] = obj.count;
    });
  }
  gameState.levelComplete = false;
  // 'off' has no countdown; timerActive stays true because it also lets the
  // player move.
  const factor = (TIMER_MODES[gameState.timerMode] || TIMER_MODES.normal).factor;
  gameState.timer = config.timer * factor;
  gameState.timerActive = true;
}

export function setDraggedCell(cell) {
  gameState.draggedCell = cell;
}
export function setTouchStartCell(cell) {
  gameState.touchStartCell = cell;
}
export function setTouchStartX(x) {
  gameState.touchStartX = x;
}
export function setTouchStartY(y) {
  gameState.touchStartY = y;
}
export function setSelectedCell(cell) {
  gameState.selectedCell = cell;
}
export function clearSelectedCell(board) {
  // Clear any tap selection, including a stale copy no longer in gameState
  board?.querySelectorAll('.selected').forEach(el => {
    el.classList.remove('selected');
    el.removeAttribute('aria-pressed');
  });
  setSelectedCell(null);
}
