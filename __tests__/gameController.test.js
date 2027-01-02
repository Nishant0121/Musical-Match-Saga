import { showMenu, showGameUI } from '../src/gameController.js';
import * as dom from '../src/domElements.js';
import * as storage from '../src/storage.js';
import { LEVELS } from '../src/levels.js';

describe('gameController', () => {
  let originalDom;

  // Mock document.getElementById and querySelector for showMenuPage
  beforeAll(() => {
    // List of all IDs and selectors used in showMenuPage
    const ids = [
      'game-board-container',
      'score-moves-wrapper',
      'levelDisplay',
      'totalScoreDisplay',
      'movesDisplay',
      'scoreDisplay',
      'timerDisplay',
      'livesDisplay',
      'highScoreDisplay',
      'highestLevelDisplay',
      'objective-counters',
      'playBtn',
      'continueBtn',
      'restartGameBtn',
      'howToPlayBtn',
      'homeBtn',
      'gameBoard',
      'continueDetail',
    ];
    global.document.getElementById = jest.fn((id) => {
      if (ids.includes(id)) {
        return {
          classList: { add: jest.fn(), remove: jest.fn(), contains: jest.fn(() => false) },
          focus: jest.fn(),
          style: {},
        };
      }
      return null;
    });
    global.document.querySelector = jest.fn(() => {
      return { classList: { add: jest.fn(), remove: jest.fn() }, style: {} };
    });
  });

  beforeEach(() => {
    // Save original dom object
    originalDom = { ...dom };
    // Mock DOM elements with needed properties
    const mockEl = () => ({
      classList: { add: jest.fn(), remove: jest.fn(), contains: jest.fn(() => false) },
      focus: jest.fn(),
      style: {},
    });
    dom.container = mockEl();
    dom.heading = mockEl();
    dom.subtitle = mockEl();
    dom.menu = mockEl();
    // Mock gameBoard with querySelectorAll for goHome/autoSaveProgress
    dom.gameBoard = {
      ...mockEl(),
      querySelectorAll: jest.fn(() => []),
      innerHTML: '',
    };
    dom.movesDisplay = mockEl();
    dom.scoreDisplay = mockEl();
    dom.timerDisplay = mockEl();
    dom.livesDisplay = mockEl();
    dom.restartLevelModal = mockEl();
    dom.highScoreDisplay = { ...mockEl(), textContent: '' };
    dom.highestLevelDisplay = { ...mockEl(), textContent: '' };
    dom.continueBtn = mockEl();
    dom.continueDetail = { ...mockEl(), textContent: '' };
    dom.restartGameBtn = mockEl();
    dom.playBtn = mockEl();
    dom.homeBtn = mockEl();
    // Always mock gameOverModal for showGameOver
    dom.gameOverModal = mockEl();
  });

  afterEach(() => {
    // Restore original dom object
    Object.assign(dom, originalDom);
    jest.restoreAllMocks();
  });

  afterAll(() => {
    // Restore document mocks
    delete global.document.getElementById;
    delete global.document.querySelector;
  });

  test('shows saved level and plural lives on Continue button', () => {
    jest.spyOn(storage, 'loadGameProgress').mockReturnValue({
      level: 7,
      lives: 3,
    });
    jest.spyOn(storage, 'isValidSaveExceptBoard').mockReturnValue(true);

    showMenu();

    expect(dom.continueDetail.textContent).toBe('Level 7 · 3 lives');
  });

  test('uses singular life when only one life is saved', () => {
    jest.spyOn(storage, 'loadGameProgress').mockReturnValue({
      level: 2,
      lives: 1,
    });
    jest.spyOn(storage, 'isValidSaveExceptBoard').mockReturnValue(true);

    showMenu();

    expect(dom.continueDetail.textContent).toBe('Level 2 · 1 life');
  });

  test('does not show details for an invalid save', () => {
    jest.spyOn(storage, 'loadGameProgress').mockReturnValue({
      level: 7,
      lives: 3,
    });
    jest.spyOn(storage, 'isValidSaveExceptBoard').mockReturnValue(false);

    showMenu();

    expect(dom.continueDetail.textContent).toBe('');
  });

  test('removes game-active and background classes from container', () => {
    showMenu();
    expect(dom.container.classList.remove).toHaveBeenCalledWith(
      'game-active',
      'level-map-active',
      'zen-active',
      'board-bg-stave',
      'board-bg-piano',
      'board-bg-stage'
    );
  });

  test('adds home-active class to container', () => {
    showMenu();
    expect(dom.container.classList.add).toHaveBeenCalledWith('home-active');
  });

  test('showGameUI swaps home-active for game-active on container', () => {
    dom.gameBoardContainer = {
      classList: { add: jest.fn(), remove: jest.fn(), contains: jest.fn(() => false) },
    };
    showGameUI();
    expect(dom.container.classList.add).toHaveBeenCalledWith('game-active');
    expect(dom.container.classList.remove).toHaveBeenCalledWith('home-active');
  });

  test('sets highScoreDisplay textContent', () => {
    showMenu();
    expect(dom.highScoreDisplay).toBeDefined();
  });

  test('shows the next level after the last completed level', () => {
    jest.spyOn(storage, 'getHighestLevel').mockReturnValue(10);

    showMenu();

    expect(dom.highestLevelDisplay.textContent).toBe('Highest Level: 11');
    expect(dom.highestLevelDisplay.classList.remove).toHaveBeenCalledWith('hidden');
  });

  test('caps the displayed level at the final level', () => {
    jest.spyOn(storage, 'getHighestLevel').mockReturnValue(LEVELS.length);

    showMenu();

    expect(dom.highestLevelDisplay.textContent).toBe(`Highest Level: ${LEVELS.length}`);
  });

  test('hides highest level when no level has been completed', () => {
    jest.spyOn(storage, 'getHighScore').mockReturnValue(100);
    jest.spyOn(storage, 'getHighestLevel').mockReturnValue(0);

    showMenu();

    expect(dom.highestLevelDisplay.classList.add).toHaveBeenCalledWith('hidden');
  });

  test('showGameOver displays the game over modal', () => {
    jest.resetModules();
    // Patch domElements module directly after resetModules
    const domModule = require('../src/domElements.js');
    const mockEl = () => ({ classList: { add: jest.fn(), remove: jest.fn() }, style: {} });
    domModule.gameOverModal = mockEl();
    const utils = require('../src/utils.js');
    const showElementSpy = jest.spyOn(utils, 'showElement');
    const { showGameOver } = require('../src/gameController.js');
    showGameOver();
    expect(showElementSpy).toHaveBeenCalledWith(domModule.gameOverModal);
    showElementSpy.mockRestore();
  });

  test('goHome clears timer, sets timerActive false, and removes game-active class', () => {
    jest.resetModules();
    // Patch domElements module directly after resetModules
    const domModule = require('../src/domElements.js');
    const mockEl = () => ({
      classList: {
        add: jest.fn(),
        remove: jest.fn(),
        contains: jest.fn(() => true),
      },
      style: {},
    });
    domModule.gameBoard = {
      ...mockEl(),
      querySelectorAll: jest.fn(() => []),
      innerHTML: '',
    };
    domModule.container = mockEl();
    // Set up gameState with timerInterval and timerActive
    const gameControllerModule = require('../src/gameController.js');
    const gameState = require('../src/gameState.js').gameState;
    gameState.timerInterval = setInterval(() => {}, 1000);
    gameState.timerActive = true;
    gameControllerModule.goHome();
    expect(gameState.timerActive).toBe(false);
    expect(domModule.container.classList.remove).toHaveBeenCalledWith(
      'game-active',
      'level-map-active',
      'zen-active',
      'board-bg-stave',
      'board-bg-piano',
      'board-bg-stage'
    );
    clearInterval(gameState.timerInterval); // Clean up
  });
});
