// script.js - Application initialization and event binding

import {
  setBoardControllerDeps,
  resetHintTimer,
  stopHintTimer,
  setHintTrackingEnabled
} from './boardController.js';
import { showElement, hideElement, announce } from './utils.js';
import { updateMovesDisplay } from './ui.js';
import { gameState, isZenMode, setTouchStartCell } from './gameState.js';
import { pauseTimerForModal, resumeTimerAfterModal, pauseTimer, resumeTimer } from './timer.js';
import * as dom from './domElements.js';
import {
  showMenu,
  hideGameOver,
  startGame,
  replayTutorial,
  startZenMode,
  endZenSession,
  hideZenSummary,
  continueGame,
  restartLevel,
  nextLevel,
  goHome,
  handleSavedGameChangedElsewhere,
  showLeaderboard,
  hideLeaderboard,
  setTimerMode,
  useThisTab,
  leaveForOtherTab,
  restartTimerForLevel,
  autoSaveProgress,
  saveZenBest
} from './gameController.js';
import { STORAGE_KEY, getTimerMode, canSave, saveGameProgress, loadGameProgress } from './storage.js';
import { reportSaveFailureOnce } from './saveFailureNotice.js';
import { recordKeepGoing, evaluateAchievements, renderAchievementsScreen } from './achievements.js';
import { KEEP_GOING_MOVES } from './constants.js';


/* -----------------------------------
   EVENT BINDING
----------------------------------- */

function openConfirmHomeModal() {
  const confirmHomeModal = dom.confirmHomeModal;
  confirmHomeModal.classList.remove('hidden');
  const saveWorks = canSave();
  const inZenMode = gameState.mode === 'zen';
  const confirmHomeText = dom.confirmHomeText;
  if (confirmHomeText) {
    confirmHomeText.textContent = inZenMode
      ? 'Zen mode is not saved, so this session will end.'
      : saveWorks
        ? "We'll save your progress so you can carry on later."
        : "Your browser is blocking storage, so your progress won't be saved.";
  }

  const confirmHomeBtn = dom.confirmHomeBtn;
  if (confirmHomeBtn) {
    confirmHomeBtn.textContent = !inZenMode && saveWorks ? 'Save and go home' : 'Go home';
  }

  const wasRunning = pauseTimerForModal(gameState);
  const closeConfirmHomeModal = dom.closeConfirmHomeModal;
  if (closeConfirmHomeModal) { closeConfirmHomeModal.focus(); }

  function cleanup() {
    confirmHomeModal.classList.add('hidden');
    confirmHomeBtn.removeEventListener('click', handleConfirm);
    cancelHomeBtn.removeEventListener('click', handleCancel);
    closeConfirmHomeModal.removeEventListener('click', handleClose);
    closeConfirmHomeModal.removeEventListener('keydown', handleCloseKey);
  }

  function handleConfirm() {
    cleanup();
    goHome();
  }
  function handleCancel() {
    cleanup();
    resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
  }
  function handleClose() {
    cleanup();
    resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
  }
  function handleCloseKey(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      handleClose();
    }
  }

  const cancelHomeBtn = dom.cancelHomeBtn;
  confirmHomeBtn.addEventListener('click', handleConfirm);
  cancelHomeBtn.addEventListener('click', handleCancel);
  closeConfirmHomeModal.addEventListener('click', handleClose);
  closeConfirmHomeModal.addEventListener('keydown', handleCloseKey);
}

