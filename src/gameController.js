// gameController.js - Game flow and state management

import { getLevelConfig, LEVELS } from './levels.js';
import {
  showMenuPage,
  updateObjectiveCounters,
  updateMovesDisplay,
  updateScoreDisplay,
  updateLivesDisplay,
  updateHighScoreDisplay,
  updateTimerDisplay,
  updateTotalScoreDisplay
} from './ui.js';
import { getHighScore, getHighestLevel, loadGameProgress, saveGameProgress, canSave, saveTimerMode, isValidSaveExceptBoard, isValidBoardState, getLeaderboard, getZenBestScore, saveZenBestScore, hasTutorialCompleted, markTutorialCompleted, isTimerMode, mostGenerousTimerMode, getLevelMapLastLevel, saveLevelMapLastLevel, getAllLevelMedals, getBackground } from './storage.js';
import {
  getSafeSymbol,
  hasPossibleMoves,
  generateGameBoard,
  setTileData
} from './board.js';
import {
  BOARD_SIZE,
  SYMBOLS,
  INITIAL_LIVES,
  TIMER_MODES,
  DEFAULT_TIMER_MODE,
  LEVEL_TILE_DROP_DURATION_MS,
  LEVEL_TILE_ROW_DELAY_MS
} from './constants.js';
import { gameState, isZenMode, isReplayMode, invalidateGameSession, setSelectedCell, resetGameState, resetZenState } from './gameState.js';
import { handleLevelWin, handleLevelLose, restoreBestScoreAtStart } from './levelOutcomes.js';
import { setGameBoardRef, boardEventHandlers } from './boardEventHandlers.js';
import { startTimer, stopTimer, pauseTimerForModal } from './timer.js';
import { openModal, closeModal } from './modal.js';
import { showKeepGoingModal, checkWinCondition, resetHintTimer, stopHintTimer } from './boardController.js';
import { recordGamePlayed } from './achievements.js';
import { wireUpCellEvents } from './events.js';
import { showElement, hideElement, announce, formatScore } from './utils.js';
import { reportSaveFailureOnce, showNotice, clearProgressOrReport, saveLevelStartOrReport } from './saveFailureNotice.js';
import { showTutorial, hideTutorialOverlay } from './tutorial.js';
import { computeLevelMapProgress, renderLevelMap, cancelMascotWalk } from './levelMap.js';
import { cleanMedalCounts, createEmptyMedals, formatLeaderboardMedals } from './medals.js';
import { applyBoardBackground, BACKGROUND_CLASS_NAMES, DEFAULT_BACKGROUND, isBackgroundId } from './backgrounds.js';
import * as dom from './domElements.js';

/* -----------------------------------
   UI STATE
----------------------------------- */

// Keep the countdown and board input separate from the visual transition.
// A fallback also handles animations that are interrupted or never fire.
let cancelTransition = null;

const SCREEN_FALLBACK_MS = 350;
// Half a second longer than the drop, as a slow phone can start it late.
const TILE_DROP_FALLBACK_MS =
  (BOARD_SIZE - 1) * LEVEL_TILE_ROW_DELAY_MS + LEVEL_TILE_DROP_DURATION_MS + 500;

function cancelLevelTransition() {
  cancelTransition?.();
}

// 'screen' fades the game screen in, 'level' drops the tiles onto the board
// and 'start' does both.
function playLevelTransition(transition, onReady) {
  cancelLevelTransition();
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const screen = transition === 'level' ? null : dom.gameBoardContainer;
  const board = transition === 'screen' ? null : dom.gameBoard;
  if (!transition || !motion || motion.matches || !(board || screen)) {
    onReady();
    return;
  }

  const cells = board ? Array.from(board.querySelectorAll('.cell')) : [];
  // The bottom row lands first, so the board fills up.
  cells.forEach((cell, index) => {
    const rowsBelow = BOARD_SIZE - 1 - Math.floor(index / BOARD_SIZE);
    cell.style.setProperty('--level-tile-delay', `${rowsBelow * LEVEL_TILE_ROW_DELAY_MS}ms`);
  });

  // The tiles take longer than the fade, so wait for them when there are any.
  const animated = board || screen;
  const animationName = board ? 'levelTileArrival' : 'levelScreenFade';
  const stillMoving = new Set(board ? cells : [screen]);

  gameState.isTransitioning = true;
  const fallback = window.setTimeout(finish, board ? TILE_DROP_FALLBACK_MS : SCREEN_FALLBACK_MS);

  function cleanup() {
    window.clearTimeout(fallback);
    animated.removeEventListener('animationend', onAnimationEnd);
    motion.removeEventListener?.('change', onMotionChange);
    screen?.classList.remove('game-entering');
    board?.classList.remove('level-entering');
    cells.forEach(cell => cell.style.removeProperty('--level-tile-delay'));
    gameState.isTransitioning = false;
    cancelTransition = null;
  }

  function finish() {
    if (cancelTransition !== cleanup) {return;}
    cleanup();
    onReady();
  }

  function onAnimationEnd(event) {
    if (event.animationName !== animationName) {return;}
    stillMoving.delete(event.target);
    if (stillMoving.size === 0) {finish();}
  }

  function onMotionChange(event) {
    if (event.matches) {finish();}
  }

  cancelTransition = cleanup;
  animated.addEventListener('animationend', onAnimationEnd);
  motion.addEventListener?.('change', onMotionChange);
  screen?.classList.add('game-entering');
  board?.classList.add('level-entering');
}

function startCountdownWhenReady() {
  resetHintTimer();
  if (isZenMode() || !gameState.timerActive || gameState.levelComplete || gameState.timerMode === 'off') {return;}
  // Visibility can pause a level even before its countdown interval exists.
  const wasPaused = gameState.timerPaused;
  restartTimerForLevel();
  gameState.timerPaused = wasPaused;
}

// Hiding a screen drops focus on <body>, so move it onto the new screen.
// preventScroll keeps the page from jumping.
function focusOn(element) {
  if (element && !element.classList.contains('hidden')) {
    element.focus({ preventScroll: true });
  }
}

