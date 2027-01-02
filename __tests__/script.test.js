
// script.test.js - Tests for the entry point, src/script.js (#163)
//
// Loads the real index.html body, mocks gameController.js, then starts
// script.js the way the browser does (DOMContentLoaded) and checks that
// every menu and modal button is wired to the right controller function
// or shows and hides the right modal.

import fs from 'fs';
import path from 'path';
import {
  BOARD_SIZE,
  KEEP_GOING_MOVES,
  SWAP_DURATION_MS,
  MATCH_CLEAR_DURATION_MS,
  TILE_DROP_DURATION_MS,
} from '../src/constants.js';

let canSave;
let loadGameProgress;
let gameState;
let timer;
let board;
let trySwap;
let levelOutcomes;
let achievements;

jest.mock('../src/storage.js', () => ({
  ...jest.requireActual('../src/storage.js'),
  canSave: jest.fn(() => true),
}));

jest.mock('../src/gameController.js', () => ({
  showMenu: jest.fn(),
  hideGameOver: jest.fn(),
  startGame: jest.fn(),
  replayTutorial: jest.fn(),
  startZenMode: jest.fn(),
  endZenSession: jest.fn(),
  hideZenSummary: jest.fn(),
  continueGame: jest.fn(),
  restartLevel: jest.fn(),
  nextLevel: jest.fn(),
  goHome: jest.fn(),
  handleSavedGameChangedElsewhere: jest.fn(),
  showLeaderboard: jest.fn(),
  hideLeaderboard: jest.fn(),
  showLevelMap: jest.fn(),
  hideLevelMap: jest.fn(),
  returnToLevelMap: jest.fn(),
  setTimerMode: jest.fn(),
  setPendingTimerMode: jest.fn(),
  getEffectiveTimerMode: jest.fn(() => 'normal'),
  setBoardBackground: jest.fn(),
  getEffectiveBackground: jest.fn(() => 'plain'),
  refreshBoardBackground: jest.fn(),
  useThisTab: jest.fn(),
  leaveForOtherTab: jest.fn(),
  restartTimerForLevel: jest.fn(),
  autoSaveProgress: jest.fn(),
  saveZenBest: jest.fn(),
}));

let gc;

function loadRealPage() {
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
  document.body.innerHTML = body;
}

function byId(id) {
  return document.getElementById(id);
}

function isHidden(id) {
  return byId(id).classList.contains('hidden');
}

function storageEvent(key) {
  const event = new Event('storage');
  event.key = key;
  return event;
}

