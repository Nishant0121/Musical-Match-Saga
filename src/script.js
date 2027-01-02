// script.js - Application initialization and event binding

import {
  setBoardControllerDeps,
  resetHintTimer,
  stopHintTimer,
  setHintTrackingEnabled
} from './boardController.js';
import { showElement, hideElement, announce } from './utils.js';
import { openModal, closeModal } from './modal.js';
import { updateMovesDisplay } from './ui.js';
import { gameState, isZenMode, isReplayMode, setTouchStartCell } from './gameState.js';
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
  showLevelMap,
  hideLevelMap,
  returnToLevelMap,
  setTimerMode,
  setPendingTimerMode,
  getEffectiveTimerMode,
  setBoardBackground,
  getEffectiveBackground,
  refreshBoardBackground,
  useThisTab,
  leaveForOtherTab,
  restartTimerForLevel,
  autoSaveProgress,
  saveZenBest
} from './gameController.js';
import { STORAGE_KEY, TIMER_MODE_KEY, THEME_KEY, TEXT_SIZE_KEY, BACKGROUND_KEY, LEVEL_BESTS_KEY, getTimerMode, isTheme, getTheme, saveTheme, isTextSize, getTextSize, saveTextSize, getBackground, saveBackground, getAllLevelMedals, canSave, saveGameProgress, loadGameProgress, exportProgressSnapshot, importProgressSnapshot } from './storage.js';
import { getBackgroundStatus, resolveBackground } from './backgrounds.js';
import { encodeProgressCode, parseProgressCode } from './progressCode.js';
import { reportSaveFailureOnce } from './saveFailureNotice.js';
import { recordKeepGoing, evaluateAchievements, renderAchievementsScreen } from './achievements.js';
import { KEEP_GOING_MOVES, DEFAULT_THEME, DEFAULT_TEXT_SIZE } from './constants.js';


/* -----------------------------------
   EVENT BINDING
----------------------------------- */

let confirmHomeWasRunning = false;

function closeConfirmHomeAndResume() {
  const wasRunning = confirmHomeWasRunning;
  confirmHomeWasRunning = false;
  closeModal(dom.confirmHomeModal);
  resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
}