// Home: Continue if it is showing, otherwise the title.
function focusHomeScreen() {
  const continueShowing = dom.continueBtn &&
    !dom.continueBtn.classList.contains('hidden');
  focusOn(continueShowing ? dom.continueBtn : dom.heading);
}

// Level: the level heading, once it holds the right level number.
function focusLevelScreen() {
  focusOn(dom.levelDisplay);
}

// Rebuilds the leaderboard table from storage. Entries arrive already
// checked, sorted, and trimmed to the top 10 by getLeaderboard().
export function renderLeaderboard() {
  if (!dom.leaderboardBody) {return;}

  const entries = getLeaderboard();
  dom.leaderboardBody.replaceChildren();

  entries.forEach((entry, index) => {
    const row = document.createElement('tr');

    const rankCell = document.createElement('th');
    rankCell.scope = 'row';
    rankCell.textContent = String(index + 1);

    const scoreCell = document.createElement('td');
    scoreCell.textContent = formatScore(entry.score);

    const levelCell = document.createElement('td');
    levelCell.textContent = entry.completed === true && entry.level >= LEVELS.length
      ? `All ${LEVELS.length} levels`
      : `Level ${entry.level}`;

    const dateCell = document.createElement('td');
    dateCell.textContent = new Date(entry.date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });

    const timerCell = document.createElement('td');
    timerCell.textContent = TIMER_MODES[entry.timerMode].label;

    const medalsCell = document.createElement('td');
    medalsCell.textContent = formatLeaderboardMedals(entry.medals) || '—';

    row.append(rankCell, scoreCell, levelCell, dateCell, timerCell, medalsCell);
    dom.leaderboardBody.appendChild(row);
  });

  dom.leaderboardEmpty.classList.toggle('hidden', entries.length > 0);
  dom.leaderboardTable.classList.toggle('hidden', entries.length === 0);
}

// Opens the leaderboard dialog with focus on its close button, so keyboard
// and screen-reader users land inside the dialog they opened.
export function showLeaderboard() {
  renderLeaderboard();
  openModal(dom.leaderboardModal, {
    initialFocus: dom.closeLeaderboard,
    returnFocus: dom.leaderboardBtn,
    dismissable: true
  });
}

// Closes the leaderboard dialog and returns focus to the button that opened it.
export function hideLeaderboard() {
  closeModal(dom.leaderboardModal, { returnFocus: dom.leaderboardBtn });
}

// Opens the full-screen level map at the player's current level (#517).
export function showLevelMap() {
  if (!dom.levelMapScreen) {return;}
  const progress = computeLevelMapProgress({
    highestLevel: getHighestLevel(),
    savedProgress: loadGameProgress(),
    totalLevels: LEVELS.length
  });
  const previousLevel = getLevelMapLastLevel();
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  dom.container?.classList.remove('home-active', 'game-active');
  dom.container?.classList.add('level-map-active');
  dom.heading?.classList.add('sr-only');
  hideElement(dom.gameBoardContainer);
  showElement(dom.levelMapScreen);

  renderLevelMap(
    {
      track: dom.levelMapTrack,
      list: dom.levelMapList,
      summary: dom.levelMapSummary,
      viewport: dom.levelMapViewport
    },
    progress,
    {
      previousLevel,
      reducedMotion,
      levelMedals: getAllLevelMedals(),
      onSelectCurrent: openCurrentLevelFromMap,
      onReplayLevel: startReplayLevel
    }
  );
  saveLevelMapLastLevel(progress.currentLevel);
  focusOn(dom.levelMapHeading);
}

// Replays a previously won level without costing lives or touching progress (#72).
export function startReplayLevel(levelNumber) {
  if (gameState.isTransitioning) {return false;}
  const config = getLevelConfig(levelNumber);
  if (!config) {return false;}

  cancelMascotWalk();
  if (dom.levelMapScreen) {
    hideElement(dom.levelMapScreen);
  }
  dom.container?.classList.remove('level-map-active');
  hideGameOver();
  cancelLevelTransition();
  stopTimer(gameState);

  gameState.mode = 'replay';
  gameState.level = levelNumber;
  gameState.keepGoingUsed = false;
  gameState.score = 0;
  gameState.levelEndSave = null;
  gameState.timerPaused = false;
  gameState.modalTimerPaused = false;
  setSelectedCell(null);

  showGameUI();
  startLevel(levelNumber, 'start', { preserveMode: true });
  focusLevelScreen();
  announce(`Replaying level ${levelNumber}. Replays do not use lives or change your saved game.`);
  return true;
}

// Returns from a replay (won, lost, or exited) back to the level map (#72).
export function returnToLevelMap() {
  invalidateGameSession();
  gameState.mode = 'levels';
  gameState.timerActive = false;
  stopTimer(gameState);
  closeModal(dom.nextLevelModal, { restoreFocus: false });
  closeModal(dom.restartLevelModal, { restoreFocus: false });
  closeModal(dom.confirmHomeModal, { restoreFocus: false });
  showLevelMap();
}

// Opens the player's current level when clicked on the level map.
export function openCurrentLevelFromMap(levelNumber) {
  if (gameState.isTransitioning) {return;}
  const savedProgress = loadGameProgress();
  // Never restart the final level from the completed-map celebration screen.
  if (!savedProgress && getHighestLevel() >= LEVELS.length) {return;}

  cancelMascotWalk();
  if (dom.levelMapScreen) {
    hideElement(dom.levelMapScreen);
  }
  dom.container?.classList.remove('level-map-active');

  if (savedProgress && savedProgress.level === levelNumber) {
    continueGame();
    return;
  }
  if (levelNumber === 1 && !savedProgress) {
    startGame();
    return;
  }
  hideGameOver();
  resetGame();
  gameState.level = levelNumber;
  recordGamePlayed();
  showGameUI();
  startLevel(levelNumber, 'start');
  focusLevelScreen();
}