function bindEvents() {
  // Play Game button event
  if (dom.playBtn) {
    dom.playBtn.addEventListener('click', startGame);
  }

  // Zen mode button event
  if (dom.zenBtn) {
    dom.zenBtn.addEventListener('click', startZenMode);
  }

  // End session (Zen) shows the session summary; from there the player can
  // keep playing the same session or go home (which saves nothing in Zen).
  if (dom.endZenSessionBtn) {
    dom.endZenSessionBtn.addEventListener('click', endZenSession);
  }
  if (dom.zenSummaryContinueBtn) {
    dom.zenSummaryContinueBtn.addEventListener('click', hideZenSummary);
  }
  if (dom.zenSummaryHomeBtn) {
    dom.zenSummaryHomeBtn.addEventListener('click', goHome);
  }

  // Continue Game button event
  if (dom.continueBtn) {
    dom.continueBtn.addEventListener('click', continueGame);
  }

  // Home button event (during gameplay)
  if (dom.homeBtn) {
    dom.homeBtn.addEventListener('click', () => {
      // Only show confirm modal if in game (board is visible)
      if (!dom.gameBoardContainer.classList.contains('hidden')) {
        // The level has ended and its result dialog is on its way (win wave
        // or lose pause) or already open: it has its own way home, and the
        // result is already saved, so Home opens nothing over it.
        if (gameState.levelComplete) { return; }
        if (gameState.isResolving) {
          gameState.homePending = true;
          return;
        }
        openConfirmHomeModal();
      } else {
        goHome();
      }
    });
  }

  // Restarting from the menu clears the save, so ask first.
  const confirmRestartGameDialog = dom.confirmRestartGameDialog
  const keepProgressBtn = dom.keepProgressBtn;
  const startAgainBtn = dom.startAgainBtn;
  const restartGameBtn = dom.restartGameBtn;
  if (restartGameBtn && confirmRestartGameDialog && keepProgressBtn && startAgainBtn) {
    restartGameBtn.addEventListener('click', () => {
      if (confirmRestartGameDialog.open) { return; }
      confirmRestartGameDialog.returnValue = '';
      confirmRestartGameDialog.showModal();
      keepProgressBtn.focus();
    });
    keepProgressBtn.addEventListener('click', () => confirmRestartGameDialog.close());
    startAgainBtn.addEventListener('click', () => confirmRestartGameDialog.close('restart'));
    confirmRestartGameDialog.addEventListener('close', () => {
      if (confirmRestartGameDialog.returnValue === 'restart') {
        startGame();
      } else {
        restartGameBtn.focus();
      }
    });
  }

  // Restart modal events
  if (dom.confirmRestartBtn) {
    dom.confirmRestartBtn.addEventListener('click', restartLevel);
  }
  if (dom.cancelRestartBtn) {
    dom.cancelRestartBtn.addEventListener('click', () => {
      hideElement(dom.restartLevelModal);
    });
  }
  if (dom.closeRestartModal) {
    dom.closeRestartModal.addEventListener('click', () => {
      hideElement(dom.restartLevelModal);
    });
  }

  // Next level modal events
  if (dom.confirmNextLevelBtn) {
    dom.confirmNextLevelBtn.addEventListener('click', nextLevel);
  }
  if (dom.nextLevelHomeBtn) {
    dom.nextLevelHomeBtn.addEventListener('click', () => {
      goHome();
    });
  }

  // How to play modal events
  if (dom.howToPlayBtn) {
    dom.howToPlayBtn.addEventListener('click', () => {
      showElement(dom.howToPlayModal);
    });
  }
  if (dom.closeHowToPlay) {
    dom.closeHowToPlay.addEventListener('click', () => {
      hideElement(dom.howToPlayModal);
    });
  }
  if (dom.howToPlayModal) {
    const tutorialLink = dom.playTutorialLink;
    if (tutorialLink) {
      tutorialLink.addEventListener('click', () => {
        hideElement(dom.howToPlayModal);
        replayTutorial();
      });
    }
  }

  // Achievements screen events
  if (dom.achievementsBtn) {
    dom.achievementsBtn.addEventListener('click', () => {
      showElement(dom.achievementsModal);
      renderAchievementsScreen(dom.achievementsList);
    });
  }
  if (dom.closeAchievementsBtn) {
    dom.closeAchievementsBtn.addEventListener('click', () => {
      hideElement(dom.achievementsModal);
    });
  }

  // Leaderboard modal events
  if (dom.leaderboardBtn) {
    dom.leaderboardBtn.addEventListener('click', showLeaderboard);
  }
  if (dom.closeLeaderboard) {
    dom.closeLeaderboard.addEventListener('click', hideLeaderboard);
  }
  if (dom.leaderboardModal) {
    dom.leaderboardModal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { hideLeaderboard(); }
    });
  }

  // Game over modal events
  if (dom.gameOverPlayAgainBtn) {
    dom.gameOverPlayAgainBtn.addEventListener('click', () => {
      hideGameOver();
      startGame();
    });
  }
  if (dom.gameOverHomeBtn) {
    dom.gameOverHomeBtn.addEventListener('click', () => {
      hideGameOver();
      showMenu();
    });
  }

  // Saved game changed in another tab
  if (dom.otherTabUseThisBtn) {
    dom.otherTabUseThisBtn.addEventListener('click', useThisTab);
  }
  if (dom.otherTabGoHomeBtn) {
    dom.otherTabGoHomeBtn.addEventListener('click', leaveForOtherTab);
  }

  // Congratulations modal events
  if (dom.congratsPlayAgainBtn) {
    dom.congratsPlayAgainBtn.addEventListener('click', () => {
      hideElement(dom.congratsModal);
      startGame();
    });
  }
  if (dom.congratsHomeBtn) {
    dom.congratsHomeBtn.addEventListener('click', () => {
      hideElement(dom.congratsModal);
      showMenu();
    });
  }

  // Keep going modal events
  if (dom.keepGoingKeepBtn) {
    dom.keepGoingKeepBtn.addEventListener('click', async () => {
      gameState.movesLeft = Math.max(
        0,
        gameState.movesLeft + KEEP_GOING_MOVES
      );
      gameState.keepGoingUsed = true;
      recordKeepGoing();
      evaluateAchievements();
      updateMovesDisplay(dom.movesDisplay, gameState.movesLeft);
      autoSaveProgress();

      const wasRunning = gameState.modalWasRunning;
      hideElement(dom.keepGoingModal);
      gameState.modalWasRunning = false;
      resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
      announce(`${KEEP_GOING_MOVES} moves added. Keep playing.`);
    });
  }

  if (dom.keepGoingEndBtn) {
    dom.keepGoingEndBtn.addEventListener('click', async () => {
      gameState.keepGoingUsed = true;
      saveGameProgress(gameState, []);

      const wasRunning = gameState.modalWasRunning;
      gameState.modalWasRunning = false;
      const { handleLevelLose } = await import('./levelOutcomes.js');

      if (gameState.levelComplete) { return; }

      handleLevelLose(dom.restartLevelModal, dom.confirmRestartBtn, dom.confirmNextLevelBtn);
      hideElement(dom.keepGoingModal);
      resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
    });
  }

  // The tiles only hear about fingers that land on them. A second finger
  // anywhere else makes it a pinch too, so the first one's tile is forgotten.
  document.addEventListener('touchstart', (event) => {
    if (event.touches.length > 1) { setTouchStartCell(null); }
  }, { passive: true });
}