function openConfirmHomeModal() {
  const confirmHomeModal = dom.confirmHomeModal;
  if (!confirmHomeModal) { return; }
  const saveWorks = canSave();
  const inZenMode = gameState.mode === 'zen';
  const inReplayMode = isReplayMode();
  const confirmHomeText = dom.confirmHomeText;
  if (confirmHomeText) {
    confirmHomeText.textContent = inReplayMode
      ? 'Replays are not saved, so this replay will end.'
      : inZenMode
        ? 'Zen mode is not saved, so this session will end.'
        : saveWorks
          ? "We'll save your progress so you can carry on later."
          : "Your browser is blocking storage, so your progress won't be saved.";
  }

  const confirmHomeBtn = dom.confirmHomeBtn;
  if (confirmHomeBtn) {
    confirmHomeBtn.textContent = inReplayMode
      ? 'Back to map'
      : !inZenMode && saveWorks ? 'Save and go home' : 'Go home';
  }

  confirmHomeWasRunning = pauseTimerForModal(gameState);
  openModal(confirmHomeModal, {
    initialFocus: dom.closeConfirmHomeModal,
    returnFocus: dom.homeBtn,
    dismissable: true,
    onClose: () => {
      const wasRunning = confirmHomeWasRunning;
      confirmHomeWasRunning = false;
      resumeTimerAfterModal(gameState, wasRunning, restartTimerForLevel);
    }
  });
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

  // Confirm home modal events (bound once so repeated opens never leak listeners)
  if (dom.confirmHomeBtn) {
    dom.confirmHomeBtn.addEventListener('click', () => {
      confirmHomeWasRunning = false;
      closeModal(dom.confirmHomeModal, { restoreFocus: false });
      goHome();
    });
  }
  if (dom.cancelHomeBtn) {
    dom.cancelHomeBtn.addEventListener('click', closeConfirmHomeAndResume);
  }
  if (dom.closeConfirmHomeModal) {
    dom.closeConfirmHomeModal.addEventListener('click', closeConfirmHomeAndResume);
    dom.closeConfirmHomeModal.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        closeConfirmHomeAndResume();
      }
    });
  }

  // Level failed modal events
  if (dom.confirmRestartBtn) {
    dom.confirmRestartBtn.addEventListener('click', restartLevel);
  }
  if (dom.restartHomeBtn) {
    dom.restartHomeBtn.addEventListener('click', () => {
      goHome();
    });
  }

  // Next level modal events
  if (dom.confirmNextLevelBtn) {
    dom.confirmNextLevelBtn.addEventListener('click', nextLevel);
  }
  if (dom.backToMapBtn) {
    dom.backToMapBtn.addEventListener('click', returnToLevelMap);
  }
  if (dom.restartBackToMapBtn) {
    dom.restartBackToMapBtn.addEventListener('click', returnToLevelMap);
  }
  if (dom.nextLevelHomeBtn) {
    dom.nextLevelHomeBtn.addEventListener('click', () => {
      goHome();
    });
  }

  // Settings modal events (#660, #235, #630)
  if (dom.settingsBtn) {
    dom.settingsBtn.addEventListener('click', () => {
      syncSettingsRadios();
      if (dom.progressCodeCopyStatus) { dom.progressCodeCopyStatus.textContent = ''; }
      if (dom.progressCodeLoadStatus) { dom.progressCodeLoadStatus.textContent = ''; }
      if (dom.progressCodeError) {
        dom.progressCodeError.textContent = '';
        hideElement(dom.progressCodeError);
      }
      openModal(dom.settingsModal, {
        initialFocus: dom.closeSettings,
        returnFocus: dom.settingsBtn,
        dismissable: true
      });
    });
  }
  if (dom.closeSettings) {
    dom.closeSettings.addEventListener('click', () => {
      closeModal(dom.settingsModal);
    });
  }

  // Progress code copy/load events (#630)
  let pendingProgressData = null;

  if (dom.copyProgressBtn) {
    dom.copyProgressBtn.addEventListener('click', async () => {
      let code;
      try {
        code = encodeProgressCode(exportProgressSnapshot());
      } catch (err) {
        if (dom.progressCodeCopyStatus) {
          dom.progressCodeCopyStatus.textContent = err?.message || 'Could not create a progress code.';
        }
        return;
      }

      const showFallbackOutput = () => {
        if (dom.progressCodeOutputWrap && dom.progressCodeOutput) {
          showElement(dom.progressCodeOutputWrap);
          dom.progressCodeOutput.value = code;
          dom.progressCodeOutput.focus();
          dom.progressCodeOutput.select();
        }
        if (dom.progressCodeCopyStatus) {
          dom.progressCodeCopyStatus.textContent = 'Copy the code below manually.';
        }
      };

      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(code);
          if (dom.progressCodeOutputWrap) { hideElement(dom.progressCodeOutputWrap); }
          if (dom.progressCodeCopyStatus) {
            dom.progressCodeCopyStatus.textContent = 'Copied';
          }
          return;
        } catch {
          showFallbackOutput();
          return;
        }
      }
      showFallbackOutput();
    });
  }

  const showLoadProgressError = (message) => {
    if (dom.progressCodeLoadStatus) { dom.progressCodeLoadStatus.textContent = ''; }
    if (dom.progressCodeError) {
      dom.progressCodeError.textContent = message;
      showElement(dom.progressCodeError);
    }
  };

  if (dom.loadProgressBtn) {
    dom.loadProgressBtn.addEventListener('click', () => {
      if (dom.progressCodeError) {
        dom.progressCodeError.textContent = '';
        hideElement(dom.progressCodeError);
      }
      const parsed = parseProgressCode(dom.progressCodeInput?.value ?? '');
      if (!parsed.ok) {
        showLoadProgressError(parsed.message);
        return;
      }
      pendingProgressData = parsed.data;
      if (dom.confirmLoadProgressSummary) {
        dom.confirmLoadProgressSummary.textContent = `This code holds: ${parsed.summary}.`;
      }
      if (dom.confirmLoadProgressDialog && typeof dom.confirmLoadProgressDialog.showModal === 'function') {
        dom.confirmLoadProgressDialog.returnValue = '';
        dom.confirmLoadProgressDialog.showModal();
        dom.cancelLoadProgressBtn?.focus();
      }
    });
  }

  if (dom.cancelLoadProgressBtn && dom.confirmLoadProgressDialog) {
    dom.cancelLoadProgressBtn.addEventListener('click', () => {
      dom.confirmLoadProgressDialog.close('cancel');
    });
  }
  if (dom.confirmLoadProgressBtn && dom.confirmLoadProgressDialog) {
    dom.confirmLoadProgressBtn.addEventListener('click', () => {
      dom.confirmLoadProgressDialog.close('replace');
    });
  }
  if (dom.confirmLoadProgressDialog) {
    dom.confirmLoadProgressDialog.addEventListener('close', () => {
      const choice = dom.confirmLoadProgressDialog.returnValue;
      const dataToImport = pendingProgressData;
      pendingProgressData = null;

      if (choice !== 'replace' || !dataToImport) {
        dom.loadProgressBtn?.focus();
        return;
      }

      const result = importProgressSnapshot(dataToImport);
      if (!result.ok) {
        showLoadProgressError(result.message);
        dom.loadProgressBtn?.focus();
        return;
      }

      if (dom.progressCodeInput) { dom.progressCodeInput.value = ''; }
      if (dom.progressCodeLoadStatus) {
        dom.progressCodeLoadStatus.textContent = 'Progress loaded.';
      }
      if (dom.achievementsList) {
        renderAchievementsScreen(dom.achievementsList);
      }
      syncSettingsRadios();
      refreshBoardBackground();
      showMenu({ moveFocus: false });
      announce('Progress loaded.');
      if (dom.settingsModal && !dom.settingsModal.classList.contains('hidden')) {
        dom.closeSettings?.focus();
      } else {
        dom.settingsBtn?.focus();
      }
    });
  }

  // How to play modal events
  if (dom.howToPlayBtn) {
    dom.howToPlayBtn.addEventListener('click', () => {
      openModal(dom.howToPlayModal, {
        initialFocus: dom.closeHowToPlay,
        returnFocus: dom.howToPlayBtn,
        dismissable: true
      });
    });
  }
  if (dom.closeHowToPlay) {
    dom.closeHowToPlay.addEventListener('click', () => {
      closeModal(dom.howToPlayModal);
    });
  }
  if (dom.howToPlayModal) {
    const tutorialLink = dom.playTutorialLink;
    if (tutorialLink) {
      tutorialLink.addEventListener('click', () => {
        closeModal(dom.howToPlayModal, { restoreFocus: false });
        replayTutorial();
      });
    }
  }

  // Achievements screen events
  if (dom.achievementsBtn) {
    dom.achievementsBtn.addEventListener('click', () => {
      renderAchievementsScreen(dom.achievementsList);
      openModal(dom.achievementsModal, {
        initialFocus: dom.closeAchievementsBtn,
        returnFocus: dom.achievementsBtn,
        dismissable: true
      });
    });
  }
  if (dom.closeAchievementsBtn) {
    dom.closeAchievementsBtn.addEventListener('click', () => {
      closeModal(dom.achievementsModal);
    });
  }

  // Leaderboard modal events
  if (dom.leaderboardBtn) {
    dom.leaderboardBtn.addEventListener('click', showLeaderboard);
  }
  if (dom.closeLeaderboard) {
    dom.closeLeaderboard.addEventListener('click', hideLeaderboard);
  }

  // Level map screen events (#517)
  if (dom.levelMapBtn) {
    dom.levelMapBtn.addEventListener('click', showLevelMap);
  }
  if (dom.levelMapHomeBtn) {
    dom.levelMapHomeBtn.addEventListener('click', hideLevelMap);
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') { return; }
    if (!dom.levelMapScreen || dom.levelMapScreen.classList.contains('hidden')) { return; }
    if (document.querySelector('.modal:not(.hidden), dialog[open]')) { return; }
    event.preventDefault();
    hideLevelMap();
  });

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
      closeModal(dom.congratsModal, { restoreFocus: false });
      startGame();
    });
  }
  if (dom.congratsHomeBtn) {
    dom.congratsHomeBtn.addEventListener('click', () => {
      closeModal(dom.congratsModal, { restoreFocus: false });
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
      closeModal(dom.keepGoingModal, { returnFocus: dom.levelDisplay });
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

      handleLevelLose(dom.restartLevelModal, dom.confirmRestartBtn, dom.confirmNextLevelBtn, { reason: 'moves' });
      closeModal(dom.keepGoingModal, { restoreFocus: false });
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

function syncRadioGroup(radios, value) {
  radios.forEach((radio) => {
    radio.checked = radio.value === value;
  });
}

function syncBackgroundRadios(selectedId) {
  const levelMedals = getAllLevelMedals();
  const resolved = resolveBackground(selectedId, levelMedals);
  dom.backgroundRadios.forEach((radio) => {
    const status = getBackgroundStatus(radio.value, levelMedals);
    const label = radio.closest('label');
    const desc = label?.querySelector('.settings-option-desc');
    const locked = !status?.unlocked;
    radio.disabled = locked;
    radio.checked = radio.value === resolved;
    label?.classList.toggle('settings-option--locked', locked);
    if (desc && status) {
      desc.textContent = status.progressText;
    }
  });
  return resolved;
}

function syncSettingsRadios() {
  const timerMode = canSave() ? getTimerMode() : getEffectiveTimerMode();
  const pageTheme = document.documentElement.dataset.theme;
  const theme = canSave() ? getTheme() : (isTheme(pageTheme) ? pageTheme : DEFAULT_THEME);
  const pageTextSize = document.documentElement.classList.contains('text-large') ? 'large' : 'normal';
  const textSize = canSave() ? getTextSize() : pageTextSize;
  syncRadioGroup(dom.timerModeRadios, timerMode);
  syncRadioGroup(dom.themeRadios, theme);
  syncRadioGroup(dom.textSizeRadios, textSize);
  syncBackgroundRadios(canSave() ? getBackground() : getEffectiveBackground());
}

function applyTheme(theme) {
  const validTheme = isTheme(theme) ? theme : DEFAULT_THEME;
  if (validTheme === DEFAULT_THEME) {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = validTheme;
  }
  return validTheme;
}

function applyTextSize(size) {
  const validSize = isTextSize(size) ? size : DEFAULT_TEXT_SIZE;
  document.documentElement.classList.toggle('text-large', validSize === 'large');
  return validSize;
}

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
  dom.timerModeRadios.forEach((radio) => {
    radio.checked = radio.value === gameState.timerMode;
    radio.addEventListener('change', () => {
      if (radio.checked) {
        setTimerMode(radio.value);
      }
    });
  });

  // applyTheme.js has already set the saved theme before the first paint.
  // Keep the radio buttons in sync and apply subsequent changes straight away.
  const initialTheme = applyTheme(getTheme());
  dom.themeRadios.forEach((radio) => {
    radio.checked = radio.value === initialTheme;
    radio.addEventListener('change', () => {
      if (radio.checked) {
        const nextTheme = applyTheme(radio.value);
        saveTheme(nextTheme);
      }
    });
  });

  // applyTheme.js has already set the saved text size before the first paint.
  // Keep the radio buttons in sync and apply subsequent changes straight away.
  const initialTextSize = applyTextSize(getTextSize());
  dom.textSizeRadios.forEach((radio) => {
    radio.checked = radio.value === initialTextSize;
    radio.addEventListener('change', () => {
      if (radio.checked) {
        const nextTextSize = applyTextSize(radio.value);
        saveTextSize(nextTextSize);
      }
    });
  });

  // Board background setting (unlocked by medals, separate from saved game)
  const initialBackground = syncBackgroundRadios(getBackground());
  setBoardBackground(initialBackground);
  dom.backgroundRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked || radio.disabled) { return; }
      const resolved = resolveBackground(radio.value, getAllLevelMedals());
      saveBackground(resolved);
      setBoardBackground(resolved);
      syncBackgroundRadios(resolved);
    });
  });

  showMenu({ moveFocus: false });

  window.addEventListener('storage', (event) => {
    if (event.key === TIMER_MODE_KEY || event.key === null) {
      const nextTimerMode = getTimerMode();
      syncRadioGroup(dom.timerModeRadios, nextTimerMode);
      if (levelInProgress()) {
        setPendingTimerMode(nextTimerMode);
      } else {
        setPendingTimerMode(null);
        gameState.timerMode = nextTimerMode;
      }
    }
    if (event.key === THEME_KEY || event.key === null) {
      const nextTheme = applyTheme(getTheme());
      syncRadioGroup(dom.themeRadios, nextTheme);
    }
    if (event.key === TEXT_SIZE_KEY || event.key === null) {
      const nextTextSize = applyTextSize(getTextSize());
      syncRadioGroup(dom.textSizeRadios, nextTextSize);
    }
    if (event.key === BACKGROUND_KEY || event.key === LEVEL_BESTS_KEY || event.key === null) {
      const nextBackground = syncBackgroundRadios(getBackground());
      setBoardBackground(nextBackground);
      refreshBoardBackground();
    }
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
    if (levelInProgress() && isReplayMode()) {
      return;
    }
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