// Closes the level map and returns focus to the Level map button on home.
export function hideLevelMap() {
  cancelMascotWalk();
  if (dom.levelMapScreen) {
    hideElement(dom.levelMapScreen);
  }
  dom.container?.classList.remove('level-map-active');
  showMenu({ moveFocus: false });
  focusOn(dom.levelMapBtn);
}

// moveFocus is false when the menu is only being refreshed (page load, or a
// change from another tab) and the player has not left anything behind.
export function showMenu({ moveFocus = true } = {}) {
  if (gameState.isTransitioning) {gameState.timerActive = false;}
  cancelLevelTransition();
  cancelMascotWalk();
  applyPendingTimerMode();
  hideElement(dom.levelMapScreen);
  gameState.zenEndPending = false;
  gameState.homePending = false;
  otherTabChangePending = false;
  updateScoreDisplay(dom.scoreDisplay, gameState.score, { animate: false, announceResult: false });
  dom.container?.classList.remove('game-active', 'level-map-active', 'zen-active', ...BACKGROUND_CLASS_NAMES);
  dom.container?.classList.add('home-active');
  dom.heading?.classList.remove('sr-only');
  showMenuPage(
    dom.heading,
    dom.subtitle,
    dom.menu,
    dom.gameBoard,
    dom.movesDisplay,
    dom.scoreDisplay,
    dom.timerDisplay,
    dom.livesDisplay,
    dom.restartLevelModal
  );
  
  // Close any dialog left open so a hidden level cannot start behind the menu.
  const restoreOnClose = !moveFocus;
  closeModal(dom.nextLevelModal, { restoreFocus: restoreOnClose });
  closeModal(dom.restartLevelModal, { restoreFocus: restoreOnClose });
  closeModal(dom.gameOverModal, { restoreFocus: restoreOnClose });
  closeModal(dom.congratsModal, { restoreFocus: restoreOnClose });
  closeModal(dom.confirmHomeModal, { restoreFocus: restoreOnClose });
  closeModal(dom.settingsModal, { restoreFocus: restoreOnClose });
  closeModal(dom.leaderboardModal, { restoreFocus: restoreOnClose });
  closeModal(dom.otherTabModal, { restoreFocus: restoreOnClose });
  closeModal(dom.zenSummaryModal, { restoreFocus: restoreOnClose });

  // Keep the leaderboard table current for when it is next opened.
  renderLeaderboard();

  // Show high score and highest level on menu
  const highScore = getHighScore();
  const highestLevel = getHighestLevel();
  updateHighScoreDisplay(dom.highScoreDisplay, highScore);

  if (highScore === 0 && dom.highScoreDisplay) {
    hideElement(dom.highScoreDisplay);
  }
  if (dom.highestLevelDisplay) {
    if (highestLevel > 0) {
      const nextAvailableLevel = Math.min(highestLevel + 1, LEVELS.length);
      dom.highestLevelDisplay.textContent = `Highest Level: ${nextAvailableLevel}`;
      showElement(dom.highestLevelDisplay);
    } else {
      hideElement(dom.highestLevelDisplay);
    }
  }

  // Show/hide continue button, restart button, and play button based on saved progress
  const savedProgress = loadGameProgress();
  if (dom.continueDetail) {
    if (savedProgress && isValidSaveExceptBoard(savedProgress)) {
      const livesLabel = savedProgress.lives === 1 ? 'life' : 'lives';
      dom.continueDetail.textContent =
        `Level ${savedProgress.level} · ${savedProgress.lives} ${livesLabel}`;
    } else {
      dom.continueDetail.textContent = '';
    }
  }
  if (savedProgress) {
    // If there's saved progress, show Continue and Restart, hide Play
    showElement(dom.continueBtn);
    showElement(dom.restartGameBtn);
    hideElement(dom.playBtn);
  } else {
    // If no saved progress, show Play and hide Continue and Restart
    hideElement(dom.continueBtn);
    hideElement(dom.restartGameBtn);
    showElement(dom.playBtn);
  }
  
  // Warn if the browser is blocking storage
  if (dom.storageNotice) {
    if (canSave()) {
      hideElement(dom.storageNotice);
    } else {
      showElement(dom.storageNotice);
    }
  }

  // Hide home button on menu
  hideElement(dom.homeBtn);

  // Reveal the menu once scores and save-dependent buttons are in their final state
  document.querySelector('.home-bottom')?.classList.remove('menu-loading');

  if (moveFocus) {focusHomeScreen();}
}

let selectedBackgroundId = null;

export function getEffectiveBackground() {
  if (selectedBackgroundId !== null && isBackgroundId(selectedBackgroundId)) {
    return selectedBackgroundId;
  }
  return getBackground();
}

export function setBoardBackground(id) {
  selectedBackgroundId = isBackgroundId(id) ? id : DEFAULT_BACKGROUND;
  refreshBoardBackground();
}

export function refreshBoardBackground() {
  if (!dom.container || !dom.container.classList.contains('game-active')) { return; }
  const zen = isZenMode();
  dom.container.classList.toggle('zen-active', zen);
  applyBoardBackground(dom.container, getEffectiveBackground(), {
    zen,
    levelMedals: getAllLevelMedals()
  });
}

