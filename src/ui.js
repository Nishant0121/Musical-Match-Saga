import { announce, formatScore, formatTime, prefersReducedMotion } from './utils.js';
import { SYMBOL_TO_ICON } from './constants.js';
import {
  gameBoardContainer,
  scoreMovesWrapper,
  levelDisplay,
  totalScoreDisplay
} from './domElements.js';

export function showMenuPage(heading, subtitle, menu, gameBoard, movesDisplay, scoreDisplay, timerDisplay, livesDisplay, restartContainer) {
  const elementsToShow = [heading, subtitle, menu];
  const elementsToHide = [
    gameBoard,
    movesDisplay,
    scoreDisplay,
    timerDisplay,
    livesDisplay,
    restartContainer,
    gameBoardContainer,
    scoreMovesWrapper,
    levelDisplay,
    totalScoreDisplay
  ];

  elementsToShow.forEach(el => el?.classList.remove('hidden'));
  elementsToHide.forEach(el => el?.classList.add('hidden'));
}

const LIVES_LOST_CLASS = 'lives-lost';
const LIVES_GAINED_CLASS = 'lives-gained';
const livesLostFrames = new WeakMap();

export function updateLivesDisplay(livesDisplay, lives, { lost = false, gained = false } = {}) {
  if (!livesDisplay) { return; }
  livesDisplay.innerHTML = `<span aria-hidden="true"><img class="ui-icon" src="images/icons/heart.svg" alt=""></span> Lives: ${lives}`;

  const pendingFrame = livesLostFrames.get(livesDisplay);
  if (pendingFrame !== undefined && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(pendingFrame);
    livesLostFrames.delete(livesDisplay);
  }

  livesDisplay.classList?.remove(LIVES_LOST_CLASS, LIVES_GAINED_CLASS);
  const animClass = lost ? LIVES_LOST_CLASS : gained ? LIVES_GAINED_CLASS : null;
  if (!animClass) { return; }

  const addClass = () => {
    livesLostFrames.delete(livesDisplay);
    livesDisplay.classList?.add(animClass);
  };
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    livesLostFrames.set(livesDisplay, window.requestAnimationFrame(addClass));
  } else {
    addClass();
  }
}

const lowMovesWarned = new WeakMap();

export function updateMovesDisplay(movesDisplay, movesLeft) {
  if (!movesDisplay) { return; }
  movesDisplay.textContent = `Moves: ${movesLeft}`;
  const low = movesLeft <= 3 && movesLeft > 0;
  movesDisplay.classList?.toggle('low-moves', low);
  if (!low) {
    if (movesLeft > 3) { lowMovesWarned.delete(movesDisplay); }
    return;
  }
  if (!lowMovesWarned.get(movesDisplay)) {
    lowMovesWarned.set(movesDisplay, true);
    announce(`${movesLeft} moves left`);
  }
}

const SCORE_ANIMATION_DURATION = 400;
const scoreAnimations = new WeakMap();

function formatScoreText(score) {
  return `Score: ${formatScore(score)}`;
}

function announceFinalScore(score) {
  announce(formatScoreText(score));
}

export function updateScoreDisplay(scoreDisplay, score, { animate = true, announceResult = true } = {}) {
  if (!scoreDisplay) { return; }

  let animation = scoreAnimations.get(scoreDisplay);
  if (!animation) {
    const shownScore = Number((scoreDisplay.textContent || '').replace(/[^\d-]/g, ''));
    animation = {
      displayedScore: Number.isFinite(shownScore) ? shownScore : 0,
      frameId: null,
      generation: 0,
      targetScore: null,
    };
    scoreAnimations.set(scoreDisplay, animation);
  }

  if (animation.targetScore === score && animation.frameId !== null) { return; }

  if (animation.frameId !== null && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(animation.frameId);
  }
  animation.frameId = null;
  animation.targetScore = score;
  animation.generation += 1;

  const render = (value) => {
    animation.displayedScore = value;
    scoreDisplay.textContent = formatScoreText(value);
  };
  const canAnimate = animate && !prefersReducedMotion() &&
    typeof window.requestAnimationFrame === 'function';

  if (!canAnimate || animation.displayedScore === score) {
    render(score);
    if (announceResult) { announceFinalScore(score); }
    return;
  }

  const startScore = animation.displayedScore;
  const generation = animation.generation;
  let startTime = null;
  const step = (time) => {
    if (animation.generation !== generation) { return; }
    if (startTime === null) { startTime = time; }

    const progress = Math.min((time - startTime) / SCORE_ANIMATION_DURATION, 1);
    render(progress === 1 ? score : Math.round(startScore + (score - startScore) * progress));
    if (progress < 1) {
      animation.frameId = window.requestAnimationFrame(step);
      return;
    }

    animation.frameId = null;
    if (announceResult) { announceFinalScore(score); }
  };
  animation.frameId = window.requestAnimationFrame(step);
}

export function updateTotalScoreDisplay(display, totalScore) {
  if (display) {
    display.textContent = `Total Score: ${formatScore(totalScore)}`;
  }
}

export function updateHighScoreDisplay(highScoreDisplay, highScore) {
  if (highScoreDisplay) {
    highScoreDisplay.textContent = `Best Score: ${formatScore(highScore)}`;
    highScoreDisplay.classList.remove('hidden');
  }
}


export function updateObjectiveCounters(objectiveCountersContainer, objectives, state, animateChanges = false) {
  if (!objectiveCountersContainer) { return; }
  const previousValues = Array.from(objectiveCountersContainer.children, counter => Number(counter.dataset.value));
  objectiveCountersContainer.innerHTML = objectives
    .map((obj, index) => {
      const left = state.objectivesLeft?.[obj.label] ?? obj.count;
      const previousValue = previousValues[index];
      const decreased = animateChanges && Number.isFinite(previousValue) && left < previousValue;
      const classes = [];

      const iconSrc = SYMBOL_TO_ICON[obj.symbol];
      const symbolHtml = iconSrc
        ? `<img class="ui-icon objective-icon" src="${iconSrc}" alt="" aria-hidden="true">`
        : obj.symbol;

      if (left <= 0) {
        classes.push('done');
        if (decreased && previousValue > 0) { classes.push('objective-counter-complete-pop'); }
        const name = obj.label.charAt(0).toUpperCase() + obj.label.slice(1);
        return `<span class="${classes.join(' ')}" data-value="${left}" role="img" aria-label="${name}: done"><span class="objective-symbol">${symbolHtml}</span>: ✓</span>`;
      }

      if (decreased) { classes.push('objective-counter-pulse'); }
      const classAttribute = classes.length ? ` class="${classes.join(' ')}"` : '';
      return `<span${classAttribute} data-value="${left}"><span class="objective-symbol">${symbolHtml}</span>: ${left}</span>`;
    })
    .join('');
}

export function updateTimerDisplay(timerDisplay, timer) {
  if (!timerDisplay) { return; }

  timerDisplay.textContent = `Time: ${formatTime(timer)}`;
  if (timerDisplay.classList) {
    timerDisplay.classList.toggle('low-time', timer <= 10 && timer > 0);
  }
}
