// ui.test.js - Unit tests for ui.js
// Add your tests here

import fs from 'fs';
import path from 'path';
import { updateObjectiveCounters, updateMovesDisplay, updateLivesDisplay, updateScoreDisplay, updateTimerDisplay, showMenuPage, updateHighScoreDisplay, updateTotalScoreDisplay } from '../src/ui.js';
import * as utils from '../src/utils.js';

describe('UI functions', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="score-moves-wrapper"></div>
      <div id="levelDisplay"></div>
    `;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('updateObjectiveCounters handles null container gracefully', () => {
    expect(() => updateObjectiveCounters(null, [{ label: 'a', symbol: 'A', count: 1 }], { objectivesLeft: { a: 1 } })).not.toThrow();
  });

  test('updateObjectiveCounters renders correct spans and values', () => {
    const container = document.createElement('div');
    const objectives = [
      { label: 'red', symbol: '🔴', count: 5 },
      { label: 'blue', symbol: '🔵', count: 3 }
    ];
    const state = { objectivesLeft: { red: 2, blue: 1 } };
    updateObjectiveCounters(container, objectives, state);
    expect(container.children.length).toBe(2);
    expect(container.children[0].textContent).toBe('🔴: 2');
    expect(container.children[1].textContent).toBe('🔵: 1');
    expect(container.children[0].dataset.value).toBe('2');
    expect(container.children[0].classList.contains('objective-counter-pulse')).toBe(false);
  });

  test('updateObjectiveCounters does not animate an initial render when prior values are higher', () => {
    const container = document.createElement('div');
    container.innerHTML = '<span data-value="5">🎻: 5</span>';
    const objectives = [{ label: 'violin', symbol: '🎻', count: 5 }];

    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 2 } });

    expect(container.children[0].textContent).toBe(': 2');
    expect(container.children[0].querySelector('img')?.getAttribute('src')).toBe('images/instruments/violin.svg');
    expect(container.children[0].classList.contains('objective-counter-pulse')).toBe(false);
    expect(container.children[0].classList.contains('objective-counter-complete-pop')).toBe(false);
  });

  test('updateObjectiveCounters does not animate unchanged values', () => {
    const container = document.createElement('div');
    const objectives = [{ label: 'violin', symbol: '🎻', count: 5 }];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 3 } });

    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 3 } }, true);

    expect(container.children[0].dataset.value).toBe('3');
    expect(container.children[0].classList.contains('objective-counter-pulse')).toBe(false);
    expect(container.children[0].classList.contains('objective-counter-complete-pop')).toBe(false);
  });

  test('updateObjectiveCounters pulses only counters whose values decrease', () => {
    const container = document.createElement('div');
    const objectives = [
      { label: 'violin', symbol: '🎻', count: 5 },
      { label: 'piano', symbol: '🎹', count: 3 }
    ];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 5, piano: 2 } });

    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 3, piano: 2 } }, true);

    expect(container.children[0].classList.contains('objective-counter-pulse')).toBe(true);
    expect(container.children[0].dataset.value).toBe('3');
    expect(container.children[1].classList.contains('objective-counter-pulse')).toBe(false);
    expect(container.children[1].dataset.value).toBe('2');
  });

  test('updateObjectiveCounters marks an objective as done when it reaches zero', () => {
    const container = document.createElement('div');
    const objectives = [
      { label: 'violin', symbol: '🎻', count: 5 },
      { label: 'piano', symbol: '🎹', count: 3 }
    ];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 0, piano: 2 } });
    const [violin, piano] = container.children;
    expect(violin.classList.contains('done')).toBe(true);
    expect(violin.textContent).toBe(': ✓');
    expect(violin.querySelector('img')?.getAttribute('src')).toBe('images/instruments/violin.svg');
    expect(violin.getAttribute('aria-label')).toBe('Violin: done');
    expect(piano.classList.contains('done')).toBe(false);
    expect(piano.textContent).toBe(': 2');
    expect(piano.querySelector('img')?.getAttribute('src')).toBe('images/instruments/piano.svg');
    expect(piano.hasAttribute('aria-label')).toBe(false);
  });

  test('updateObjectiveCounters pops when an objective decreases to zero and preserves done markup', () => {
    const container = document.createElement('div');
    const objectives = [{ label: 'violin', symbol: '🎻', count: 5 }];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 1 } });

    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 0 } }, true);

    const [violin] = container.children;
    expect(violin.dataset.value).toBe('0');
    expect(violin.classList.contains('done')).toBe(true);
    expect(violin.classList.contains('objective-counter-complete-pop')).toBe(true);
    expect(violin.classList.contains('objective-counter-pulse')).toBe(false);
    expect(violin.textContent).toBe(': ✓');
    expect(violin.querySelector('img')?.getAttribute('src')).toBe('images/instruments/violin.svg');
    expect(violin.getAttribute('aria-label')).toBe('Violin: done');
  });

  test('updateObjectiveCounters does not replay the completion pop for an unchanged zero', () => {
    const container = document.createElement('div');
    const objectives = [{ label: 'violin', symbol: '🎻', count: 5 }];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 1 } });
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 0 } }, true);

    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 0 } }, true);

    expect(container.children[0].dataset.value).toBe('0');
    expect(container.children[0].classList.contains('done')).toBe(true);
    expect(container.children[0].classList.contains('objective-counter-complete-pop')).toBe(false);
  });

  test('updateObjectiveCounters removes the done state when an objective is not finished', () => {
    const container = document.createElement('div');
    const objectives = [{ label: 'violin', symbol: '🎻', count: 5 }];
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 0 } });
    expect(container.querySelector('.done')).not.toBeNull();
    // A new level (or a restart) renders the counters again with a full count
    updateObjectiveCounters(container, objectives, { objectivesLeft: { violin: 5 } });
    expect(container.querySelector('.done')).toBeNull();
    expect(container.children[0].textContent).toBe(': 5');
    expect(container.children[0].querySelector('img')?.getAttribute('src')).toBe('images/instruments/violin.svg');
  });

  test('updateObjectiveCounters uses obj.count as fallback if state key missing', () => {
    const container = document.createElement('div');
    const objectives = [
      { label: 'red', symbol: '🔴', count: 5 },
      { label: 'blue', symbol: '🔵', count: 3 }
    ];
    const state = { objectivesLeft: {} };
    updateObjectiveCounters(container, objectives, state);
    expect(container.children[0].textContent).toBe('🔴: 5'); // fallback to count
    expect(container.children[1].textContent).toBe('🔵: 3'); // fallback to count
  });

  test('updateLivesDisplay updates the lives display text with the correct value', () => {
    const livesDisplay = document.createElement('div');
    updateLivesDisplay(livesDisplay, 3);
    expect(livesDisplay.textContent.trim()).toBe('Lives: 3');
  });

  test('updateLivesDisplay hides the heart SVG from screen readers', () => {
    const livesDisplay = document.createElement('div');
    updateLivesDisplay(livesDisplay, 3);
    const heart = livesDisplay.querySelector('span[aria-hidden="true"] img');
    expect(heart).not.toBeNull();
    expect(heart.getAttribute('src')).toBe('images/icons/heart.svg');
    expect(heart.getAttribute('alt')).toBe('');
  });

  test('the lives counter in index.html starts with the markup updateLivesDisplay writes', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const page = document.createElement('div');
    page.innerHTML = html.match(/<div id="livesDisplay"[^>]*>[\s\S]*?<\/div>/)[0];
    const startingDisplay = page.firstElementChild;
    const updatedDisplay = document.createElement('div');
    updateLivesDisplay(updatedDisplay, 5);
    expect(startingDisplay.innerHTML).toBe(updatedDisplay.innerHTML);
  });

  test('updateLivesDisplay does not add lives-lost when drawing initially or resetting', () => {
    jest.useFakeTimers();
    const livesDisplay = document.createElement('div');
    livesDisplay.id = 'livesDisplay';

    updateLivesDisplay(livesDisplay, 5);
    jest.runAllTimers();
    expect(livesDisplay.classList.contains('lives-lost')).toBe(false);

    // Also cancels any pending loss frame when reset without { lost: true }.
    updateLivesDisplay(livesDisplay, 4, { lost: true });
    updateLivesDisplay(livesDisplay, 5);
    jest.runAllTimers();
    expect(livesDisplay.classList.contains('lives-lost')).toBe(false);
  });

  test('updateLivesDisplay removes and re-adds lives-lost on the next frame when a life is lost', () => {
    jest.useFakeTimers();
    const livesDisplay = document.createElement('div');
    livesDisplay.id = 'livesDisplay';
    livesDisplay.classList.add('lives-lost');

    updateLivesDisplay(livesDisplay, 3, { lost: true });
    expect(livesDisplay.classList.contains('lives-lost')).toBe(false);

    jest.runAllTimers();
    expect(livesDisplay.classList.contains('lives-lost')).toBe(true);
  });

  test('styles/game.css animates #livesDisplay.lives-lost and disables motion under reduced motion', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'game.css'), 'utf8');
    expect(css).toMatch(/#livesDisplay\.lives-lost\s*\{[^}]*animation:\s*livesLostFlash 500ms/);
    expect(css).toMatch(/#livesDisplay\.lives-lost span\s*\{[^}]*animation:\s*livesHeartShake 500ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*#livesDisplay\.lives-lost,\s*#livesDisplay\.lives-lost span\s*\{[^}]*animation:\s*none !important/);
  });

  test('styles/game.css styles .combo-word non-blocking and disables animation under reduced motion', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'game.css'), 'utf8');
    expect(css).toMatch(/\.combo-word\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.combo-word\s*\{[^}]*animation:\s*comboWordPop 1s/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.combo-word\s*\{\s*animation:\s*none;/);
  });
  
  test('updateMovesDisplay updates the moves display element correctly', () => {
    const movesDisplay = document.createElement('div');
    updateMovesDisplay(movesDisplay, 10);
    expect(movesDisplay.textContent).toBe('Moves: 10');
  });

  test('updateMovesDisplay warns once at 3 moves or fewer and clears on a new level', () => {
    const announce = jest.spyOn(utils, 'announce');
    const movesDisplay = document.createElement('div');

    updateMovesDisplay(movesDisplay, 4);
    expect(movesDisplay.classList.contains('low-moves')).toBe(false);
    expect(announce).not.toHaveBeenCalled();

    updateMovesDisplay(movesDisplay, 3);
    expect(movesDisplay.classList.contains('low-moves')).toBe(true);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('3 moves left');

    updateMovesDisplay(movesDisplay, 2);
    expect(movesDisplay.classList.contains('low-moves')).toBe(true);
    expect(announce).toHaveBeenCalledTimes(1);

    updateMovesDisplay(movesDisplay, 10);
    expect(movesDisplay.classList.contains('low-moves')).toBe(false);

    updateMovesDisplay(movesDisplay, 3);
    expect(announce).toHaveBeenCalledTimes(2);

    announce.mockRestore();
  });

  test('updateScoreDisplay updates the score display element correctly', () => {
    const scoreDisplay = document.createElement('div');
    updateScoreDisplay(scoreDisplay, 150, { animate: false });
    expect(scoreDisplay.textContent).toBe('Score: 150');
  });

  test('updateScoreDisplay counts up and announces only the final formatted score', () => {
    jest.useFakeTimers();
    const announce = jest.spyOn(utils, 'announce');
    const scoreDisplay = document.createElement('div');
    scoreDisplay.textContent = 'Score: 0';

    updateScoreDisplay(scoreDisplay, 1000);
    expect(scoreDisplay.textContent).toBe('Score: 0');
    expect(announce).not.toHaveBeenCalled();

    jest.advanceTimersByTime(200);
    expect(Number(scoreDisplay.textContent.replace(/\D/g, ''))).toBeGreaterThan(0);
    expect(Number(scoreDisplay.textContent.replace(/\D/g, ''))).toBeLessThan(1000);
    expect(announce).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);
    expect(scoreDisplay.textContent).toBe('Score: 1,000');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Score: 1,000');

    announce.mockRestore();
    jest.useRealTimers();
  });

  test('updateScoreDisplay retargets an in-progress count from the shown value', () => {
    jest.useFakeTimers();
    const announce = jest.spyOn(utils, 'announce');
    const scoreDisplay = document.createElement('div');
    scoreDisplay.textContent = 'Score: 0';

    updateScoreDisplay(scoreDisplay, 1000);
    jest.advanceTimersByTime(200);
    const shownBeforeRetarget = scoreDisplay.textContent;

    updateScoreDisplay(scoreDisplay, 2000);
    expect(scoreDisplay.textContent).toBe(shownBeforeRetarget);
    jest.advanceTimersByTime(500);

    expect(scoreDisplay.textContent).toBe('Score: 2,000');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Score: 2,000');

    announce.mockRestore();
    jest.useRealTimers();
  });

  test('updateScoreDisplay respects reduced motion', () => {
    jest.useFakeTimers();
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn(() => ({ matches: true }));
    const announce = jest.spyOn(utils, 'announce');
    const scoreDisplay = document.createElement('div');
    scoreDisplay.textContent = 'Score: 0';

    updateScoreDisplay(scoreDisplay, 1000);

    expect(scoreDisplay.textContent).toBe('Score: 1,000');
    expect(announce).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    expect(announce).toHaveBeenCalledTimes(1);

    announce.mockRestore();
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia;
    } else {
      delete window.matchMedia;
    }
    jest.useRealTimers();
  });

  test('updateScoreDisplay can synchronize a hidden score without announcing it', () => {
    const announce = jest.spyOn(utils, 'announce');
    const scoreDisplay = document.createElement('div');

    updateScoreDisplay(scoreDisplay, 1240, { animate: false, announceResult: false });

    expect(scoreDisplay.textContent).toBe('Score: 1,240');
    expect(announce).not.toHaveBeenCalled();
    announce.mockRestore();
  });

  test('score display is not a live region while its visual number animates', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const page = document.createElement('div');
    page.innerHTML = html.match(/<div id="scoreDisplay"[^>]*>/)[0];

    expect(page.firstElementChild.getAttribute('aria-live')).toBe('off');
  });

  test('updateTimerDisplay updates the timer display element correctly', () => {
    const timerDisplay = document.createElement('div');
    updateTimerDisplay(timerDisplay, 30);
    expect(timerDisplay.textContent).toBe('Time: 0:30');
    updateTimerDisplay(timerDisplay, 90);
    expect(timerDisplay.textContent).toBe('Time: 1:30');
    updateTimerDisplay(timerDisplay, 5);
    expect(timerDisplay.textContent).toBe('Time: 0:05');
    updateTimerDisplay(timerDisplay, 90.9);
    expect(timerDisplay.textContent).toBe('Time: 1:30');
    updateTimerDisplay(timerDisplay, -5);
    expect(timerDisplay.textContent).toBe('Time: 0:00');
  });

  test('the timer in index.html starts with the text updateTimerDisplay writes', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const page = document.createElement('div');
    page.innerHTML = html.match(/<div id="timerDisplay"[^>]*>[\s\S]*?<\/div>/)[0];
    const startingDisplay = page.firstElementChild;
    const updatedDisplay = document.createElement('div');
    updateTimerDisplay(updatedDisplay, 0);
    expect(startingDisplay.textContent).toBe(updatedDisplay.textContent);
  });

  test('styles/game.css uses tabular figures for #timerDisplay', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'game.css'), 'utf8');
    expect(css).toMatch(/#timerDisplay\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });
  
  test('showMenuPage shows menu elements and hides game elements', () => {
    document.body.innerHTML = `
      <div id="game-board-container"></div>
      <div id="score-moves-wrapper"></div>
      <div id="levelDisplay"></div>
      <div id="totalScoreDisplay"></div>
    `;

    const heading = document.createElement('h1');
    const subtitle = document.createElement('h2');
    const menu = document.createElement('div');
    const gameBoard = document.createElement('div');
    const movesDisplay = document.createElement('div');
    const scoreDisplay = document.createElement('div');
    const timerDisplay = document.createElement('div');
    const livesDisplay = document.createElement('div');
    const restartContainer = document.createElement('div');

    [heading, subtitle, menu, gameBoard, movesDisplay, scoreDisplay, timerDisplay, livesDisplay, restartContainer].forEach(el => {
      el.classList.add('hidden');
    });

    showMenuPage(
      heading,
      subtitle,
      menu,
      gameBoard,
      movesDisplay,
      scoreDisplay,
      timerDisplay,
      livesDisplay,
      restartContainer
    );

    expect(heading.classList.contains('hidden')).toBe(false);
    expect(subtitle.classList.contains('hidden')).toBe(false);
    expect(menu.classList.contains('hidden')).toBe(false);
    expect(gameBoard.classList.contains('hidden')).toBe(true);
    expect(movesDisplay.classList.contains('hidden')).toBe(true);
    expect(scoreDisplay.classList.contains('hidden')).toBe(true);
    expect(timerDisplay.classList.contains('hidden')).toBe(true);
    expect(livesDisplay.classList.contains('hidden')).toBe(true);
    expect(restartContainer.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('game-board-container').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('score-moves-wrapper').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('levelDisplay').classList.contains('hidden')).toBe(true);
    expect(document.getElementById('totalScoreDisplay').classList.contains('hidden')).toBe(true);
  });

  test('timer warning class is toggled correctly based on timer value', () => {
    const timerDisplay = document.createElement('div');
    updateTimerDisplay(timerDisplay, 15);
    expect(timerDisplay.classList.contains('low-time')).toBe(false);
    updateTimerDisplay(timerDisplay, 10);
    expect(timerDisplay.classList.contains('low-time')).toBe(true);
    updateTimerDisplay(timerDisplay, 5);
    expect(timerDisplay.classList.contains('low-time')).toBe(true);
    updateTimerDisplay(timerDisplay, 0);
    expect(timerDisplay.classList.contains('low-time')).toBe(false); // No warning at 0
  });

  test('updateHighScoreDisplay updates the high score display text and shows it', () => {
    const highScoreDisplay = document.createElement('div');
    highScoreDisplay.classList.add('hidden');
    updateHighScoreDisplay(highScoreDisplay, 200);
    expect(highScoreDisplay.textContent).toBe('Best Score: 200');
    expect(highScoreDisplay.classList.contains('hidden')).toBe(false);
  });

  test('updateTotalScoreDisplay updates the total score display text correctly', () => {
    const totalScoreDisplay = document.createElement('div');
    updateTotalScoreDisplay(totalScoreDisplay, 500);
    expect(totalScoreDisplay.textContent).toBe('Total Score: 500');
  });

  test('score displays format large numbers with thousands separators', () => {
    const score = document.createElement('div');
    const total = document.createElement('div');
    const best = document.createElement('div');
    updateScoreDisplay(score, 1240, { animate: false });
    updateTotalScoreDisplay(total, 13580);
    updateHighScoreDisplay(best, 113580);
    expect(score.textContent).toBe('Score: 1,240');
    expect(total.textContent).toBe('Total Score: 13,580');
    expect(best.textContent).toBe('Best Score: 113,580');
  });
});
jest.mock('../src/domElements.js', () => new Proxy({}, {
  get(_target, property) {
    const ids = {
      gameBoardContainer: 'game-board-container',
      scoreMovesWrapper: 'score-moves-wrapper',
      levelDisplay: 'levelDisplay',
      totalScoreDisplay: 'totalScoreDisplay'
    };
    return ids[property] ? globalThis.document.getElementById(ids[property]) : undefined;
  }
}));