export function showGameUI() {
  cancelMascotWalk();
  hideElement(dom.levelMapScreen);
  dom.container?.classList.remove('level-map-active');
  dom.container?.classList.add('game-active');
  dom.container?.classList.remove('home-active');
  refreshBoardBackground();
  dom.heading?.classList.add('sr-only');
  hideElement(dom.subtitle);
  hideElement(dom.menu);
  hideElement(dom.highScoreDisplay);
  hideElement(dom.highestLevelDisplay);

  // Always show both the container and the board
  dom.gameBoardContainer.classList.remove('hidden');
  dom.gameBoard.classList.remove('hidden');
  showElement(dom.scoreMovesWrapper);
  showElement(dom.levelDisplay);
  showElement(dom.scoreDisplay);
  if (isZenMode()) {
    // Zen shows score and match count only: no timer, moves, lives,
    // objectives or running total, whatever the Level timer setting says.
    dom.levelDisplay.textContent = 'Zen mode';
    hideElement(dom.movesDisplay);
    hideElement(dom.timerDisplay);
    hideElement(dom.livesDisplay);
    hideElement(dom.objectiveCounters);
    hideElement(dom.totalScoreDisplay);
    dom.matchesDisplay.textContent = `Matches: ${gameState.matchCount || 0}`;
    showElement(dom.matchesDisplay);
    showElement(dom.endZenSessionBtn);
  } else if (isReplayMode()) {
    showElement(dom.movesDisplay);
    if (gameState.timerMode === 'off') {
      hideElement(dom.timerDisplay);
    } else {
      showElement(dom.timerDisplay);
    }
    hideElement(dom.livesDisplay);
    showElement(dom.objectiveCounters);
    hideElement(dom.totalScoreDisplay);
    hideElement(dom.matchesDisplay);
    hideElement(dom.endZenSessionBtn);
  } else {
    showElement(dom.movesDisplay);
    if (gameState.timerMode === 'off') {
      hideElement(dom.timerDisplay);
    } else {
      showElement(dom.timerDisplay);
    }
    showElement(dom.livesDisplay);
    showElement(dom.objectiveCounters);
    showElement(dom.totalScoreDisplay);
    hideElement(dom.matchesDisplay);
    hideElement(dom.endZenSessionBtn);
  }
  showElement(dom.homeBtn);

  hideElement(dom.restartLevelModal);
}

export function showGameOver() {
  showElement(dom.gameOverModal);
}

export function hideGameOver() {
  hideElement(dom.gameOverModal);
}

export function goHome() {
  if (isReplayMode()) {
    returnToLevelMap();
    return;
  }
  if (isZenMode()) {saveZenBest();}
  // Auto-save progress before going home (a no-op in Zen mode, which is
  // never saved, so leaving Zen cannot touch level progress).
  autoSaveProgress();

  // Any swap still resolving belongs to the session being left: invalidate
  // it so its continuation cannot auto-save or resolve a win/lose against
  // the menu/levels state that replaces it.
  invalidateGameSession();
  hideElement(dom.zenSummaryModal);
  gameState.mode = 'levels';
  gameState.timerActive = false;
  stopTimer(gameState);

  // Return to menu
  showMenu();
}

/* -----------------------------------
   CHANGES FROM ANOTHER TAB
----------------------------------- */

let timerWasActive = false;
let otherTabChangePending = false;
let pendingTimerMode = null;

export function setPendingTimerMode(mode) {
  pendingTimerMode = isTimerMode(mode) ? mode : null;
}

export function getEffectiveTimerMode() {
  return pendingTimerMode ?? gameState.timerMode;
}

function applyPendingTimerMode() {
  if (pendingTimerMode !== null && isTimerMode(pendingTimerMode)) {
    gameState.timerMode = pendingTimerMode;
    pendingTimerMode = null;
  }
}

const OTHER_TAB_SAVED_MESSAGE =
  'Your game was saved in another tab. Which game do you want to keep?';
const OTHER_TAB_ENDED_MESSAGE =
  'Your game in another tab has ended. Keep playing this one?';

// The same modal element is reused for every change, so reset its wording and
// the choices that make sense for the current save state each time.
function setOtherTabModalState(hasSavedGame) {
  const message = hasSavedGame ? OTHER_TAB_SAVED_MESSAGE : OTHER_TAB_ENDED_MESSAGE;

  dom.otherTabMessage.textContent = message;
  dom.otherTabUseThisBtn.textContent = hasSavedGame ? 'Keep this game' : 'Keep playing';

  if (hasSavedGame) {
    // The other tab still has a game to go back to.
    showElement(dom.otherTabGoHomeBtn);
  } else {
    // There is nothing saved to go back to.
    hideElement(dom.otherTabGoHomeBtn);
  }

  return message;
}

// Called when another tab changes the saved game (the 'storage' event only
// fires in the other tabs, never in the tab that saved).
export function handleSavedGameChangedElsewhere() {
  // Zen sessions and replays are not saved, so a level save from another tab
  // must not interrupt one.
  if (isZenMode() || isReplayMode()) {return;}
  const inLevel = dom.gameBoardContainer &&
    !dom.gameBoardContainer.classList.contains('hidden');

  if (!inLevel) {
    // Home screen: refresh Continue, Play, Best Score and Highest Level
    showMenu({ moveFocus: false });
    return;
  }

  if (document.querySelector('.tutorial-overlay')) {
    otherTabChangePending = true;
    return;
  }

  if (dom.otherTabModal && !dom.otherTabModal.classList.contains('hidden')) {
    // The modal is already open (the timer is already paused), so keep
    // timerWasActive as it is and only refresh the wording and choices: the
    // other tab may have deleted the save it made a moment ago.
    const previousMessage = dom.otherTabMessage?.textContent;
    const message = setOtherTabModalState(Boolean(loadGameProgress()));
    if (document.activeElement === dom.otherTabGoHomeBtn && dom.otherTabGoHomeBtn.classList.contains('hidden')) {
      dom.otherTabUseThisBtn?.focus();
    }
    // Only announce a real change, so repeated saves don't re-read the same text.
    if (message !== previousMessage) {announce(message);}
    return;
  }

  // The timer may be paused by an open window (pauseTimerForModal() sets
  // timerActive to false while the level is still in play). Treat the timer
  // as running while a window holds the pause, so "Keep this game" restores
  // the countdown once the last window has closed.
  timerWasActive = gameState.timerActive || gameState.timerPaused || gameState.modalTimerPaused;
  gameState.timerActive = false;
  stopTimer(gameState);

  // The other tab may have saved, or it may have deleted the save (game over,
  // last level won, start again, localStorage.clear()). A storage event can't
  // tell these apart (key is null after clear()), so read the save itself.
  const message = setOtherTabModalState(Boolean(loadGameProgress()));

  openModal(dom.otherTabModal, {
    initialFocus: dom.otherTabUseThisBtn,
    dismissable: false
  });
  announce(message);
}

