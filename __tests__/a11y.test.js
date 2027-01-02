// a11y.test.js - Automated accessibility checks for the real page (#129)
//
// Loads index.html into jsdom, starts the real entry point (src/script.js)
// and runs axe over the home screen, the game screen and every modal, so a
// new accessibility error fails the test suite.
//
import fs from 'fs';
import path from 'path';
import { axe, toHaveNoViolations } from 'jest-axe';

let stopTimer;
let gameState;

expect.extend(toHaveNoViolations);

const AXE_OPTIONS = {
  rules: {
    // jsdom cannot work out colours, so colour contrast is checked by hand.
    'color-contrast': { enabled: false },
  },
};

const MODAL_IDS = [
  'keepGoingModal',
  'restartLevelModal',
  'nextLevelModal',
  'gameOverModal',
  'congratsModal',
  'howToPlayModal',
  'settingsModal',
  'achievementsModal',
  'leaderboardModal',
  'confirmHomeModal',
  'confirmRestartGameDialog',
  'confirmLoadProgressDialog',
  'otherTabModal',
  'zenSummaryModal',
];

function loadRealPage(page = 'index.html') {
  const html = fs.readFileSync(path.resolve(__dirname, '..', page), 'utf8');
  const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
  document.body.innerHTML = body;
}

function loadStylesheet(relPath) {
  const css = fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
}

