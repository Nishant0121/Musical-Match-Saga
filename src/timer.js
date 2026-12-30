// timer.js - Handles timer logic for the game
import { updateTimerDisplay } from './ui.js';
import { announce } from './utils.js';

const ANNOUNCEMENT_POINTS = new Set([30, 10]);

function hasOpenModal() {
  return typeof document !== 'undefined' &&
    document.querySelector('.modal:not(.hidden), dialog[open]') !== null;
}

export function startTimer(gameState, timerDisplay, handleLevelLose) {
  // Zen mode never has a timer, whatever the Level timer setting says.
  if (gameState.mode === 'zen') {return;}
  clearInterval(gameState.timerInterval);
  // A new countdown never starts paused
  gameState.timerPaused = false;
  gameState.modalTimerPaused = false;
  const announcedPoints = new Set();

  if (gameState.timerActive) {
    updateTimerDisplay(timerDisplay, gameState.timer);
  }

  gameState.timerInterval = setInterval(() => {
    if (!gameState.timerActive || gameState.timerPaused || gameState.modalTimerPaused) {return;}

    gameState.timer = Math.max(0, gameState.timer - 1);
    updateTimerDisplay(timerDisplay, gameState.timer);

    if (
      ANNOUNCEMENT_POINTS.has(gameState.timer) &&
      !announcedPoints.has(gameState.timer) &&
      !gameState.levelComplete &&
      !hasOpenModal()
    ) {
      announcedPoints.add(gameState.timer);
      announce(`${gameState.timer} seconds left`);
    }

    if (gameState.timer === 0) {
      clearInterval(gameState.timerInterval);
      gameState.timerActive = false;

      // A move started before the deadline owns its outcome. Let it
      // finish resolving before deciding whether the level was won.
      if (!gameState.isResolving && !gameState.levelComplete && typeof handleLevelLose === 'function') {
        handleLevelLose();
      }
    }
  }, 1000);
}

export function stopTimer(gameState) {
  clearInterval(gameState.timerInterval);
  gameState.timerInterval = null;
}

// Pauses the countdown while a modal is open. Returns whether it was running.
export function pauseTimerForModal(gameState) {
  const wasRunning = !gameState.levelComplete && gameState.timerActive;
  if (wasRunning) {
    gameState.timerActive = false;
    // Record that a modal (not the timer itself) holds the pause, so the
    // other-tab handler can still treat the timer as running.
    gameState.modalTimerPaused = true;
  }
  return wasRunning;
}

export function resumeTimerAfterModal(gameState, wasRunning, restart) {
  gameState.modalTimerPaused = false;
  if (wasRunning && !gameState.levelComplete) {
    gameState.timerActive = true;
    // If the interval was cleared while the modal was open (an other-tab
    // change stops it), start it again instead of leaving a frozen timer.
    if (gameState.timerInterval === null && gameState.mode !== 'zen' && gameState.timerMode !== 'off' && typeof restart === 'function') {
      restart();
    }
  }
}

// Pauses the countdown without changing timerActive, so other code that saves
// and restores timerActive (modals, other-tab changes) is not affected.
// Returns whether a running countdown was paused.
export function pauseTimer(gameState) {
  const running = (gameState.timerInterval !== null || (gameState.isTransitioning && gameState.timerMode !== 'off')) &&
    gameState.timerActive &&
    !gameState.levelComplete &&
    !gameState.timerPaused;
  if (running) {gameState.timerPaused = true;}
  return running;
}

// Continues the countdown from the value it was paused at.
export function resumeTimer(gameState) {
  gameState.timerPaused = false;
}