function setDocumentHidden(hidden) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('index.html initial state', () => {
  test('starts in home mode with title visible, save-dependent controls hidden until ready, and noscript fallback', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const initialDocument = new DOMParser().parseFromString(html, 'text/html');
    const container = initialDocument.querySelector('.container');
    const homeTop = initialDocument.querySelector('.home-top');
    const homeBottom = initialDocument.querySelector('.home-bottom');
    const noscript = initialDocument.querySelector('noscript');
    const noscriptStylesheet = initialDocument.querySelector('noscript link[rel="stylesheet"]');
    const noscriptCss = fs.readFileSync(
      path.resolve(__dirname, '..', 'styles/noscript.css'),
      'utf8'
    );

    expect(container.classList.contains('home-active')).toBe(true);
    expect(container.classList.contains('game-active')).toBe(false);
    expect(homeTop.classList.contains('hidden')).toBe(false);
    expect(homeBottom.classList.contains('menu-loading')).toBe(true);
    expect(initialDocument.getElementById('highScoreDisplay').classList.contains('hidden')).toBe(false);
    expect(initialDocument.getElementById('highestLevelDisplay').classList.contains('hidden')).toBe(false);
    expect(noscript.textContent).toContain('Musical Match Saga needs JavaScript');
    expect(noscriptStylesheet?.getAttribute('href')).toBe('styles/noscript.css');
    expect(noscriptCss).toMatch(/\.home-bottom[\s\S]*\.menu[\s\S]*display:\s*none/);
    expect(html).not.toMatch(/\sstyle\s*=/i);
    expect(html).not.toMatch(/<style(?:\s|>)/i);
  });

  test('includes a hidden load error alert and loads loadCheck.js before the module entry script', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const initialDocument = new DOMParser().parseFromString(html, 'text/html');
    const loadError = initialDocument.getElementById('loadError');
    const loadCheckScript = initialDocument.querySelector('script[src="src/loadCheck.js"]');
    const moduleScript = initialDocument.querySelector('script[type="module"][src="src/script.js"]');

    expect(loadError).not.toBeNull();
    expect(loadError.classList.contains('noscript-message')).toBe(true);
    expect(loadError.classList.contains('hidden')).toBe(true);
    expect(loadError.getAttribute('role')).toBe('alert');
    expect(loadCheckScript).not.toBeNull();
    expect(loadCheckScript.hasAttribute('defer')).toBe(true);
    expect(loadCheckScript.getAttribute('type')).toBeNull();
    expect(Boolean(loadCheckScript.compareDocumentPosition(moduleScript) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});

describe('script.js entry point', () => {
  const initCalls = {};

  beforeAll(async () => {
    jest.resetModules();
    loadRealPage();
    ({ canSave, loadGameProgress } = await import('../src/storage.js'));
    ({ gameState } = await import('../src/gameState.js'));
    timer = await import('../src/timer.js');
    board = await import('../src/board.js');
    ({ trySwap } = await import('../src/boardController.js'));
    levelOutcomes = await import('../src/levelOutcomes.js');
    achievements = await import('../src/achievements.js');

    // jsdom renders <dialog>, but does not implement its open/close methods.
    for (const dialogId of ['confirmRestartGameDialog', 'confirmLoadProgressDialog']) {
      const dialog = byId(dialogId);
      if (dialog) {
        dialog.showModal = () => {
          dialog.open = true;
        };
        dialog.close = (value = '') => {
          dialog.open = false;
          dialog.returnValue = value;
          dialog.dispatchEvent(new Event('close'));
        };
      }
    }

    gc = await import('../src/gameController.js');
    await import('../src/script.js');
    document.dispatchEvent(new Event('DOMContentLoaded'));

    initCalls.showMenu = gc.showMenu.mock.calls.length;
    initCalls.setTimerModeArgs = gc.setTimerMode.mock.calls.map((call) => call[0]);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    canSave.mockReturnValue(true);
  });

  test('init shows the menu and applies the stored timer mode', () => {
    expect(initCalls.showMenu).toBe(1);
    expect(initCalls.setTimerModeArgs).toEqual(['normal']);
    expect(document.querySelector('input[name="timerMode"]:checked')?.value).toBe('normal');
    expect(document.querySelector('.home-bottom select')).toBeNull();
  });

  test('normal start marks the game ready and keeps loadError hidden', () => {
    expect(document.documentElement.dataset.gameReady).toBe('true');
    expect(isHidden('loadError')).toBe(true);
  });

  test('Play starts a game and Continue continues one', () => {
    byId('playBtn').click();
    expect(gc.startGame).toHaveBeenCalledTimes(1);

    byId('continueBtn').click();
    expect(gc.continueGame).toHaveBeenCalledTimes(1);
  });

  test('Zen mode starts a session, End session shows the summary, and its buttons work', () => {
    byId('zenBtn').click();
    expect(gc.startZenMode).toHaveBeenCalledTimes(1);

    byId('endZenSessionBtn').click();
    expect(gc.endZenSession).toHaveBeenCalledTimes(1);

    byId('zenSummaryContinueBtn').click();
    expect(gc.hideZenSummary).toHaveBeenCalledTimes(1);

    byId('zenSummaryHomeBtn').click();
    expect(gc.goHome).toHaveBeenCalledTimes(1);
  });

  test('New Game asks first, with a safe default and focus restored on cancel', () => {
    const trigger = byId('restartGameBtn');
    trigger.classList.remove('hidden');
    trigger.click();

    expect(gc.startGame).not.toHaveBeenCalled();

    const dialog = byId('confirmRestartGameDialog');
    const cancel = byId('keepProgressBtn');

    expect(dialog.open).toBe(true);
    expect(byId('confirmRestartGameTitle').textContent).toBe('Start a new game?');
    expect(cancel.textContent).toBe('Keep my progress');
    expect(document.activeElement).toBe(cancel);

    cancel.click();

    expect(dialog.open).toBe(false);
    expect(gc.startGame).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  test('only Start new game restarts the game from the beginning', () => {
    byId('restartGameBtn').click();
    expect(byId('startAgainBtn').textContent).toBe('Start new game');
    byId('startAgainBtn').click();

    expect(byId('confirmRestartGameDialog').open).toBe(false);
    expect(gc.startGame).toHaveBeenCalledTimes(1);
  });

  test('Settings button opens its modal, close button and Escape hide it, and focus returns (#660)', () => {
    const trigger = byId('settingsBtn');
    const modal = byId('settingsModal');
    const closeBtn = byId('closeSettings');

    expect(isHidden('settingsModal')).toBe(true);
    trigger.focus();
    trigger.click();
    expect(isHidden('settingsModal')).toBe(false);
    expect(document.activeElement).toBe(closeBtn);

    closeBtn.click();
    expect(isHidden('settingsModal')).toBe(true);
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    expect(isHidden('settingsModal')).toBe(false);
    modal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(isHidden('settingsModal')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  test('How to Play opens its modal and the close button hides it', () => {
    byId('howToPlayBtn').click();

    expect(isHidden('howToPlayModal')).toBe(false);

    byId('closeHowToPlay').click();

    expect(isHidden('howToPlayModal')).toBe(true);
  });

  test('Play the tutorial link in How to Play hides the modal and calls replayTutorial without starting a fresh game', () => {
    byId('howToPlayBtn').click();
    expect(isHidden('howToPlayModal')).toBe(false);

    byId('playTutorialLink').click();

    expect(isHidden('howToPlayModal')).toBe(true);
    expect(gc.replayTutorial).toHaveBeenCalledTimes(1);
    expect(gc.startGame).not.toHaveBeenCalled();
  });

  test('Leaderboard button opens its dialog and close hides it (Esc is handled by modal.js)', () => {
    byId('leaderboardBtn').click();
    expect(gc.showLeaderboard).toHaveBeenCalledTimes(1);

    byId('closeLeaderboard').click();
    expect(gc.hideLeaderboard).toHaveBeenCalledTimes(1);
  });

  test('Level failed buttons restart the level or go to the menu, and nothing just closes it', () => {
    byId('confirmRestartBtn').click();
    expect(gc.restartLevel).toHaveBeenCalledTimes(1);

    byId('restartHomeBtn').click();
    expect(gc.goHome).toHaveBeenCalledTimes(1);

    const labels = [...byId('restartLevelModal').querySelectorAll('button')].map((button) => button.textContent);
    expect(labels).toEqual(['Try again', 'Back to map', 'Home']);
  });

  test('next level modal buttons move on or go to the menu', () => {
    byId('nextLevelModal').classList.remove('hidden');
    byId('confirmNextLevelBtn').click();
    expect(gc.nextLevel).toHaveBeenCalledTimes(1);

    byId('nextLevelModal').classList.remove('hidden');
    byId('nextLevelHomeBtn').click();
    expect(gc.goHome).toHaveBeenCalledTimes(1);
  });

  test('game over modal buttons play again or go to the menu', () => {
    byId('gameOverPlayAgainBtn').click();
    expect(gc.hideGameOver).toHaveBeenCalledTimes(1);
    expect(gc.startGame).toHaveBeenCalledTimes(1);

    byId('gameOverHomeBtn').click();
    expect(gc.hideGameOver).toHaveBeenCalledTimes(2);
    expect(gc.showMenu).toHaveBeenCalledTimes(1);
  });

  test('Keep Going adds the configured moves and saves the current board', () => {
    gameState.movesLeft = 0;
    gameState.keepGoingUsed = false;
    gameState.levelComplete = false;
    gameState.modalWasRunning = false;

    byId('keepGoingModal').classList.remove('hidden');
    byId('keepGoingKeepBtn').click();

    expect(gameState.movesLeft).toBe(KEEP_GOING_MOVES);
    expect(gameState.keepGoingUsed).toBe(true);
    expect(isHidden('keepGoingModal')).toBe(true);
    expect(gc.autoSaveProgress).toHaveBeenCalledTimes(1);
  });

  test('End the Level hides Keep Going modal, loses one life, and shows restart modal', async () => {
    gameState.lives = 3;
    gameState.levelComplete = false;
    gameState.timerActive = false;
    gameState.keepGoingUsed = false;
    gameState.modalWasRunning = false;

    byId('keepGoingModal').classList.remove('hidden');

    byId('keepGoingEndBtn').click();

    // Wait for the dynamically imported level outcome handler.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(isHidden('keepGoingModal')).toBe(true);
    expect(gameState.lives).toBe(2);
    expect(gameState.levelComplete).toBe(true);
    expect(isHidden('restartLevelModal')).toBe(false);
    expect(byId('restartLevelReason').textContent).toBe('You ran out of moves.');
    expect(byId('restartLevelLives').textContent).toBe('2 lives left');
  });

  test('congratulations modal buttons play again or go to the menu', () => {
    byId('congratsModal').classList.remove('hidden');
    byId('congratsPlayAgainBtn').click();

    expect(isHidden('congratsModal')).toBe(true);
    expect(gc.startGame).toHaveBeenCalledTimes(1);

    byId('congratsHomeBtn').click();

    expect(isHidden('congratsModal')).toBe(true);
    expect(gc.showMenu).toHaveBeenCalledTimes(1);
  });

  test('other tab modal buttons pick a tab', () => {
    byId('otherTabUseThisBtn').click();
    expect(gc.useThisTab).toHaveBeenCalledTimes(1);

    byId('otherTabGoHomeBtn').click();
    expect(gc.leaveForOtherTab).toHaveBeenCalledTimes(1);
  });

  test('changing the timer radio applies the new mode', () => {
    const extraRadio = document.querySelector('input[name="timerMode"][value="extra"]');
    extraRadio.checked = true;
    extraRadio.dispatchEvent(new Event('change'));

    expect(gc.setTimerMode).toHaveBeenCalledWith('extra');
  });

  test('changing the theme radio applies data-theme and saves it, removing it for system', () => {
    const systemRadio = document.querySelector('input[name="theme"][value="system"]');
    const darkRadio = document.querySelector('input[name="theme"][value="dark"]');
    const hcRadio = document.querySelector('input[name="theme"][value="high-contrast"]');

    expect(systemRadio.checked).toBe(true);
    expect(document.documentElement.dataset.theme).toBeUndefined();

    darkRadio.checked = true;
    darkRadio.dispatchEvent(new Event('change'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('musicalMatchSaga.theme')).toBe('dark');

    hcRadio.checked = true;
    hcRadio.dispatchEvent(new Event('change'));
    expect(document.documentElement.dataset.theme).toBe('high-contrast');
    expect(localStorage.getItem('musicalMatchSaga.theme')).toBe('high-contrast');

    systemRadio.checked = true;
    systemRadio.dispatchEvent(new Event('change'));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem('musicalMatchSaga.theme')).toBe('system');
  });

  test('storage events for timerMode and theme sync radio buttons and defer timer changes during an active level (#235)', () => {
    // On the home screen, timerMode applies straight away.
    byId('game-board-container').classList.add('hidden');
    gameState.timerMode = 'normal';
    localStorage.setItem('musicalMatchSaga.timerMode', 'off');
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.timerMode' }));
    expect(gameState.timerMode).toBe('off');
    expect(gc.setPendingTimerMode).toHaveBeenCalledWith(null);
    expect(document.querySelector('input[name="timerMode"]:checked')?.value).toBe('off');

    // During an active level, keep the active level's timerMode unchanged and defer until next level.
    gc.setPendingTimerMode.mockClear();
    gameState.timerMode = 'normal';
    gameState.levelComplete = false;
    byId('game-board-container').classList.remove('hidden');
    localStorage.setItem('musicalMatchSaga.timerMode', 'extra');
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.timerMode' }));
    expect(gameState.timerMode).toBe('normal');
    expect(gc.setPendingTimerMode).toHaveBeenCalledWith('extra');
    expect(document.querySelector('input[name="timerMode"]:checked')?.value).toBe('extra');
    byId('game-board-container').classList.add('hidden');

    localStorage.setItem('musicalMatchSaga.theme', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.querySelector('input[name="theme"]:checked')?.value).toBe('dark');

    // Reset so later tests start from defaults.
    localStorage.removeItem('musicalMatchSaga.timerMode');
    localStorage.removeItem('musicalMatchSaga.theme');
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.timerMode' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.theme' }));
  });

  test('opening Settings checks the saved timer and theme options (#235)', () => {
    localStorage.setItem('musicalMatchSaga.timerMode', 'extra');
    localStorage.setItem('musicalMatchSaga.theme', 'high-contrast');

    byId('settingsBtn').click();
    expect(document.querySelector('input[name="timerMode"]:checked')?.value).toBe('extra');
    expect(document.querySelector('input[name="theme"]:checked')?.value).toBe('high-contrast');

    byId('closeSettings').click();
    localStorage.removeItem('musicalMatchSaga.timerMode');
    localStorage.removeItem('musicalMatchSaga.theme');
    gameState.timerMode = 'normal';
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.theme' }));
  });

  test('Board background radios stay locked until medals unlock them, and sync across tabs (#808)', () => {
    localStorage.setItem('musicalMatchSaga.levelBests', JSON.stringify({
      1: { score: 100, medal: 'silver' },
      2: { score: 100, medal: 'silver' },
      3: { score: 100, medal: 'gold' }
    }));
    byId('settingsBtn').click();
    const staveRadio = document.querySelector('input[name="background"][value="stave"]');
    expect(staveRadio.disabled).toBe(true);
    expect(byId('backgroundDescStave').textContent).toBe('Silver or gold on 5 levels (3 so far)');

    // Two more silver/gold wins unlock Stave lines and notes via storage event.
    localStorage.setItem('musicalMatchSaga.levelBests', JSON.stringify({
      1: { score: 100, medal: 'silver' },
      2: { score: 100, medal: 'silver' },
      3: { score: 100, medal: 'gold' },
      4: { score: 100, medal: 'silver' },
      5: { score: 100, medal: 'gold' }
    }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.levelBests' }));
    expect(staveRadio.disabled).toBe(false);
    expect(byId('backgroundDescStave').textContent).toBe('Unlocked');

    staveRadio.checked = true;
    staveRadio.dispatchEvent(new Event('change'));
    expect(localStorage.getItem('musicalMatchSaga.background')).toBe('stave');
    expect(gc.setBoardBackground).toHaveBeenCalledWith('stave');

    // Reset
    byId('closeSettings').click();
    localStorage.removeItem('musicalMatchSaga.levelBests');
    localStorage.removeItem('musicalMatchSaga.background');
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.levelBests' }));
  });

  test('Progress code Copy fallback, invalid rejection, Cancel and Replace work in Settings (#630)', async () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 1000, highestLevel: 3 }));
    localStorage.setItem('musicalMatchSaga.theme', 'dark');
    byId('settingsBtn').click();

    // Clipboard success.
    const writeText = jest.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    byId('copyProgressBtn').click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedCode = writeText.mock.calls[0][0];
    expect(copiedCode.startsWith('MMS2.')).toBe(true);
    expect(byId('progressCodeCopyStatus').textContent).toBe('Copied');

    // Clipboard failure reveals read-only fallback box.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: jest.fn(() => Promise.reject(new Error('denied'))) }
    });
    byId('copyProgressBtn').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(isHidden('progressCodeOutputWrap')).toBe(false);
    expect(byId('progressCodeOutput').value).toBe(copiedCode);

    // Invalid code shows alert without opening confirm dialog or changing storage.
    byId('progressCodeInput').value = 'MMS2.bad';
    byId('loadProgressBtn').click();
    expect(isHidden('progressCodeError')).toBe(false);
    expect(byId('confirmLoadProgressDialog').open).toBeFalsy();

    // Change device progress to 500, load copied code (1,000), cancel -> stays 500.
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 500 }));
    byId('progressCodeInput').value = copiedCode;
    byId('loadProgressBtn').click();
    expect(byId('confirmLoadProgressDialog').open).toBe(true);
    expect(byId('confirmLoadProgressSummary').textContent).toContain('Best Score 1,000');
    byId('cancelLoadProgressBtn').click();
    expect(JSON.parse(localStorage.getItem('musicalMatchSaga')).highScore).toBe(500);

    // Confirm Replace -> restores 1,000 while keeping theme 'dark'.
    byId('loadProgressBtn').click();
    byId('confirmLoadProgressBtn').click();
    expect(JSON.parse(localStorage.getItem('musicalMatchSaga')).highScore).toBe(1000);
    expect(localStorage.getItem('musicalMatchSaga.theme')).toBe('dark');
    expect(byId('progressCodeLoadStatus').textContent).toBe('Progress loaded.');
    // Focus stays on a visible control (never inside a hidden modal).
    expect(document.activeElement).not.toBe(
      isHidden('settingsModal') ? byId('closeSettings') : null
    );

    // Clean up.
    byId('closeSettings').click();
    localStorage.clear();
    delete navigator.clipboard;
    window.dispatchEvent(new StorageEvent('storage', { key: 'musicalMatchSaga.theme' }));
  });

  test('Text size radio group toggles text-large, saves preference, and syncs across tabs (#629)', () => {
    localStorage.removeItem('musicalMatchSaga.textSize');
    document.documentElement.classList.remove('text-large');

    byId('settingsBtn').click();
    const largeRadio = byId('textSizeLarge');
    const normalRadio = byId('textSizeNormal');

    largeRadio.checked = true;
    largeRadio.dispatchEvent(new Event('change'));
    expect(document.documentElement.classList.contains('text-large')).toBe(true);
    expect(localStorage.getItem('musicalMatchSaga.textSize')).toBe('large');

    // Reopening Settings keeps Large selected.
    byId('closeSettings').click();
    byId('settingsBtn').click();
    expect(document.querySelector('input[name="textSize"]:checked')?.value).toBe('large');

    // Changing back to Normal removes text-large and persists it.
    normalRadio.checked = true;
    normalRadio.dispatchEvent(new Event('change'));
    expect(document.documentElement.classList.contains('text-large')).toBe(false);
    expect(localStorage.getItem('musicalMatchSaga.textSize')).toBe('normal');

    // Cross-tab storage event updates both class and radio selection.
    localStorage.setItem('musicalMatchSaga.textSize', 'large');
    window.dispatchEvent(storageEvent('musicalMatchSaga.textSize'));
    expect(document.documentElement.classList.contains('text-large')).toBe(true);
    expect(document.querySelector('input[name="textSize"]:checked')?.value).toBe('large');

    // Clean up.
    byId('closeSettings').click();
    localStorage.removeItem('musicalMatchSaga.textSize');
    window.dispatchEvent(storageEvent('musicalMatchSaga.textSize'));
    expect(document.documentElement.classList.contains('text-large')).toBe(false);
  });

  test('opening Settings keeps in-use timer, theme and text size selected when storage is blocked (#859)', () => {
    canSave.mockReturnValue(false);
    gc.setTimerMode.mockImplementation((mode) => {
      gameState.timerMode = mode;
    });
    gc.getEffectiveTimerMode.mockImplementation(() => gameState.timerMode);
    const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    try {
      byId('settingsBtn').click();

      const noTimer = byId('timerModeOff');
      noTimer.checked = true;
      noTimer.dispatchEvent(new Event('change', { bubbles: true }));

      const darkTheme = byId('themeDark');
      darkTheme.checked = true;
      darkTheme.dispatchEvent(new Event('change', { bubbles: true }));

      const largeText = byId('textSizeLarge');
      largeText.checked = true;
      largeText.dispatchEvent(new Event('change', { bubbles: true }));

      byId('closeSettings').click();
      byId('settingsBtn').click();

      expect(document.querySelector('input[name="timerMode"]:checked')?.value).toBe('off');
      expect(document.querySelector('input[name="theme"]:checked')?.value).toBe('dark');
      expect(document.querySelector('input[name="textSize"]:checked')?.value).toBe('large');
      byId('closeSettings').click();
    } finally {
      canSave.mockReturnValue(true);
      gc.setTimerMode.mockReset();
      gc.getEffectiveTimerMode.mockImplementation(() => 'normal');
      getSpy.mockRestore();
      setSpy.mockRestore();
      gameState.timerMode = 'normal';
      delete document.documentElement.dataset.theme;
      document.documentElement.classList.remove('text-large');
      localStorage.removeItem('musicalMatchSaga.timerMode');
      localStorage.removeItem('musicalMatchSaga.theme');
      localStorage.removeItem('musicalMatchSaga.textSize');
    }
  });

  test('Level map button, Home button and Escape are wired to show/hide the map', () => {
    // Earlier mocked modal tests can leave dialogs visible in the shared DOM.
    document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
    const restartDialog = byId('confirmRestartGameDialog');
    if (restartDialog) { restartDialog.open = false; }

    byId('levelMapBtn').click();
    expect(gc.showLevelMap).toHaveBeenCalledTimes(1);

    byId('levelMapHomeBtn').click();
    expect(gc.hideLevelMap).toHaveBeenCalledTimes(1);

    gc.hideLevelMap.mockClear();
    byId('levelMapScreen').classList.add('hidden');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(gc.hideLevelMap).not.toHaveBeenCalled();

    // Escape closes the map when no dialog is open, and ignores Escape when one is.
    byId('levelMapScreen').classList.remove('hidden');
    byId('howToPlayModal').classList.remove('hidden');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(gc.hideLevelMap).not.toHaveBeenCalled();

    byId('howToPlayModal').classList.add('hidden');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(gc.hideLevelMap).toHaveBeenCalledTimes(1);
    byId('levelMapScreen').classList.add('hidden');
  });

  test('Home goes straight home when the board is not showing', () => {
    byId('homeBtn').click();

    expect(gc.goHome).toHaveBeenCalledTimes(1);
    expect(isHidden('confirmHomeModal')).toBe(true);
  });

  test('Home asks first while a game is showing, and Cancel backs out', () => {
    gameState.levelComplete = false;
    byId('game-board-container').classList.remove('hidden');
    byId('homeBtn').click();

    expect(isHidden('confirmHomeModal')).toBe(false);
    expect(gc.goHome).not.toHaveBeenCalled();

    byId('cancelHomeBtn').click();

    expect(isHidden('confirmHomeModal')).toBe(true);
    expect(gc.goHome).not.toHaveBeenCalled();

    byId('game-board-container').classList.add('hidden');
  });

  test('confirming the Home modal goes home', () => {
    gameState.levelComplete = false;
    byId('game-board-container').classList.remove('hidden');
    byId('homeBtn').click();
    byId('confirmHomeBtn').click();

    expect(gc.goHome).toHaveBeenCalledTimes(1);
    expect(isHidden('confirmHomeModal')).toBe(true);

    byId('game-board-container').classList.add('hidden');
  });

  test('Home dialog does not promise a save when storage is blocked', () => {
    gameState.levelComplete = false;
    canSave.mockReturnValue(false);
    byId('game-board-container').classList.remove('hidden');
    byId('homeBtn').click();

    expect(byId('confirmHomeText').textContent).toBe(
      "Your browser is blocking storage, so your progress won't be saved."
    );
    expect(byId('confirmHomeBtn').textContent).toBe('Go home');

    byId('cancelHomeBtn').click();
    byId('game-board-container').classList.add('hidden');
  });

  test('Home dialog says progress will be saved when going home', () => {
    gameState.levelComplete = false;
    canSave.mockReturnValue(true);
    byId('game-board-container').classList.remove('hidden');
    byId('homeBtn').click();

    expect(byId('confirmHomeText').textContent).toBe(
      "We'll save your progress so you can carry on later."
    );
    expect(byId('confirmHomeBtn').textContent).toBe('Save and go home');

    byId('cancelHomeBtn').click();
    byId('game-board-container').classList.add('hidden');
  });

  test('Home dialog text resets after reopening when storage works again', () => {
    gameState.levelComplete = false;
    byId('game-board-container').classList.remove('hidden');

    canSave.mockReturnValue(false);
    byId('homeBtn').click();

    expect(byId('confirmHomeText').textContent).toBe(
      "Your browser is blocking storage, so your progress won't be saved."
    );
    expect(byId('confirmHomeBtn').textContent).toBe('Go home');

    byId('cancelHomeBtn').click();

    canSave.mockReturnValue(true);
    byId('homeBtn').click();

    expect(byId('confirmHomeText').textContent).toBe(
      "We'll save your progress so you can carry on later."
    );
    expect(byId('confirmHomeBtn').textContent).toBe('Save and go home');

    byId('cancelHomeBtn').click();
    byId('game-board-container').classList.add('hidden');
  });

  test('a saved game changed in another tab is handled', () => {
    window.dispatchEvent(storageEvent('musicalMatchSaga'));
    expect(gc.handleSavedGameChangedElsewhere).toHaveBeenCalledTimes(1);

    window.dispatchEvent(storageEvent('musicalMatchSaga.backup'));
    expect(gc.handleSavedGameChangedElsewhere).toHaveBeenCalledTimes(1);

    window.dispatchEvent(storageEvent('someOtherKey'));
    expect(gc.handleSavedGameChangedElsewhere).toHaveBeenCalledTimes(1);

    window.dispatchEvent(storageEvent(null));
    expect(gc.handleSavedGameChangedElsewhere).toHaveBeenCalledTimes(2);
  });

  test('a second finger anywhere on the page forgets the tile under the first one', () => {
    const tile = document.createElement('div');
    const touch = (target, fingers) => {
      const event = new Event('touchstart', { bubbles: true });
      event.touches = Array(fingers).fill({ clientX: 0, clientY: 0 });
      target.dispatchEvent(event);
    };

    gameState.touchStartCell = tile;
    touch(byId('homeBtn'), 1);
    expect(gameState.touchStartCell).toBe(tile);

    touch(byId('homeBtn'), 2);
    expect(gameState.touchStartCell).toBeNull();
  });

  describe('pausing the timer when the tab is hidden', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      // Ensure the tab is visible and clear pausedByVisibility before stopping the timer.
      setDocumentHidden(false);
      delete document.hidden;
      jest.useRealTimers();
      timer.stopTimer(gameState);
      gameState.mode = 'levels';
      gameState.timer = 0;
      gameState.timerActive = false;
      gameState.timerPaused = false;
      gameState.levelComplete = false;
      byId('game-board-container').classList.add('hidden');
      byId('confirmHomeModal').classList.add('hidden');
      byId('otherTabModal').classList.add('hidden');
      document.querySelectorAll('.tutorial-overlay').forEach((el) => el.remove());
    });

    test('during a level, hiding the tab stops the countdown, and showing it again resumes from the same number of seconds', () => {
      byId('game-board-container').classList.remove('hidden');
      gameState.levelComplete = false;
      gameState.timerActive = true;
      gameState.timer = 15;

      timer.startTimer(gameState, byId('timerDisplay'), jest.fn());

      jest.advanceTimersByTime(2000);
      expect(gameState.timer).toBe(13);

      setDocumentHidden(true);
      jest.advanceTimersByTime(10000);

      expect(gameState.timer).toBe(13);
      expect(byId('timerDisplay').textContent).toBe('Time: 0:13');

      setDocumentHidden(false);
      expect(gameState.timer).toBe(13);

      jest.advanceTimersByTime(1000);

      expect(gameState.timer).toBe(12);
      expect(byId('timerDisplay').textContent).toBe('Time: 0:12');
    });

    test('on the home screen, hiding and showing the tab does nothing', () => {
      const pauseSpy = jest.spyOn(timer, 'pauseTimer');
      const resumeSpy = jest.spyOn(timer, 'resumeTimer');

      try {
        byId('game-board-container').classList.add('hidden');
        gameState.levelComplete = false;
        gameState.timerActive = false;
        gameState.timerPaused = false;
        gameState.timer = 15;

        setDocumentHidden(true);
        jest.advanceTimersByTime(5000);

        expect(pauseSpy).not.toHaveBeenCalled();
        expect(gameState.timerPaused).toBe(false);
        expect(gameState.timerActive).toBe(false);
        expect(gameState.timer).toBe(15);

        setDocumentHidden(false);
        jest.advanceTimersByTime(5000);

        expect(resumeSpy).not.toHaveBeenCalled();
        expect(gameState.timerPaused).toBe(false);
        expect(gameState.timerActive).toBe(false);
        expect(gameState.timer).toBe(15);
      } finally {
        pauseSpy.mockRestore();
        resumeSpy.mockRestore();
      }
    });

    test('after the level has ended, showing the tab does not restart the timer', () => {
      byId('game-board-container').classList.remove('hidden');
      gameState.levelComplete = false;
      gameState.timerActive = true;
      gameState.timer = 15;

      timer.startTimer(gameState, byId('timerDisplay'), jest.fn());

      setDocumentHidden(true);
      expect(gameState.timerPaused).toBe(true);

      gameState.levelComplete = true;
      setDocumentHidden(false);

      expect(gameState.timerPaused).toBe(true);

      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(15);
    });

    test('with a dialog open, hiding and showing the tab does not start the timer', () => {
      byId('game-board-container').classList.remove('hidden');
      gameState.levelComplete = false;
      gameState.timerActive = true;
      gameState.timer = 15;

      timer.startTimer(gameState, byId('timerDisplay'), jest.fn());

      // Opening the Home confirmation dialog pauses the timer via pauseTimerForModal.
      byId('homeBtn').click();

      expect(isHidden('confirmHomeModal')).toBe(false);
      expect(gameState.timerActive).toBe(false);

      setDocumentHidden(true);
      jest.advanceTimersByTime(5000);

      expect(gameState.timer).toBe(15);
      expect(gameState.timerActive).toBe(false);
      expect(gameState.timerPaused).toBe(false);

      setDocumentHidden(false);
      jest.advanceTimersByTime(5000);

      expect(gameState.timer).toBe(15);
      expect(gameState.timerActive).toBe(false);

      // Closing the dialog resumes the timer.
      byId('cancelHomeBtn').click();
      jest.advanceTimersByTime(1000);

      expect(gameState.timer).toBe(14);
    });

    test('closing the Home window after an other-tab change restarts the cleared interval', () => {
      jest.useFakeTimers();

      try {
        byId('game-board-container').classList.remove('hidden');
        gameState.levelComplete = false;
        gameState.timerActive = true;
        gameState.timer = 15;

        timer.startTimer(gameState, byId('timerDisplay'), jest.fn());

        // Home pauses the countdown; the other-tab handler then stops the interval.
        byId('homeBtn').click();
        expect(gameState.modalTimerPaused).toBe(true);

        timer.stopTimer(gameState);

        // Closing the Home window must hand control back to the controller,
        // which starts the interval again.
        byId('cancelHomeBtn').click();

        expect(gc.restartTimerForLevel).toHaveBeenCalledTimes(1);
        expect(gameState.timerActive).toBe(true);
        expect(gameState.modalTimerPaused).toBe(false);
      } finally {
        jest.useRealTimers();
        timer.stopTimer(gameState);
      }
    });

    test('firing visibilitychange with document.hidden true during a level pauses first and saves progress', () => {
      let pausedWhenSaved = null;
      let timerWhenSaved = null;
      gc.autoSaveProgress.mockImplementationOnce(() => {
        pausedWhenSaved = gameState.timerPaused;
        timerWhenSaved = gameState.timer;
      });

      byId('game-board-container').classList.remove('hidden');
      gameState.mode = 'levels';
      gameState.levelComplete = false;
      gameState.timerActive = true;
      gameState.timer = 30;

      timer.startTimer(gameState, byId('timerDisplay'), jest.fn());
      jest.advanceTimersByTime(5000);
      expect(gameState.timer).toBe(25);

      setDocumentHidden(true);

      expect(gc.autoSaveProgress).toHaveBeenCalledTimes(1);
      expect(pausedWhenSaved).toBe(true);
      expect(timerWhenSaved).toBe(25);

      setDocumentHidden(false);
      expect(gc.autoSaveProgress).toHaveBeenCalledTimes(1);
    });

    test('firing pagehide during a level saves progress', () => {
      byId('game-board-container').classList.remove('hidden');
      gameState.mode = 'levels';
      gameState.levelComplete = false;
      gameState.timer = 19;

      window.dispatchEvent(new Event('pagehide'));

      expect(gc.autoSaveProgress).toHaveBeenCalledTimes(1);
    });

    test('hiding or closing the page does not save level progress outside an active level', () => {
      // Home screen
      byId('game-board-container').classList.add('hidden');
      setDocumentHidden(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();

      // Completed level
      setDocumentHidden(false);
      byId('game-board-container').classList.remove('hidden');
      gameState.levelComplete = true;
      setDocumentHidden(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();

      // Zen mode
      setDocumentHidden(false);
      gameState.levelComplete = false;
      gameState.mode = 'zen';
      setDocumentHidden(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();

      expect(gc.saveZenBest).toHaveBeenCalledTimes(2);

      // Tutorial open
      setDocumentHidden(false);
      gameState.mode = 'levels';
      const tutorialOverlay = document.createElement('div');
      tutorialOverlay.className = 'tutorial-overlay';
      document.body.appendChild(tutorialOverlay);
      setDocumentHidden(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();
      tutorialOverlay.remove();

      // Changed-in-another-tab prompt open
      setDocumentHidden(false);
      byId('otherTabModal').classList.remove('hidden');
      setDocumentHidden(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();
    });
  });

  describe('Home button during a move', () => {
    function openModals() {
      return Array.from(document.querySelectorAll('.modal:not(.hidden)')).map((el) => el.id);
    }

    function closeModals() {
      document.querySelectorAll('.modal').forEach((el) => el.classList.add('hidden'));
    }

    function buildCalmBoard() {
      const gameBoard = byId('gameBoard');
      gameBoard.innerHTML = '';
      const pattern = ['🎹', '🎺', '🥁', '🎷', '🎵'];
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const cell = document.createElement('div');
          cell.className = 'cell';
          cell.dataset.row = r;
          cell.dataset.col = c;
          gameBoard.appendChild(cell);
          board.setTileData(cell, board.createTile(pattern[(r * 2 + c) % pattern.length], null));
        }
      }
    }

    function cellAt(row, col) {
      return byId('gameBoard').children[row * BOARD_SIZE + col];
    }

    function setCell(row, col, symbol) {
      board.setTileData(cellAt(row, col), board.createTile(symbol, null));
    }

    function queueMatch() {
      setCell(3, 0, '🎻');
      setCell(3, 1, '🎻');
      setCell(3, 2, '🥁');
      setCell(2, 2, '🎻');
      setCell(1, 2, '🎷');
      return trySwap(cellAt(2, 2), cellAt(3, 2));
    }

    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(board, 'getSafeSymbol').mockImplementation((grid, row, col) => {
        const pool = ['🎵', '🎹', '🎺', '🥁', '🎷'];
        return pool.find((sym) =>
          sym !== grid[row]?.[col - 1] &&
          sym !== grid[row]?.[col + 1] &&
          sym !== grid[row - 1]?.[col] &&
          sym !== grid[row + 1]?.[col]
        ) || pool[0];
      });
      jest.spyOn(board, 'hasPossibleMoves').mockReturnValue(true);
      localStorage.clear();
      levelOutcomes.resetBestScoreAtStart();
      levelOutcomes.resetFinishedGameRecorded();
      achievements.resetAchievementsProgress();
      closeModals();
      buildCalmBoard();
      byId('game-board-container').classList.remove('hidden');
      Object.assign(gameState, {
        mode: 'levels',
        sessionId: 1,
        matchCount: 0,
        longestCombo: 0,
        isResolving: false,
        zenEndPending: false,
        homePending: false,
        isTransitioning: false,
        level: 1,
        levelComplete: false,
        levelEndSave: null,
        timer: 0,
        timerInterval: null,
        timerActive: true,
        timerPaused: false,
        modalTimerPaused: false,
        timerMode: 'off',
        bestTimerMode: 'off',
        lives: 3,
        movesLeft: 10,
        score: 0,
        totalScore: 0,
        keepGoingUsed: false,
        modalWasRunning: false,
        objectivesLeft: { violin: 20, piano: 20 },
      });
    });

    afterEach(() => {
      if (!isHidden('confirmHomeModal')) {
        byId('cancelHomeBtn').click();
      }
      jest.clearAllTimers();
      jest.useRealTimers();
      jest.restoreAllMocks();
      gc.autoSaveProgress.mockReset();
      gc.goHome.mockReset();
      gc.endZenSession.mockReset();
      timer.stopTimer(gameState);
      localStorage.clear();
      levelOutcomes.resetBestScoreAtStart();
      levelOutcomes.resetFinishedGameRecorded();
      achievements.resetAchievementsProgress();
      byId('gameBoard').innerHTML = '';
      byId('game-board-container').classList.add('hidden');
      byId('achievementToasts').innerHTML = '';
      document.querySelectorAll('.win-celebration').forEach((el) => el.remove());
      closeModals();
      byId('confirmNextLevelBtn').classList.remove('hidden');
      Object.assign(gameState, {
        mode: 'levels',
        isResolving: false,
        zenEndPending: false,
        homePending: false,
        levelComplete: false,
        levelEndSave: null,
        timerActive: false,
        timerPaused: false,
        modalTimerPaused: false,
        timerMode: 'normal',
        bestTimerMode: 'normal',
        keepGoingUsed: false,
        modalWasRunning: false,
      });
    });

    test('Home during a winning move lets the win count and opens only Level Complete', async () => {
      gameState.objectivesLeft = { violin: 3, piano: 0 };
      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);
      expect(gc.goHome).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      expect(openModals()).toEqual([]);
      // The win is already saved while the wave plays, and Home during the
      // wave opens nothing over the result dialog.
      expect(loadGameProgress()).toEqual(
        expect.objectContaining({ level: 2, lives: 4, totalScore: 190 })
      );
      byId('homeBtn').dispatchEvent(new Event('pointerdown', { bubbles: true }));
      byId('homeBtn').click();
      expect(openModals()).toEqual([]);
      expect(gc.goHome).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1499);
      expect(openModals()).toEqual([]);
      await jest.advanceTimersByTimeAsync(1);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.levelComplete).toBe(true);
      expect(gameState.lives).toBe(4);
      expect(gameState.score).toBe(190);
      expect(openModals()).toEqual(['nextLevelModal']);
      expect(gc.goHome).not.toHaveBeenCalled();
      expect(loadGameProgress()).toEqual(
        expect.objectContaining({ level: 2, lives: 4, totalScore: 190 })
      );
    });

    test('Home during an ordinary move waits until it finishes, then saves its progress on confirm', async () => {
      let savedState = null;
      gc.autoSaveProgress.mockImplementation(() => {
        savedState = {
          score: gameState.score,
          movesLeft: gameState.movesLeft,
          objectivesLeft: { ...gameState.objectivesLeft },
        };
      });

      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);
      expect(gameState.timerActive).toBe(true);
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();
      expect(gc.goHome).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS);
      expect(isHidden('confirmHomeModal')).toBe(true);

      await jest.advanceTimersByTimeAsync(TILE_DROP_DURATION_MS);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.timerActive).toBe(false);
      expect(openModals()).toEqual(['confirmHomeModal']);
      expect(byId('confirmHomeBtn').textContent).toBe('Save and go home');
      expect(savedState).toEqual({
        score: 10,
        movesLeft: 9,
        objectivesLeft: { violin: 17, piano: 20 },
      });
      expect(gc.goHome).not.toHaveBeenCalled();

      byId('confirmHomeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gc.goHome).toHaveBeenCalledTimes(1);
    });

    test('Home during the last move that loses counts the loss once and opens only Level Failed', async () => {
      gameState.movesLeft = 1;
      gameState.keepGoingUsed = true;
      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      // The loss is already saved during the calm pause, and Home during
      // the pause opens nothing over the result dialog.
      expect(openModals()).toEqual([]);
      expect(gameState.lives).toBe(2);
      byId('homeBtn').click();
      expect(openModals()).toEqual([]);
      expect(gc.goHome).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(799);
      expect(openModals()).toEqual([]);
      await jest.advanceTimersByTimeAsync(1);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.levelComplete).toBe(true);
      expect(gameState.lives).toBe(2);
      expect(openModals()).toEqual(['restartLevelModal']);
      expect(gc.goHome).not.toHaveBeenCalled();
      expect(loadGameProgress()).toEqual(
        expect.objectContaining({ level: 1, lives: 2, score: 0, keepGoingUsed: true })
      );
    });

    test('Home during the last move with Keep Going available opens only Keep Going', async () => {
      gameState.movesLeft = 1;
      gameState.keepGoingUsed = false;
      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.levelComplete).toBe(false);
      expect(gameState.lives).toBe(3);
      expect(gameState.movesLeft).toBe(0);
      expect(openModals()).toEqual(['keepGoingModal']);
      expect(gc.goHome).not.toHaveBeenCalled();
    });

    test('a second Home press during a move changes nothing and opens the dialog once', async () => {
      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(gameState.homePending).toBe(true);
      expect(gameState.timerActive).toBe(true);
      expect(openModals()).toEqual([]);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS);
      byId('homeBtn').click();
      expect(gameState.homePending).toBe(true);
      expect(gameState.timerActive).toBe(true);
      expect(openModals()).toEqual([]);

      await jest.advanceTimersByTimeAsync(TILE_DROP_DURATION_MS);
      await move;

      expect(gameState.homePending).toBe(false);
      expect(openModals()).toEqual(['confirmHomeModal']);

      byId('cancelHomeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.timerActive).toBe(true);
    });

    test('Home during a reverted swap still opens the dialog after the swap finishes', async () => {
      const move = trySwap(cellAt(0, 0), cellAt(0, 1));
      await jest.advanceTimersByTimeAsync(100);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);

      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS - 100);
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.isResolving).toBe(true);

      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.movesLeft).toBe(10);
      expect(gameState.score).toBe(0);
      expect(cellAt(0, 0).textContent).toBe('🎹');
      expect(cellAt(0, 1).textContent).toBe('🎺');
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();
      expect(openModals()).toEqual(['confirmHomeModal']);
    });

    test('Home during a Zen move waits until the move finishes and shows Zen wording', async () => {
      Object.assign(gameState, {
        mode: 'zen',
        movesLeft: Infinity,
      });
      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      expect(isHidden('confirmHomeModal')).toBe(true);
      expect(gameState.homePending).toBe(true);
      expect(gameState.timerActive).toBe(true);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gameState.score).toBe(10);
      expect(gameState.matchCount).toBe(1);
      expect(gc.autoSaveProgress).not.toHaveBeenCalled();
      expect(openModals()).toEqual(['confirmHomeModal']);
      expect(byId('confirmHomeText').textContent).toBe(
        'Zen mode is not saved, so this session will end.'
      );
      expect(byId('confirmHomeBtn').textContent).toBe('Go home');
    });

    test('Home pressed alongside End session in Zen mode drops Home so only Zen summary opens', async () => {
      Object.assign(gameState, {
        mode: 'zen',
        movesLeft: Infinity,
      });
      gc.endZenSession.mockImplementationOnce(() => {
        gameState.zenEndPending = false;
        byId('zenSummaryModal').classList.remove('hidden');
      });

      const move = queueMatch();
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);

      byId('homeBtn').click();
      gameState.zenEndPending = true;
      expect(openModals()).toEqual([]);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      await move;

      expect(gameState.isResolving).toBe(false);
      expect(gameState.homePending).toBe(false);
      expect(gc.endZenSession).toHaveBeenCalledTimes(1);
      expect(openModals()).toEqual(['zenSummaryModal']);
    });
  });
});