export function useThisTab() {
  closeModal(dom.otherTabModal);
  if (isZenMode()) {
    // Nothing to re-save and no countdown to resume in Zen mode.
    gameState.timerActive = true;
    timerWasActive = false;
    return;
  }
  if (gameState.levelComplete) {
    // autoSaveProgress() does nothing once the level is over, so re-save what
    // the result dialog saved. A null save means the game ended (Game Over or
    // the final level), so there is nothing to save.
    const levelEndSave = gameState.levelEndSave;
    if (levelEndSave) {
      saveLevelStartOrReport({ ...levelEndSave, timerMode: gameState.timerMode });
    } else {
      // The other tab may have saved after this game ended; drop that save so
      // Continue cannot reopen it, and say so if it can't be removed.
      clearProgressOrReport();
    }
  } else {
    autoSaveProgress();
  }
  if (timerWasActive) {
    gameState.timerActive = true;
    // While a window that pauses the timer (e.g. the Home confirmation) is
    // still open, keep the countdown paused; resumeTimerAfterModal() starts
    // the interval again when that window closes.
    if (gameState.timerMode !== 'off' && !gameState.modalTimerPaused) {restartTimerForLevel();}
  }
  timerWasActive = false;
}

// Starts (or restarts) the countdown for the level in play. Used both when
// "Keep this game" resumes the tab and when a modal that had paused the
// timer closes after the interval was cleared.
export function restartTimerForLevel() {
  if (isZenMode() || gameState.timerMode === 'off' || gameState.isTransitioning) {return;}
  startTimer(
    gameState,
    dom.timerDisplay,
    () => {
      stopHintTimer();
      handleLevelLose(dom.restartLevelModal, dom.confirmRestartBtn, dom.confirmNextLevelBtn, { reason: 'time', pause: true });
    }
  );
}

export function leaveForOtherTab() {
  hideElement(dom.otherTabModal);
  timerWasActive = false;
  gameState.timerActive = false;
  stopTimer(gameState);
  // A swap may still be resolving (animation awaits). Invalidate its
  // session like goHome() does, so its continuation aborts instead of
  // auto-saving (or resolving a win/lose) over the other tab's save below.
  invalidateGameSession();
  // Keep the other tab's save: do not auto-save here
  showMenu();
}

/* -----------------------------------
   TIMER SETTING
----------------------------------- */

// Remaining time is stored in the units of the mode it was saved under. When
// a level is continued under a different mode, scale it to the same share of
// the level's time so changing the setting can never grant extra time.
// No timer has no factor of its own, so it keeps the clock in Normal units.
function scaleRemainingTime(timer, fromMode, toMode) {
  const fromFactor = (TIMER_MODES[fromMode] || TIMER_MODES[DEFAULT_TIMER_MODE]).factor;
  const toFactor = (TIMER_MODES[toMode] || TIMER_MODES[DEFAULT_TIMER_MODE]).factor;
  const normalised = fromFactor === 0 ? timer : timer / fromFactor;
  // Keep the paused clock precise in No timer mode. Only round the final
  // countdown so it reaches the exact 30- and 10-second announcement points.
  return toFactor === 0 ? normalised : Math.floor(normalised * toFactor);
}

// Choosing a preference on the home screen doesn't mean it was played.
export function setTimerMode(mode) {
  if (!isTimerMode(mode)) {return;}
  pendingTimerMode = null;
  gameState.timerMode = mode;
  saveTimerMode(mode);
}

/* -----------------------------------
   STATE HELPERS
----------------------------------- */

export function resetGame() {
  gameState.mode = 'levels';
  gameState.matchCount = 0;
  gameState.longestCombo = 0;
  gameState.level = 1;
  gameState.lives = INITIAL_LIVES;
  gameState.keepGoingUsed = false;
  gameState.score = 0;
  gameState.totalScore = 0;
  gameState.medals = createEmptyMedals();
  // Start with the least generous mode until the first level starts.
  gameState.bestTimerMode = DEFAULT_TIMER_MODE;
}

function getCurrentBoardState() {
  const board = [];
  // Cells aren't tagged with dataset.row/col during normal play (only
  // restoreBoardState() sets those, when rebuilding from a save) — read
  // position from DOM order instead, which board.js always keeps row-major.
  const cells = Array.from(dom.gameBoard.querySelectorAll('.cell'));

  for (let i = 0; i < BOARD_SIZE; i++) {
    board[i] = [];
    for (let j = 0; j < BOARD_SIZE; j++) {
      const cell = cells[i * BOARD_SIZE + j];
      board[i][j] = {
        symbol: cell ? cell.textContent : '',
        special: cell?.dataset?.special || null
      };
    }
  }

  return board;
}


export function autoSaveProgress() {
  // Zen sessions and replays are never saved: they must not touch level progress.
  if (isZenMode() || isReplayMode()) {return;}
  // Only save if game is active and not at menu
  if (!gameState.levelComplete && gameState.level > 0) {
    const boardState = getCurrentBoardState();
    if (!saveGameProgress(gameState, boardState)) {
      reportSaveFailureOnce();
    }
  }
}

function loadObjectives(config) {
  gameState.objectivesLeft = {};

  if (!config.objectives) {return;}

  config.objectives.forEach((objective) => {
    gameState.objectivesLeft[objective.label] = objective.count;
  });
}


/* -----------------------------------
   BOARD
----------------------------------- */

function generateBoard() {
  setGameBoardRef(dom.gameBoard);
  generateGameBoard(
    dom.gameBoard,
    BOARD_SIZE,
    SYMBOLS,
    getSafeSymbol,
    hasPossibleMoves,
    setupBoardEvents
  );
}

function setupBoardEvents() {
  wireUpCellEvents(
    dom.gameBoard,
    boardEventHandlers.onDragStart,
    boardEventHandlers.onDrop,
    boardEventHandlers.onTouchStart,
    boardEventHandlers.onTouchEnd,
    boardEventHandlers.onActivate
  );
}