/* -----------------------------------
   INITIALIZATION
----------------------------------- */

function init() {
  setBoardControllerDeps({
    gameBoard: dom.gameBoard,
    movesDisplay: dom.movesDisplay,
    scoreDisplay: dom.scoreDisplay,
    totalScoreDisplay: dom.totalScoreDisplay,
    matchesDisplay: dom.matchesDisplay,
    openConfirmHomeModal
  });

  bindEvents();

  // Show the achievements badges (locked and unlocked) from the home screen.
  if (dom.achievementsList) {
    renderAchievementsScreen(dom.achievementsList);
  }

  // Timer setting (separate from the saved game)
  setTimerMode(getTimerMode());
  if (dom.timerModeSelect) {
    dom.timerModeSelect.value = gameState.timerMode;
    dom.timerModeSelect.addEventListener('change', () => setTimerMode(dom.timerModeSelect.value));
  }

  showMenu({ moveFocus: false });

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      handleSavedGameChangedElsewhere();
    }
  });

  // Pause the countdown while the tab is hidden, and save the current timer
  // when the page is hidden or closed during a level. In Zen, save only
  // the best score, without ending the session.
  let pausedByVisibility = false;
  const levelInProgress = () =>
    Boolean(dom.gameBoardContainer) &&
    !dom.gameBoardContainer.classList.contains('hidden') &&
    !gameState.levelComplete;
  const saveActiveGame = () => {
    if (levelInProgress() && isZenMode()) {
      saveZenBest();
      return;
    }
    if (
      levelInProgress() &&
      !document.querySelector('.tutorial-overlay') &&
      (!dom.otherTabModal || dom.otherTabModal.classList.contains('hidden'))
    ) {
      if (gameState.isResolving) {
        const savedProgress = loadGameProgress();
        if (savedProgress) {
          const saved = saveGameProgress(
            { ...savedProgress, timer: gameState.timer },
            savedProgress.boardState || []
          );
          if (!saved) { reportSaveFailureOnce(); }
        }
        return;
      }
      autoSaveProgress();
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopHintTimer();
      if (levelInProgress() && pauseTimer(gameState)) { pausedByVisibility = true; }
      saveActiveGame();
    } else {
      if (pausedByVisibility && levelInProgress()) { resumeTimer(gameState); }
      pausedByVisibility = false;
      if (levelInProgress()) { resetHintTimer(); }
    }
  });

  setHintTrackingEnabled(true);
  const handleHintInput = () => resetHintTimer();
  document.addEventListener('pointerdown', handleHintInput, { capture: true, passive: true });
  document.addEventListener('touchstart', handleHintInput, { capture: true, passive: true });
  document.addEventListener('keydown', handleHintInput, { capture: true });
  document.addEventListener('click', handleHintInput);

  window.addEventListener('pagehide', saveActiveGame);
}

// loadCheck.js shows the same message when this file doesn't get to run.
function start() {
  try {
    init();
    document.documentElement.dataset.gameReady = 'true';
    hideElement(dom.loadError);
  } catch (error) {
    console.error('The game could not start:', error);
    showElement(dom.loadError);
  }
}

document.addEventListener('DOMContentLoaded', start);