describe('script.js start-up failure', () => {
  beforeEach(() => {
    delete document.documentElement.dataset.gameReady;
    loadRealPage();
  });

  afterEach(() => {
    delete document.documentElement.dataset.gameReady;
    jest.restoreAllMocks();
  });

  async function loadInitHandler() {
    let domContentLoadedHandler;
    const realAddEventListener = document.addEventListener.bind(document);
    const addListenerSpy = jest.spyOn(document, 'addEventListener').mockImplementation((type, handler, options) => {
      if (type === 'DOMContentLoaded') {
        domContentLoadedHandler = handler;
        return;
      }
      realAddEventListener(type, handler, options);
    });

    jest.resetModules();
    const isolatedGc = await import('../src/gameController.js');
    await import('../src/script.js');
    addListenerSpy.mockRestore();

    return { isolatedGc, domContentLoadedHandler };
  }

  test('shows loadError, logs the error, and does not mark the game ready when init throws', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { isolatedGc, domContentLoadedHandler } = await loadInitHandler();
    isolatedGc.showMenu.mockImplementationOnce(() => {
      throw new Error('startup boom');
    });

    domContentLoadedHandler();

    expect(isHidden('loadError')).toBe(false);
    expect(document.documentElement.dataset.gameReady).toBeUndefined();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  test('hides loadError and marks the game ready if init finishes after the error was shown', async () => {
    const { domContentLoadedHandler } = await loadInitHandler();
    byId('loadError').classList.remove('hidden');

    domContentLoadedHandler();

    expect(document.documentElement.dataset.gameReady).toBe('true');
    expect(isHidden('loadError')).toBe(true);
  });
});