/* -----------------------------------
   GAME FLOW
----------------------------------- */

function renderTutorialHud(config) {
  if (!config) {return;}

  const timerMode = TIMER_MODES[gameState.timerMode] ? gameState.timerMode : DEFAULT_TIMER_MODE;
  const previewTimer = config.timer ? config.timer * TIMER_MODES[timerMode].factor : 0;
  const previewObjectivesLeft = {};
  (config.objectives || []).forEach((objective) => {
    previewObjectivesLeft[objective.label] = objective.count;
  });

  dom.levelDisplay.textContent = 'Level 1';
  updateTimerDisplay(dom.timerDisplay, previewTimer);
  if (timerMode === 'off') {
    hideElement(dom.timerDisplay);
  } else {
    showElement(dom.timerDisplay);
  }
  updateMovesDisplay(dom.movesDisplay, config.moves);
  updateScoreDisplay(dom.scoreDisplay, 0, { animate: false });
  updateLivesDisplay(dom.livesDisplay, INITIAL_LIVES);
  updateTotalScoreDisplay(dom.totalScoreDisplay, 0);
  updateObjectiveCounters(
    dom.objectiveCounters,
    config.objectives || [],
    { objectivesLeft: previewObjectivesLeft }
  );
}

function startFirstLevel() {
  startLevel(1, 'start');
  if (otherTabChangePending) {
    otherTabChangePending = false;
    handleSavedGameChangedElsewhere();
    return;
  }
  focusLevelScreen();
}

export function startGame() {
  if (gameState.isTransitioning) {return false;}
  hideGameOver();
  otherTabChangePending = false;

  resetGame();
  recordGamePlayed();
  const cleared = clearProgressOrReport(); // Clear any saved progress when starting new game
  showGameUI();

  updateLivesDisplay(dom.livesDisplay, gameState.lives);

  const level1Config = getLevelConfig(1);

  // Show tutorial on first game only, if not already completed
  if (!hasTutorialCompleted()) {
    renderTutorialHud(level1Config);
    showTutorial(startFirstLevel, {
      force: true,
      timerMode: gameState.timerMode,
      levelConfig: level1Config
    });
  } else {
    startFirstLevel();
  }

  return cleared;
}

export function replayTutorial() {
  if (gameState.isTransitioning) {return;}
  otherTabChangePending = false;

  const hadSavedGame = Boolean(loadGameProgress());
  hideGameOver();
  stopTimer(gameState);
  gameState.timerActive = false;
  showGameUI();

  const level1Config = getLevelConfig(1);
  renderTutorialHud(level1Config);

  showTutorial(() => {
    if (hadSavedGame) {
      showMenu();
    } else {
      resetGame();
      startFirstLevel();
    }
  }, { force: true, timerMode: gameState.timerMode, levelConfig: level1Config });
}

export function finishTutorialAndStart() {
  markTutorialCompleted();
  hideTutorialOverlay();
  startFirstLevel();
}

/* -----------------------------------
   ZEN MODE
----------------------------------- */

// Keep the starting best for the summary, even if the score is saved
// while the player is away from the tab.
let zenBestAtStart = 0;

// Keeps the score if it's the best Zen score, without ending the session.
export function saveZenBest() {
  const { saved } = saveZenBestScore(gameState.score);
  if (!saved) {reportSaveFailureOnce();}
  return saved;
}

// Zen is a separate, unending session: no timer (whatever the Level timer
// setting says), moves, lives or objectives, and only its best score is saved,
// apart from level progress, lives and Best Score.
export function startZenMode() {
  if (gameState.isTransitioning) {return false;}
  hideGameOver();
  cancelLevelTransition();
  stopTimer(gameState);
  gameState.timerPaused = false;
  gameState.modalTimerPaused = false;
  setSelectedCell(null);

  resetZenState();
  recordGamePlayed();
  zenBestAtStart = getZenBestScore();
  showGameUI();

  updateScoreDisplay(dom.scoreDisplay, gameState.score, { animate: false });
  dom.matchesDisplay.textContent = `Matches: ${gameState.matchCount}`;
  dom.objectiveCounters.innerHTML = '';

  generateBoard();
  focusLevelScreen();
  announce('Zen mode. No timer, moves, lives or objectives. Just enjoy matching.');
  return true;
}

// Ends the Zen session at the player's choice and shows its summary.
// Saves only the Zen best score and records no level outcome.
export function endZenSession() {
  if (!isZenMode()) {return;}
  if (gameState.isResolving) {
    if (!gameState.zenEndPending) {
      gameState.zenEndPending = true;
      gameState.timerActive = false;
    }
    return;
  }
  invalidateGameSession();
  gameState.timerActive = false;
  stopTimer(gameState);

  const saved = saveZenBest();
  const zenBest = getZenBestScore();
  const isNewBest = saved && gameState.score > zenBestAtStart && gameState.score === zenBest;

  dom.zenSummaryScore.textContent = `Score: ${formatScore(gameState.score)}`;
  dom.zenSummaryBest.textContent = `Zen best: ${formatScore(zenBest)}`;
  dom.zenSummaryNewBest.classList.toggle('hidden', !isNewBest);
  dom.zenSummaryMatches.textContent = `Matches: ${gameState.matchCount || 0}`;
  dom.zenSummaryLongestCombo.textContent = `Longest combo: ${gameState.longestCombo || 0}`;
  openModal(dom.zenSummaryModal, {
    initialFocus: dom.zenSummaryContinueBtn,
    returnFocus: dom.endZenSessionBtn,
    dismissable: true,
    onClose: () => {
      if (isZenMode()) {
        gameState.timerActive = true;
      }
    }
  });
  const bestAnnouncement = isNewBest
    ? `New Zen best: ${formatScore(zenBest)}!`
    : `Zen best ${formatScore(zenBest)}.`;
  announce(`Zen session ended. Score ${formatScore(gameState.score)}, ${gameState.matchCount || 0} matches, longest combo ${gameState.longestCombo || 0}. ${bestAnnouncement}`);
}