describe('accessibility checks with axe', () => {
  beforeAll(async () => {
    jest.resetModules();
    loadRealPage();
    await import('../src/domElements.js');
    loadStylesheet('styles/base.css');
    // Axe hit-tests open native dialogs, but jsdom has no layout or hit testing.
    document.elementFromPoint ??= () => null;
    await import('../src/script.js');
    ({ stopTimer } = await import('../src/timer.js'));
    ({ gameState } = await import('../src/gameState.js'));
    document.dispatchEvent(new Event('DOMContentLoaded'));
  });

  afterAll(() => {
    stopTimer(gameState);
  });

  test('the home screen has no violations', async () => {
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  test('the game screen after pressing Play has no violations', async () => {
    document.getElementById('playBtn').click();
    expect(document.getElementById('game-board-container').classList.contains('hidden')).toBe(false);
    // Check accessibility while the first-play tutorial dialog is open
    const tutorialOverlay = document.querySelector('.tutorial-overlay');
    expect(tutorialOverlay).not.toBeNull();
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
    // Dismiss the tutorial and check accessibility of the live game screen
    tutorialOverlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.tutorial-overlay')).toBeNull();
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });

  test('the game screen keeps the h1 outside any hidden parent (#414)', () => {
    loadStylesheet('styles/game.css');
    document.getElementById('playBtn').click();

    const headings = document.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    const h1 = headings[0];
    expect(h1.classList.contains('sr-only')).toBe(true);

    // A display:none ancestor would hide the h1 from screen readers too,
    // so every ancestor up to <body> must stay rendered during play.
    let parent = h1.parentElement;
    while (parent && parent !== document.body) {
      expect(getComputedStyle(parent).display).not.toBe('none');
      parent = parent.parentElement;
    }

    // The rest of the home screen content is hidden instead.
    expect(getComputedStyle(document.querySelector('.home-top .home-description')).display).toBe('none');
    expect(getComputedStyle(document.querySelector('.home-bottom')).display).toBe('none');
  });

  test('every dialog in index.html is listed for axe testing', () => {
    const dialogIds = Array.from(document.querySelectorAll('dialog, [role="dialog"]'), (dialog) => dialog.id);
    expect(dialogIds.sort()).toEqual([...MODAL_IDS].sort());
  });

  test.each(MODAL_IDS)('the %s modal has no violations', async (modalId) => {
    const modal = document.getElementById(modalId);
    const isNativeDialog = modal.localName === 'dialog';
    // jsdom does not implement showModal().
    if (isNativeDialog) {
      modal.setAttribute('open', '');
    } else {
      modal.classList.remove('hidden');
    }
    try {
      const results = await axe(document.body, AXE_OPTIONS);
      expect(results).toHaveNoViolations();
      // Confirm axe reached a button inside this dialog.
      const buttonChecks = results.passes.find((rule) => rule.id === 'button-name');
      expect(buttonChecks?.nodes.some(({ target }) => modal.contains(document.querySelector(target[0])))).toBe(true);
    } finally {
      if (isNativeDialog) {
        modal.removeAttribute('open');
      } else {
        modal.classList.add('hidden');
      }
    }
  });

  test('the Leaderboard dialog opens from its button, is readable, and returns focus', async () => {
    localStorage.setItem('musicalMatchSaga.leaderboard', JSON.stringify([
      { score: 5400, level: 20, date: Date.UTC(2026, 11, 12, 12), timerMode: 'normal', completed: true },
      { score: 3200, level: 20, date: Date.UTC(2026, 11, 12, 11), timerMode: 'normal', completed: false },
      { score: 2100, level: 20, date: Date.UTC(2026, 11, 12, 10), timerMode: 'normal' },
      { score: 1240, level: 5, date: Date.UTC(2026, 11, 11, 12), timerMode: 'extra' }
    ]));

    const trigger = document.getElementById('leaderboardBtn');
    trigger.focus();
    trigger.click();

    const modal = document.getElementById('leaderboardModal');
    expect(modal.classList.contains('hidden')).toBe(false);
    // Focus lands inside the dialog, on its close button.
    expect(document.activeElement).toBe(document.getElementById('closeLeaderboard'));

    const rows = document.querySelectorAll('#leaderboardBody tr');
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('5,400');
    expect(rows[0].textContent).toContain('All 20 levels');
    expect(rows[0].textContent).toContain('Normal');
    expect(rows[1].textContent).toContain('3,200');
    expect(rows[1].textContent).toContain('Level 20');
    expect(rows[1].textContent).not.toContain('All 20 levels');
    expect(rows[2].textContent).toContain('2,100');
    expect(rows[2].textContent).toContain('Level 20');
    expect(rows[2].textContent).not.toContain('All 20 levels');
    expect(rows[3].textContent).toContain('Level 5');
    expect(rows[3].textContent).toContain('Extra time (x2)');
    expect(document.getElementById('leaderboardEmpty').classList.contains('hidden')).toBe(true);
    expect(document.querySelector('#leaderboardTable thead th').textContent).toBe('Rank');

    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();

    document.getElementById('closeLeaderboard').click();
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    // Escape also closes it and returns focus to the trigger.
    trigger.click();
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  test('the Settings button is first in tab order, opens and closes its dialog, and returns focus (#660)', async () => {
    const main = document.querySelector('main');
    const firstButton = main.querySelector('button:not(.hidden)');
    const trigger = document.getElementById('settingsBtn');
    const modal = document.getElementById('settingsModal');
    const closeBtn = document.getElementById('closeSettings');

    expect(firstButton).toBe(trigger);
    expect(trigger.getAttribute('aria-label')).toBe('Settings');
    expect(trigger.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');

    trigger.focus();
    trigger.click();
    expect(modal.classList.contains('hidden')).toBe(false);
    expect(document.activeElement).toBe(closeBtn);
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();

    closeBtn.click();
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    expect(modal.classList.contains('hidden')).toBe(false);
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(modal.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  test('the Level map screen opens, keeps h1 accessible, passes axe, and returns focus', async () => {
    loadStylesheet('styles/level-map.css');
    const trigger = document.getElementById('levelMapBtn');
    const mapScreen = document.getElementById('levelMapScreen');
    const heading = document.getElementById('levelMapHeading');
    trigger.focus();
    trigger.click();

    expect(mapScreen.classList.contains('hidden')).toBe(false);
    expect(document.activeElement).toBe(heading);

    const h1 = document.querySelector('h1');
    let parent = h1.parentElement;
    while (parent && parent !== document.body) {
      expect(getComputedStyle(parent).display).not.toBe('none');
      parent = parent.parentElement;
    }

    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();

    document.getElementById('levelMapHomeBtn').click();
    expect(mapScreen.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    expect(mapScreen.classList.contains('hidden')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(mapScreen.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    // Clicking the current level circle opens that level.
    trigger.click();
    const currentBtn = mapScreen.querySelector('.level-map-circle--interactive');
    expect(currentBtn).not.toBeNull();
    currentBtn.click();
    expect(mapScreen.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('game-board-container').classList.contains('hidden')).toBe(false);
  });
});

describe('accessibility checks with axe on the static pages', () => {
  test.each(['privacy.html', 'accessibility.html'])('the %s page has no violations', async (page) => {
    loadRealPage(page);
    expect(await axe(document.body, AXE_OPTIONS)).toHaveNoViolations();
  });
});