// Dismisses the Zen summary and carries on with the same session.
export function hideZenSummary() {
  if (isZenMode()) {
    gameState.timerActive = true;
  }
  closeModal(dom.zenSummaryModal, { returnFocus: dom.endZenSessionBtn });
}

export function continueGame() {
  if (gameState.isTransitioning) {return;}
  // A dialog opened on Continue owns the focus, so skip the level screen.
  if (continueSavedGame()) {return;}
  focusLevelScreen();
}

function continueSavedGame() {
  const savedProgress = loadGameProgress();
  
  if (!savedProgress) {
    // No saved progress, start new game
    startGame();
    return;
  }

  // A damaged or outdated save must never break the game
  if (!isValidSaveExceptBoard(savedProgress)) {
    // If the broken save could not be cleared, startGame() already told the
    // player so; do not replace that warning with this one.
    if (startGame()) {
      showNotice("Your saved game couldn't be loaded, so a new game was started.");
    }
    return;
  }

  // Only the board is bad: keep the progress and make a fresh board
  const boardState = isValidBoardState(savedProgress.boardState) ? savedProgress.boardState : null;

  stopTimer(gameState);
  restoreSavedState(savedProgress);

  hideGameOver();
  showGameUI();
  
  const config = getLevelConfig(savedProgress.level);
  if (!config) {
    startGame();
    return;
  }

  // Load objectives structure from config first
  loadObjectives(config);
  
  // Merge normalized saved objective progress over the config defaults.
  Object.assign(gameState.objectivesLeft, savedProgress.objectivesLeft || {});

  // Has to come before the checks for a lost level.
  if (finishWonLevel(config, boardState)) {return true;}

  if (restartLostLevel(savedProgress)) {return;}

  // Restore board state
  restoreBoardState(boardState);
  
  // Update UI
  renderLevel(config);

  if (handleEmptyClock(savedProgress, config)) {return true;}

  if (reopenKeepGoingModal(savedProgress)) {return true;}

  startSavedLevelTimer(config);
}

// Copies the saved values into gameState.
function restoreSavedState(savedProgress) {
  gameState.mode = 'levels';
  gameState.timerPaused = false;
  gameState.modalTimerPaused = false;
  gameState.level = savedProgress.level;
  gameState.lives = savedProgress.lives;
  gameState.score = savedProgress.score;
  gameState.totalScore = savedProgress.totalScore;
  gameState.movesLeft = savedProgress.movesLeft;
  restoreSavedTimer(savedProgress);
  gameState.levelComplete = false;
  gameState.timerActive = false;
  // Restore the one-use-per-level flag from the save so a reload can't
  // bring the Keep Going offer back on a level that already used it.
  gameState.keepGoingUsed = savedProgress.keepGoingUsed === true;
  // Bring back the best-score baseline from before this game started, so
  // the final result can still tell a record from a non-record.
  restoreBestScoreAtStart(savedProgress.bestScoreAtStart);
  gameState.medals = cleanMedalCounts(savedProgress.medals) || createEmptyMedals();
}

function restoreSavedTimer(savedProgress) {
  // The save remembers which setting its clock belongs to. Scale the
  // remaining time when the player continues under a different one, so
  // changing the setting never grants extra time. Older saves did not store
  // it; they were written under the default (Normal) setting.
  const savedTimerMode = isTimerMode(savedProgress.timerMode)
    ? savedProgress.timerMode
    : DEFAULT_TIMER_MODE;
  gameState.timer = scaleRemainingTime(savedProgress.timer, savedTimerMode, gameState.timerMode);
  // The most generous timer setting used so far this game survives reloads,
  // so a finished game's leaderboard entry is not just the last setting.
  const savedBestTimerMode = isTimerMode(savedProgress.bestTimerMode)
    ? savedProgress.bestTimerMode
    : savedTimerMode;
  gameState.bestTimerMode = mostGenerousTimerMode(savedBestTimerMode, gameState.timerMode);
}

// A move is saved shortly before its win is recorded. If the game was closed
// in between, record the win now. Returns whether the level was won.
function finishWonLevel(config, boardState) {
  if (!checkWinCondition(config)) {return false;}
  restoreBoardState(boardState);
  renderLevel(config);
  handleLevelWin();
  return true;
}

// Older versions saved the final move before recording the loss. Restart
// these saves and persist the repair so subsequent reloads stay playable,
// but only if the keep-going offer was already handled (keepGoingUsed).
// Returns whether the level was restarted.
function restartLostLevel(savedProgress) {
  if (savedProgress.movesLeft !== 0 || !savedProgress.keepGoingUsed) {return false;}
  gameState.totalScore = Math.max(0, savedProgress.totalScore - savedProgress.score);
  startLevel(savedProgress.level, 'start');
  saveLevelStartOrReport({
    level: gameState.level,
    lives: gameState.lives,
    totalScore: gameState.totalScore,
    timerMode: gameState.timerMode,
    keepGoingUsed: gameState.keepGoingUsed,
    bestScoreAtStart: savedProgress.bestScoreAtStart,
  });
  return true;
}

// A positive clock rounded down to zero has expired. Only a save with no clock
// to begin with gets the full time, including before Keep Going.
// Returns whether the level was lost.
function handleEmptyClock(savedProgress, config) {
  if (gameState.timerMode === 'off' || !config.timer || gameState.timer !== 0) {return false;}
  if (savedProgress.timer > 0) {
    handleLevelLose(dom.restartLevelModal, dom.confirmRestartBtn, dom.confirmNextLevelBtn, { reason: 'time' });
    return true;
  }
  gameState.timer = config.timer * TIMER_MODES[gameState.timerMode].factor;
  updateTimerDisplay(dom.timerDisplay, gameState.timer);
  return false;
}

// The tab was closed while the Keep Going dialog was open: reopen it
// (timer paused) instead of leaving a playable-looking board with 0 moves.
// Returns whether the dialog was reopened.
function reopenKeepGoingModal(savedProgress) {
  if (savedProgress.movesLeft !== 0 || savedProgress.keepGoingUsed) {return false;}
  // The save was taken while this dialog was open, so the level was in play
  // behind it. Restore that state before pausing, otherwise
  // pauseTimerForModal() records nothing as running and
  // resumeTimerAfterModal() leaves timerActive false after Keep Going, which
  // makes trySwap() reject every swap even with No timer.
  gameState.timerActive = true;
  gameState.modalWasRunning = pauseTimerForModal(gameState);
  showKeepGoingModal();
  return true;
}

function startSavedLevelTimer(config) {
  if (gameState.timerMode === 'off') {
    // No timer: the level is only lost by running out of moves. Keep the
    // remaining clock from the save so switching back to a timed mode later
    // continues from where the player left off instead of resetting.
    gameState.timerActive = true;
    playLevelTransition('screen', startCountdownWhenReady);
    return;
  }
  if (config.timer && gameState.timer > 0) {
    gameState.timerActive = true;
    playLevelTransition('screen', startCountdownWhenReady);
  }
}

function restoreBoardState(boardState) {
  setSelectedCell(null);
  // Set game board reference
  setGameBoardRef(dom.gameBoard);
  
  if (!boardState || boardState.length === 0) {
    // No board state saved, generate new board
    generateBoard();
    return;
  }
  
  // Treat a board with any blank tile as incomplete and make a fresh board
  const isFullBoard = boardState.every(row => row.every(entry => {
    const symbol = typeof entry === 'string' ? entry : entry?.symbol;
    return Boolean(symbol);
  }));
  
  if (!isFullBoard) {
    generateBoard();
    return;
  }
  
  // Clear existing board
  dom.gameBoard.innerHTML = '';
  
  // Recreate board from saved state (supports both legacy string and { symbol, special } saves)
  boardState.forEach((row, i) => {
    row.forEach((entry, j) => {
      const symbol = typeof entry === 'string' ? entry : (entry?.symbol || '');
      const special = symbol && typeof entry === 'object' && entry !== null ? (entry.special || null) : null;
      const cell = document.createElement('div');
      cell.classList.add('cell');
      cell.dataset.row = i;
      cell.dataset.col = j;
      cell.draggable = true;
      cell.tabIndex = 0;
      cell.setAttribute('role', 'button');
      dom.gameBoard.appendChild(cell);
      setTileData(cell, { symbol, special });
    });
  });
  
  // Wire up events
  wireUpCellEvents(
    dom.gameBoard,
    boardEventHandlers.onDragStart,
    boardEventHandlers.onDrop,
    boardEventHandlers.onTouchStart,
    boardEventHandlers.onTouchEnd,
    boardEventHandlers.onActivate
  );
}

export function startLevel(levelNumber, transition = null, { preserveMode = false } = {}) {
  const config = getLevelConfig(levelNumber);

  if (!config) {
    showMenu();
    return;
  }

  cancelLevelTransition();
  stopTimer(gameState);
  applyPendingTimerMode();
  const keepReplayMode = preserveMode && isReplayMode();
  gameState.mode = keepReplayMode ? 'replay' : 'levels';
  gameState.timerPaused = false;
  gameState.modalTimerPaused = false;
  setSelectedCell(null);
  gameState.level = levelNumber;
  resetGameState(config);
  if (!keepReplayMode) {
    gameState.bestTimerMode = mostGenerousTimerMode(gameState.bestTimerMode, gameState.timerMode);
  }

  renderLevel(config);
  generateBoard();

  if (gameState.timerMode === 'off') {
    hideElement(dom.timerDisplay);
  } else {
    showElement(dom.timerDisplay);
  }
  if (!otherTabChangePending) {
    playLevelTransition(transition, startCountdownWhenReady);
  }
}

function renderLevel(config) {
  dom.levelDisplay.textContent = isReplayMode()
    ? `Level ${gameState.level} (Replay)`
    : 'Level ' + gameState.level;

  updateTimerDisplay(dom.timerDisplay, gameState.timer);
  updateMovesDisplay(dom.movesDisplay, gameState.movesLeft);
  updateScoreDisplay(dom.scoreDisplay, gameState.score, { animate: false });
  updateLivesDisplay(dom.livesDisplay, gameState.lives);
  updateTotalScoreDisplay(dom.totalScoreDisplay, gameState.totalScore);

  updateObjectiveCounters(
    dom.objectiveCounters,
    config.objectives,
    gameState
  );
}

export function restartLevel() {
  hideGameOver();
  if (isZenMode()) {
    // A Zen session has no level to restart; start a fresh Zen session.
    startZenMode();
    closeModal(dom.restartLevelModal, { restoreFocus: false });
    focusLevelScreen();
    return;
  }
  if (isReplayMode()) {
    gameState.keepGoingUsed = false;
    startLevel(gameState.level, 'level', { preserveMode: true });
    closeModal(dom.restartLevelModal, { restoreFocus: false });
    focusLevelScreen();
    return;
  }
  startLevel(gameState.level, 'level');
  closeModal(dom.restartLevelModal, { restoreFocus: false });
  focusLevelScreen();
}

export function nextLevel() {
  // gameState.totalScore is already kept live in sync with each match's
  // score gain (see boardController.js's updateScoreAndObjectives), so it
  // already reflects the level just completed — adding gameState.score
  // again here would double-count it.

  // The final level never reaches this function: handleLevelWin() shows
  // the congratulations modal instead of the Level Complete modal, and it
  // owns the end-of-game logic (high score, clearing progress).
  if (isZenMode() || isReplayMode() || gameState.isTransitioning || gameState.level >= LEVELS.length) {return;}
  
  // A new level gets its own Keep Going offer, even if the level just
  // completed used it.
  gameState.keepGoingUsed = false;
  startLevel(gameState.level + 1, 'level');
  closeModal(dom.nextLevelModal, { restoreFocus: false });
  focusLevelScreen();
}
