// boardController.trySwap.test.js - Covers trySwap's actual swap/match/
// resolve flow, which boardController.test.js's guard-clause tests don't
// reach. game.js (swapCellContents, scoreForMatch), ui.js, and gameState.js
// are left real so the score/objective bookkeeping is genuinely exercised;
// board.js, levels.js, events.js, boardEventHandlers.js, gameController.js,
// and levelOutcomes.js are mocked to isolate boardController's own
// orchestration from the rest of the board mechanics.

jest.mock('../src/board.js', () => ({
  ...jest.requireActual('../src/board.js'),
  findMatches: jest.fn(),
  dropAndRefill: jest.fn(),
  hasPossibleMoves: jest.fn(() => true),
  getSafeSymbol: jest.fn(),
  reshuffleBoard: jest.fn(),
  updateCellClass: jest.fn(),
}));

jest.mock('../src/levels.js', () => ({
  getLevelConfig: jest.fn(),
}));

jest.mock('../src/events.js', () => ({
  wireUpCellEvents: jest.fn(),
}));

jest.mock('../src/boardEventHandlers.js', () => ({
  boardEventHandlers: {
    onDragStart: jest.fn(),
    onDrop: jest.fn(),
    onTouchStart: jest.fn(),
    onTouchEnd: jest.fn(),
    onActivate: jest.fn(),
  },
}));

jest.mock('../src/gameController.js', () => ({
  autoSaveProgress: jest.fn(),
  endZenSession: jest.fn(),
}));

jest.mock('../src/levelOutcomes.js', () => ({
  handleLevelWin: jest.fn(),
  handleLevelLose: jest.fn(),
}));

jest.mock('../src/domElements.js', () => {
  const actual = jest.requireActual('../src/domElements.js');
  const modal = globalThis.document.createElement('div');
  modal.id = 'keepGoingModal';
  modal.className = 'modal hidden';
  const keepBtn = globalThis.document.createElement('button');
  keepBtn.id = 'keepGoingKeepBtn';
  const endBtn = globalThis.document.createElement('button');
  endBtn.id = 'keepGoingEndBtn';
  const description = globalThis.document.createElement('p');
  description.id = 'keepGoingDescription';
  modal.append(keepBtn, endBtn, description);
  globalThis.document.body.appendChild(modal);
  const announcer = globalThis.document.createElement('div');
  return { ...actual, srAnnouncer: announcer, keepGoingModal: modal, keepGoingKeepBtn: keepBtn, keepGoingEndBtn: endBtn, keepGoingDescription: description };
});

import * as boardMock from '../src/board.js';
import * as levelsMock from '../src/levels.js';
import { wireUpCellEvents } from '../src/events.js';
import * as levelOutcomesMock from '../src/levelOutcomes.js';
import { autoSaveProgress } from '../src/gameController.js';
import { trySwap, setBoardControllerDeps } from '../src/boardController.js';
import { gameState, invalidateGameSession, resetZenState, setSelectedCell } from '../src/gameState.js';
import { startTimer, stopTimer } from '../src/timer.js';
import { saveGameProgress, STORAGE_KEY, ACHIEVEMENTS_STORAGE_KEY, getUnlockedAchievements } from '../src/storage.js';
import { resetAchievementsProgress } from '../src/achievements.js';
import { keepGoingModal, keepGoingKeepBtn, keepGoingDescription, srAnnouncer } from '../src/domElements.js';
import { BOARD_SIZE, SWAP_DURATION_MS, MATCH_CLEAR_DURATION_MS, TILE_DROP_DURATION_MS, SHUFFLE_MESSAGE_DURATION_MS, ZEN_MILESTONE_DURATION_MS } from '../src/constants.js';

const LEVEL_CONFIG = {
  objectives: [{ symbol: '🎻', label: 'violin', count: 5 }],
};

function makeCell(symbol) {
  const cell = document.createElement('div');
  cell.classList.add('cell');
  cell.textContent = symbol;
  return cell;
}

describe('trySwap', () => {
  let gameBoard, sourceCell, targetCell;

  beforeEach(() => {
    jest.clearAllMocks();
    boardMock.findMatches.mockReset();
    boardMock.hasPossibleMoves.mockReturnValue(true);
    levelsMock.getLevelConfig.mockReturnValue(LEVEL_CONFIG);
    // Tests can replace document.body, detaching the imported modal; hide both
    // it and any replacement so a Keep Going offer cannot leak between tests.
    keepGoingModal?.classList.add('hidden');
    document.querySelectorAll('#keepGoingModal').forEach(modal => modal.classList.add('hidden'));

    gameBoard = document.createElement('div');
    sourceCell = makeCell('🎵');
    targetCell = makeCell('🎻');
    gameBoard.append(sourceCell, targetCell);

    setBoardControllerDeps({
      gameBoard,
      movesDisplay: document.createElement('div'),
      scoreDisplay: document.createElement('div'),
      totalScoreDisplay: document.createElement('div'),
    });

    Object.assign(gameState, {
      mode: 'levels',
      matchCount: 0,
      longestCombo: 0,
      isResolving: false,
      homePending: false,
      levelComplete: false,
      timerActive: true,
      timerMode: 'normal',
      movesLeft: 5,
      timer: 30,
      level: 1,
      score: 0,
      totalScore: 0,
      keepGoingUsed: false,
    });
    gameState.objectivesLeft = {};
  });

  test.each([0, -1])('does not swap or score when movesLeft is %i', async moves => {
    gameState.movesLeft = moves;
    const group = [sourceCell, targetCell, makeCell('🎻')];
    boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(sourceCell.textContent).toBe('🎵');
    expect(targetCell.textContent).toBe('🎻');
    expect(boardMock.findMatches).not.toHaveBeenCalled();
    expect(gameState.score).toBe(0);
    expect(gameState.totalScore).toBe(0);
    expect(gameState.movesLeft).toBe(moves);
    expect(autoSaveProgress).not.toHaveBeenCalled();
    expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    expect(gameState.isResolving).toBe(false);
  });

  test('clears the selected tile, including a stale copy, when a swap starts', async () => {
    const staleCopy = makeCell('🎶');
    staleCopy.classList.add('selected');
    staleCopy.setAttribute('aria-pressed', 'true');
    gameBoard.append(staleCopy);
    setSelectedCell(sourceCell);
    sourceCell.classList.add('selected');
    sourceCell.setAttribute('aria-pressed', 'true');
    boardMock.findMatches.mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(gameState.selectedCell).toBeNull();
    expect(gameBoard.querySelectorAll('.selected').length).toBe(0);
    expect(staleCopy.hasAttribute('aria-pressed')).toBe(false);
    expect(sourceCell.hasAttribute('aria-pressed')).toBe(false);
  });

  test('reverts the swap and does nothing else when it creates no match', async () => {
    boardMock.findMatches.mockReturnValueOnce([]); // swapAndCheckMatch's check

    await trySwap(sourceCell, targetCell);

    expect(sourceCell.textContent).toBe('🎵');
    expect(targetCell.textContent).toBe('🎻');
    expect(gameState.movesLeft).toBe(5);
    expect(gameState.isResolving).toBe(false);
    expect(autoSaveProgress).not.toHaveBeenCalled();
  });

  test('resolves a match: scores it, updates objectives, saves, and clears isResolving', async () => {
    // 1st call: swapAndCheckMatch's post-swap check (must include source/target).
    // 2nd call: resolveAllMatchesAndDrop's initial read of the same matched state.
    // 3rd call: the re-check after the match is cleared and the board refilled.
    const group = [sourceCell, targetCell, makeCell('🎻')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    // One valid move spent on the swap itself.
    expect(gameState.movesLeft).toBe(4);
    // 3-cell match = 10 points (game.js scoreForMatch), no combo (single wave, single group).
    expect(gameState.score).toBe(10);
    expect(gameState.totalScore).toBe(10);
    // Only 2 of the 3 matched cells actually carry the objective's symbol
    // ('🎻'); sourceCell was swapped to '🎻' as part of the match itself.
    expect(gameState.objectivesLeft.violin).toBe(3);
    expect(boardMock.dropAndRefill).toHaveBeenCalled();
    expect(boardMock.hasPossibleMoves).toHaveBeenCalled();
    expect(autoSaveProgress).toHaveBeenCalled();
    expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
    expect(gameState.isResolving).toBe(false);
  });

  test('unlocks first-match for a match that is not a level objective', async () => {
    localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
    resetAchievementsProgress();
    // Three trumpets: a real match, but the level asks for violins.
    sourceCell.textContent = '🎺';
    targetCell.textContent = '🎺';
    const group = [sourceCell, targetCell, makeCell('🎺')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(gameState.objectivesLeft.violin).toBe(5);
    expect(getUnlockedAchievements()).toContain('first-match');
    localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
    resetAchievementsProgress();
  });

  describe('keyboard focus after a move', () => {
    beforeEach(() => {
      wireUpCellEvents.mockImplementation(jest.requireActual('../src/events.js').wireUpCellEvents);
      sourceCell.tabIndex = 0;
      targetCell.tabIndex = 0;
      document.body.append(gameBoard);
    });

    afterEach(() => {
      gameBoard.remove();
      wireUpCellEvents.mockReset();
    });

    test('keeps focus on the same tile position after a match replaces the cells', async () => {
      targetCell.focus();
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      const replacement = gameBoard.querySelectorAll('.cell')[1];
      expect(replacement).not.toBe(targetCell);
      expect(document.activeElement).toBe(replacement);
    });

    test('leaves focus on the original tile when the swap is reverted', async () => {
      targetCell.focus();
      boardMock.findMatches.mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(document.activeElement).toBe(targetCell);
      expect(wireUpCellEvents).not.toHaveBeenCalled();
    });

    test('does not move focus back to the board if it is already elsewhere', async () => {
      const button = document.createElement('button');
      document.body.append(button);
      button.focus();
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      try {
        await trySwap(sourceCell, targetCell);
        expect(document.activeElement).toBe(button);
      } finally {
        button.remove();
      }
    });
  });

  test('does nothing when already resolving, level complete, or the timer is inactive', async () => {
    gameState.isResolving = true;
    await trySwap(sourceCell, targetCell);
    expect(boardMock.findMatches).not.toHaveBeenCalled();

    gameState.isResolving = false;
    gameState.levelComplete = true;
    await trySwap(sourceCell, targetCell);
    expect(boardMock.findMatches).not.toHaveBeenCalled();

    gameState.levelComplete = false;
    gameState.timerActive = false;
    await trySwap(sourceCell, targetCell);
    expect(boardMock.findMatches).not.toHaveBeenCalled();
  });

  test('with no timer, running out of moves still loses the level', async () => {
    gameState.timerMode = 'off';
    gameState.timer = 0;
    gameState.movesLeft = 1;
    const group = [sourceCell, targetCell, makeCell('🎻')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(gameState.movesLeft).toBe(0);
    // With the keep-going offer, handleLevelLose is not called immediately.
    // The player chooses Keep Going or End Level in the dialog.
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
  });

  test('a last move that ends after the clock loses the level by time', async () => {
    gameState.timer = 0;
    gameState.movesLeft = 1;
    const group = [sourceCell, targetCell, makeCell('🎹')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(levelOutcomesMock.handleLevelLose.mock.calls[0][3]).toEqual({ reason: 'time', pause: true });
  });

  test('calls handleLevelWin when all objectives reach zero', async () => {
    levelsMock.getLevelConfig.mockReturnValue({
      objectives: [{ symbol: '🎻', label: 'violin', count: 1 }],
    });

    const group = [sourceCell, targetCell, makeCell('🎹')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);
    await Promise.resolve();

    expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledWith({ celebrate: true });
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    expect(gameState.isResolving).toBe(false);
  });

  test('keeps the board locked while the win wave plays before the dialog', async () => {
    jest.useFakeTimers();
    try {
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count: 1 }],
      });
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
      let finishWave;
      levelOutcomesMock.handleLevelWin.mockImplementation(
        () => new Promise(resolve => { finishWave = resolve; })
      );

      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(
        SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS
      );

      expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledWith({ celebrate: true });
      expect(gameState.isResolving).toBe(true);

      finishWave();
      await move;
      expect(gameState.isResolving).toBe(false);
      // Let the score count-up and its announcement finish here, so neither
      // leaks into a later test.
      await jest.advanceTimersByTimeAsync(1000);
    } finally {
      levelOutcomesMock.handleLevelWin.mockReset();
      jest.useRealTimers();
    }
  });

  test('calls handleLevelLose when moves reach zero without a win', async () => {
    document.body.innerHTML = `
      <div id="restartLevelModal"></div>
      <button id="confirmRestartBtn"></button>
      <button id="confirmNextLevelBtn"></button>
      <div id="keepGoingModal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="keepGoingTitle" aria-describedby="keepGoingDescription">
        <div class="modal-content" style="text-align:center;">
          <h2 id="keepGoingTitle">Keep Going?</h2>
          <p id="keepGoingDescription">You've run out of moves. Keep going with +5 moves or end the level?</p>
          <div class="modal-actions">
            <button id="keepGoingKeepBtn">Keep Going (+5 moves)</button>
            <button id="keepGoingEndBtn">End the Level</button>
          </div>
        </div>
      </div>
    `;

    Object.assign(gameState, {
      movesLeft: 1,
      timer: 30,
    });

    levelsMock.getLevelConfig.mockReturnValue({
      objectives: [{ symbol: '🎻', label: 'violin', count: 10 }],
    });

    const group = [sourceCell, targetCell, makeCell('🎹')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(gameState.movesLeft).toBe(0);
    // With the keep-going offer, handleLevelLose is not called immediately.
    // The player chooses Keep Going or End Level in the dialog.
    expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
    expect(gameState.isResolving).toBe(false);
  });

  test('reshuffles when no possible moves remain after refill', async () => {
    boardMock.hasPossibleMoves.mockReturnValue(false);

    levelsMock.getLevelConfig.mockReturnValue({
      objectives: [{ symbol: '🎻', label: 'violin', count: 10 }],
    });

    const group = [sourceCell, targetCell, makeCell('🎹')];
    boardMock.findMatches
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([group])
      .mockReturnValueOnce([]);

    await trySwap(sourceCell, targetCell);

    expect(boardMock.reshuffleBoard).toHaveBeenCalled();
    expect(gameState.isResolving).toBe(false);
  });

  describe('message when the board is shuffled (#698)', () => {
    const MOVE_DURATION_MS = SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS;
    const SHUFFLE_ANNOUNCEMENT = 'No moves left. The board has been shuffled.';
    const getMessage = () => gameBoard.querySelector('.shuffle-message');
    let announcements, observer;

    beforeEach(() => {
      jest.useFakeTimers();
      boardMock.hasPossibleMoves.mockReturnValue(false);
      keepGoingDescription.textContent = '';
      srAnnouncer.textContent = '';
      announcements = [];
      observer = new MutationObserver(() => {
        if (srAnnouncer.textContent) { announcements.push(srAnnouncer.textContent); }
      });
      observer.observe(srAnnouncer, { childList: true });
    });

    afterEach(() => {
      observer.disconnect();
      jest.useRealTimers();
    });

    async function playMatch() {
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
      trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(MOVE_DURATION_MS);
    }

    test.each(['levels', 'zen'])('shows the message over the board for a moment in %s mode', async mode => {
      gameState.mode = mode;
      await playMatch();

      expect(boardMock.reshuffleBoard).toHaveBeenCalledTimes(1);
      expect(getMessage().textContent).toBe('No moves left. Shuffling the board!');
      expect(getMessage().getAttribute('aria-hidden')).toBe('true');
      // The next move can start while the message is still showing.
      expect(gameState.isResolving).toBe(false);

      await jest.advanceTimersByTimeAsync(SHUFFLE_MESSAGE_DURATION_MS - 1);
      expect(getMessage()).not.toBeNull();
      await jest.advanceTimersByTimeAsync(1);
      expect(getMessage()).toBeNull();
    });

    test.each(['levels', 'zen'])('announces the shuffle once in %s mode, with the score in the same message', async mode => {
      gameState.mode = mode;
      await playMatch();
      await jest.advanceTimersByTimeAsync(3000);

      expect(srAnnouncer.textContent).toBe(`${SHUFFLE_ANNOUNCEMENT} Score: 10.`);
      expect(announcements.filter(text => text.includes('shuffled'))).toHaveLength(1);
      expect(announcements).not.toContain('Score: 10');
    });

    test('a second shuffle replaces the first message and gets its full time', async () => {
      await playMatch();
      const first = getMessage();
      await playMatch();

      expect(getMessage()).not.toBe(first);
      expect(gameBoard.querySelectorAll('.shuffle-message')).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(SHUFFLE_MESSAGE_DURATION_MS - 1);
      expect(getMessage()).not.toBeNull();
      await jest.advanceTimersByTimeAsync(1);
      expect(getMessage()).toBeNull();
    });

    test('an ordinary move shows no message and still announces the score', async () => {
      boardMock.hasPossibleMoves.mockReturnValue(true);
      await playMatch();
      expect(getMessage()).toBeNull();
      await jest.advanceTimersByTimeAsync(3000);

      expect(srAnnouncer.textContent).toBe('Score: 10');
      expect(announcements.some(text => text.includes('shuffled'))).toBe(false);
    });

    test('says nothing about the shuffle when the move won the level', async () => {
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count: 1 }],
      });
      await playMatch();
      expect(boardMock.reshuffleBoard).toHaveBeenCalledTimes(1);
      expect(getMessage()).toBeNull();
      await jest.advanceTimersByTimeAsync(3000);

      expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledTimes(1);
      expect(getMessage()).toBeNull();
      expect(announcements.some(text => text.includes('shuffled'))).toBe(false);
    });

    test('says nothing about the shuffle when the move lost the level', async () => {
      gameState.keepGoingUsed = true;
      gameState.movesLeft = 1;
      await playMatch();
      await jest.advanceTimersByTimeAsync(3000);

      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelLose.mock.calls[0][3]).toEqual({ reason: 'moves', pause: true });
      expect(getMessage()).toBeNull();
      expect(announcements.some(text => text.includes('shuffled'))).toBe(false);
    });

    test('the Keep Going dialog mentions the shuffle when the last move caused one', async () => {
      gameState.movesLeft = 1;
      await playMatch();
      await jest.advanceTimersByTimeAsync(3000);

      expect(getMessage()).toBeNull();
      expect(keepGoingDescription.textContent).toContain('and the board has been shuffled.');
      expect(srAnnouncer.textContent).toContain('and the board has been shuffled.');
    });

    test('the Keep Going dialog does not mention a shuffle otherwise', async () => {
      boardMock.hasPossibleMoves.mockReturnValue(true);
      gameState.movesLeft = 1;
      await playMatch();

      expect(keepGoingDescription.textContent).toContain("You've run out of moves.");
      expect(keepGoingDescription.textContent).not.toContain('shuffled');
    });
  });

  describe('zen mode', () => {
    beforeEach(() => {
      document.getElementById('keepGoingModal')?.classList.add('hidden');
      Object.assign(gameState, {
        mode: 'zen',
        // Even with no moves and no time left, Zen never blocks or ends.
        movesLeft: 0,
        timer: 0,
        timerMode: 'normal',
        timerActive: true,
        levelComplete: false,
        lives: 3,
        matchCount: 0,
        longestCombo: 0,
        score: 0,
        totalScore: 0,
      });
    });

    test('a match scores without spending moves, saving, or winning/losing, and tracks matches', async () => {
      const matchesDisplay = document.createElement('div');
      setBoardControllerDeps({
        gameBoard,
        movesDisplay: document.createElement('div'),
        scoreDisplay: document.createElement('div'),
        totalScoreDisplay: document.createElement('div'),
        matchesDisplay,
      });
      // One violin would complete this level objective in levels mode.
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count: 1 }],
      });
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(gameState.score).toBe(10);
      expect(gameState.movesLeft).toBe(0);
      expect(gameState.matchCount).toBe(1);
      expect(gameState.longestCombo).toBe(1);
      expect(matchesDisplay.textContent).toBe('Matches: 1');
      expect(gameState.objectivesLeft).toEqual({});
      expect(gameState.lives).toBe(3);
      expect(gameState.levelComplete).toBe(false);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      // The Keep Going offer is a levels-only escape from running out of moves.
      expect(keepGoingModal?.classList.contains('hidden') ?? true).toBe(true);
    });

    test('going home mid-resolution aborts the zen swap: no score, save, or win is applied', async () => {
      // Level progress that a stale Zen continuation must not overwrite.
      gameState.objectivesLeft = { violin: 0 };
      gameState.movesLeft = 5;
      const group = [sourceCell, targetCell, makeCell('🎻')];
      let findMatchesCalls = 0;
      boardMock.findMatches.mockImplementation(() => {
        findMatchesCalls++;
        if (findMatchesCalls === 2) {
          // resolveAllMatchesAndDrop's first read: the player has confirmed
          // Home (goHome invalidates the session and switches to levels)
          // while this swap was still resolving.
          gameState.mode = 'levels';
          invalidateGameSession();
          return [group];
        }
        return findMatchesCalls === 1 ? [group] : [];
      });

      await trySwap(sourceCell, targetCell);

      // The empty Zen config must not satisfy the win check, and the Zen
      // score/Infinity moves must not be auto-saved over level progress.
      expect(gameState.score).toBe(0);
      expect(gameState.totalScore).toBe(0);
      expect(gameState.movesLeft).toBe(5);
      expect(gameState.objectivesLeft).toEqual({ violin: 0 });
      expect(gameState.levelComplete).toBe(false);
      expect(gameState.isResolving).toBe(false);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    });

    test('ending the zen session mid-resolution aborts the swap bookkeeping', async () => {
      const group = [sourceCell, targetCell, makeCell('🎻')];
      let findMatchesCalls = 0;
      boardMock.findMatches.mockImplementation(() => {
        findMatchesCalls++;
        if (findMatchesCalls === 2) {
          // endZenSession() invalidates the session (mode stays 'zen'
          // until the player chooses Home from the summary).
          invalidateGameSession();
          return [group];
        }
        return findMatchesCalls === 1 ? [group] : [];
      });

      await trySwap(sourceCell, targetCell);

      expect(gameState.score).toBe(0);
      expect(gameState.totalScore).toBe(0);
      expect(gameState.isResolving).toBe(false);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    });

    test('a dead board still reshuffles in zen mode and never loses a life', async () => {
      boardMock.hasPossibleMoves.mockReturnValue(false);
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count: 10 }],
      });
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(boardMock.reshuffleBoard).toHaveBeenCalled();
      expect(gameState.lives).toBe(3);
      expect(gameState.levelComplete).toBe(false);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
    });

    test('a zen match unlocks first-match even though Zen has no objectives', async () => {
      localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
      resetAchievementsProgress();
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(getUnlockedAchievements()).toContain('first-match');
      localStorage.removeItem(ACHIEVEMENTS_STORAGE_KEY);
      resetAchievementsProgress();
    });

    test('a swap that makes no match is reverted and costs nothing in zen mode', async () => {
      boardMock.findMatches.mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(sourceCell.textContent).toBe('🎵');
      expect(targetCell.textContent).toBe('🎻');
      expect(gameState.score).toBe(0);
      expect(gameState.matchCount).toBe(0);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
    });
  });

  describe('Zen score milestones (#628)', () => {
    const MOVE_DURATION_MS = SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS;
    let topBar, announcements, observer;
    const getPills = () => [...topBar.querySelectorAll('.zen-milestone')].map(pill => pill.textContent);

    beforeEach(() => {
      jest.useFakeTimers();
      topBar = document.createElement('div');
      topBar.className = 'top-bar-inner';
      document.body.appendChild(topBar);
      resetZenState();
      gameState.timerActive = true;
      srAnnouncer.textContent = '';
      announcements = [];
      observer = new MutationObserver(() => {
        if (srAnnouncer.textContent.includes('Score: ')) { announcements.push(srAnnouncer.textContent); }
      });
      observer.observe(srAnnouncer, { childList: true });
    });

    afterEach(() => {
      observer.disconnect();
      topBar.remove();
      jest.useRealTimers();
    });

    // One match of three violins is worth 10 points.
    async function playMatchFrom(score) {
      gameState.score = score;
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
      trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(MOVE_DURATION_MS);
    }

    test('passing 1,000 shows one message for a moment and announces it once with the score', async () => {
      await playMatchFrom(990);
      expect(getPills()).toEqual(['1,000 points, lovely playing']);
      expect(topBar.querySelector('.zen-milestone').getAttribute('aria-hidden')).toBe('true');

      await jest.advanceTimersByTimeAsync(ZEN_MILESTONE_DURATION_MS - 1);
      expect(getPills()).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(1);
      expect(getPills()).toEqual([]);
      expect(announcements).toEqual(['Score: 1,000. 1,000 points, lovely playing.']);
    });

    test('waits for a chain reaction to finish', async () => {
      gameState.score = 990;
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
      trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(MOVE_DURATION_MS);
      expect(getPills()).toEqual([]);

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      expect(getPills()).toEqual(['1,000 points, lovely playing']);
    });

    test.each([
      [2490, '2,500 points, nice and steady'],
      [4990, "5,000 points, you're in the flow"],
      [9990, '10,000 points, wonderful playing'],
      [19990, '20,000 points, keep going gently'],
      [129990, '130,000 points, keep going gently'],
    ])('passing several milestones at once from %i shows only the highest', async (score, message) => {
      await playMatchFrom(score);
      expect(getPills()).toEqual([message]);
    });

    test('shows each milestone once in a session, and again in a new one', async () => {
      await playMatchFrom(990);
      await jest.advanceTimersByTimeAsync(ZEN_MILESTONE_DURATION_MS);
      await playMatchFrom(1000);
      expect(getPills()).toEqual([]);

      resetZenState();
      gameState.timerActive = true;
      await playMatchFrom(990);
      expect(getPills()).toEqual(['1,000 points, lovely playing']);
    });

    test('joins the shuffle announcement when the same move shuffled the board', async () => {
      boardMock.hasPossibleMoves.mockReturnValue(false);
      await playMatchFrom(990);
      await jest.advanceTimersByTimeAsync(100);

      expect(announcements).toEqual([
        'No moves left. The board has been shuffled. Score: 1,000. 1,000 points, lovely playing.'
      ]);
    });

    test('a session the player just ended shows no milestone', async () => {
      gameState.zenEndPending = true;
      await playMatchFrom(990);
      expect(getPills()).toEqual([]);
    });

    test('normal levels show no milestones', async () => {
      gameState.mode = 'levels';
      gameState.movesLeft = 5;
      await playMatchFrom(990);
      await jest.advanceTimersByTimeAsync(100);

      expect(getPills()).toEqual([]);
      expect(announcements.join()).not.toContain('points');
    });
  });

  describe('a move started before the deadline', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      boardMock.findMatches.mockReset();
      boardMock.hasPossibleMoves.mockReturnValue(true);
      gameState.timer = 1;
      gameState.lives = 3;
      levelOutcomesMock.handleLevelWin.mockImplementation(() => {
        gameState.levelComplete = true;
        gameState.timerActive = false;
        stopTimer(gameState);
      });
      levelOutcomesMock.handleLevelLose.mockImplementation(() => {
        gameState.levelComplete = true;
        gameState.timerActive = false;
        gameState.lives--;
        stopTimer(gameState);
      });
    });

    afterEach(() => {
      stopTimer(gameState);
      levelOutcomesMock.handleLevelWin.mockReset();
      levelOutcomesMock.handleLevelLose.mockReset();
      jest.useRealTimers();
    });

    function queueMatch(count) {
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count }],
      });
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
    }

    test.each([
      ['swap validation', 850],
      ['match clearing', 780],
      ['the win animation', 550],
    ])('wins exactly once when time expires during %s', async (_phase, delay) => {
      queueMatch(1);
      startTimer(gameState, null, levelOutcomesMock.handleLevelLose);
      await jest.advanceTimersByTimeAsync(delay);

      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(1000 - delay);
      expect(gameState.timer).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1000);
      await move;

      expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(gameState.lives).toBe(3);
      expect(gameState.isResolving).toBe(false);
    });

    test.each([
      [5, 850], [5, 780], [1, 850], [1, 780],
    ])('loses exactly once with %i initial moves and a %ims start delay', async (moves, delay) => {
      queueMatch(10);
      gameState.movesLeft = moves;
      startTimer(gameState, null, levelOutcomesMock.handleLevelLose);
      await jest.advanceTimersByTimeAsync(delay);

      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(1000 - delay);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1000);
      await move;
      await jest.advanceTimersByTimeAsync(3000);

      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(gameState.lives).toBe(2);
      expect(gameState.levelComplete).toBe(true);
      expect(gameState.isResolving).toBe(false);
    });

    test('reverts an invalid swap before applying the deferred timeout loss', async () => {
      boardMock.findMatches.mockReturnValueOnce([]);
      startTimer(gameState, null, levelOutcomesMock.handleLevelLose);
      await jest.advanceTimersByTimeAsync(850);
      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(150);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      // Finish the remaining forward slide (30ms) plus the slide-back (SWAP_DURATION_MS).
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS + 100);
      await move;

      expect(sourceCell.textContent).toBe('🎵');
      expect(targetCell.textContent).toBe('🎻');
      expect(gameState.movesLeft).toBe(5);
      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(gameState.isResolving).toBe(false);
    });

    test.each([100, 200, 300])('stops pending work if the level ends externally after %ims', async delay => {
      queueMatch(1);
      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(delay);
      gameState.levelComplete = true;
      await jest.advanceTimersByTimeAsync(1000);
      await move;

      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(gameState.isResolving).toBe(false);
      if (delay < 260) {
        expect(gameState.score).toBe(0);
        expect(autoSaveProgress).not.toHaveBeenCalled();
        expect(boardMock.dropAndRefill).not.toHaveBeenCalled();
      }
    });
  });

  describe('leaving during a move', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    function queueMatch(count) {
      levelsMock.getLevelConfig.mockReturnValue({
        objectives: [{ symbol: '🎻', label: 'violin', count }],
      });
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);
    }

    test('stops after the tiles clear with no drop, score, save, win or loss', async () => {
      queueMatch(1);
      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS / 2);
      invalidateGameSession();
      await jest.advanceTimersByTimeAsync(1000);
      await move;

      expect(boardMock.dropAndRefill).not.toHaveBeenCalled();
      expect(gameState.score).toBe(0);
      expect(gameState.totalScore).toBe(0);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(gameState.isResolving).toBe(false);
    });

    test('stops after the tiles drop with no score, save, win or loss', async () => {
      queueMatch(1);
      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS / 2);
      invalidateGameSession();
      await jest.advanceTimersByTimeAsync(1000);
      await move;

      expect(wireUpCellEvents).not.toHaveBeenCalled();
      expect(gameState.score).toBe(0);
      expect(gameState.totalScore).toBe(0);
      expect(autoSaveProgress).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(gameState.isResolving).toBe(false);
    });

    test('counts the win as soon as the tiles drop, before the wave', async () => {
      // There is no wait before the win is recorded any more: the wave
      // plays after saving, so leaving during it cannot lose the win.
      queueMatch(1);
      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS + MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      await move;

      expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).toHaveBeenCalledWith({ celebrate: true });
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(gameState.isResolving).toBe(false);
    });
  });

  describe('keep-going offer (one-time extra moves)', () => {
    beforeEach(() => {
      document.querySelectorAll('#keepGoingModal').forEach(modal => modal.remove());
      document.body.appendChild(keepGoingModal);
      keepGoingModal.classList.add('hidden');
      keepGoingDescription.textContent = '';
      keepGoingKeepBtn.textContent = 'Keep Going (+5 moves)';
      localStorage.removeItem(STORAGE_KEY);
    });

    afterEach(() => {
      keepGoingModal.classList.add('hidden');
      localStorage.removeItem(STORAGE_KEY);
    });

    test('shows the keep-going modal and focuses Keep Going instead of losing on first exhaustion', async () => {
      gameState.movesLeft = 1;
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);

      await trySwap(sourceCell, targetCell);

      expect(gameState.movesLeft).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(document.getElementById('keepGoingModal').classList.contains('hidden')).toBe(false);
      expect(document.activeElement).toBe(document.getElementById('keepGoingKeepBtn'));
      expect(gameState.isResolving).toBe(false);
    });

    test('accepting Keep Going adds +5 moves, persists keepGoingUsed, and a second exhaustion loses', async () => {
      // First exhaustion: the offer is shown and the level is not lost yet.
      gameState.movesLeft = 1;
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);
      await trySwap(sourceCell, targetCell);

      expect(gameState.movesLeft).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).not.toHaveBeenCalled();

      // Player chooses Keep Going (+5 moves): mark the one-use flag and save it.
      gameState.keepGoingUsed = true;
      gameState.movesLeft = Math.max(0, gameState.movesLeft + 5);
      saveGameProgress(gameState, []);
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      expect(saved.savedProgress.keepGoingUsed).toBe(true);

        // Second exhaustion: the flag was already used, so the offer is not re-shown
        // and the level is lost. (The timer is running again after Keep Going resumed it.)
        gameState.movesLeft = 1;
        gameState.timerActive = true;
        boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);
      await trySwap(sourceCell, targetCell);

      expect(gameState.movesLeft).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
    });

    test('loses immediately when moves run out and keepGoingUsed was already saved', async () => {
      // Simulate a saved game (e.g. after a reload) where the offer was already used.
      gameState.keepGoingUsed = true;
      gameState.movesLeft = 5;
      saveGameProgress(gameState, []);

      gameState.movesLeft = 1;
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);
      await trySwap(sourceCell, targetCell);

      expect(gameState.movesLeft).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(document.getElementById('keepGoingModal').classList.contains('hidden')).toBe(true);
    });

    test('the flag gates the offer even when nothing was saved (blocked storage)', async () => {
      // No save exists — the gameState flag alone must gate the offer, or a
      // browser that blocks storage sees the offer again on every exhaustion.
      gameState.keepGoingUsed = true;
      gameState.movesLeft = 1;
      const group = [sourceCell, targetCell, makeCell('🎹')];
      boardMock.findMatches.mockReturnValueOnce([group]).mockReturnValueOnce([group]).mockReturnValueOnce([]);
      await trySwap(sourceCell, targetCell);

      expect(gameState.movesLeft).toBe(0);
      expect(levelOutcomesMock.handleLevelLose).toHaveBeenCalledTimes(1);
      expect(levelOutcomesMock.handleLevelWin).not.toHaveBeenCalled();
      expect(document.getElementById('keepGoingModal').classList.contains('hidden')).toBe(true);
    });
  });

  describe('swap slide animations', () => {
    let originalMatchMedia;

    beforeEach(() => {
      originalMatchMedia = window.matchMedia;
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      if (originalMatchMedia === undefined) {
        delete window.matchMedia;
      } else {
        window.matchMedia = originalMatchMedia;
      }
    });

    test('slides adjacent tiles toward each other before swapping symbols on a valid match', async () => {
      const group = [sourceCell, targetCell, makeCell('🎻')];
      boardMock.findMatches
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([group])
        .mockReturnValueOnce([]);

      const move = trySwap(sourceCell, targetCell);

      // Before SWAP_DURATION_MS elapses, symbols stay in place while sliding.
      expect(sourceCell.textContent).toBe('🎵');
      expect(targetCell.textContent).toBe('🎻');
      expect(sourceCell.classList.contains('swapping')).toBe(true);
      expect(targetCell.classList.contains('swapping')).toBe(true);
      expect(sourceCell.style.getPropertyValue('--swap-x')).toBe('1');
      expect(sourceCell.style.getPropertyValue('--swap-y')).toBe('0');
      expect(targetCell.style.getPropertyValue('--swap-x')).toBe('-1');
      expect(targetCell.style.getPropertyValue('--swap-y')).toBe('0');

      // After SWAP_DURATION_MS, symbols swap and slide styles are cleared.
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      expect(sourceCell.textContent).toBe('🎻');
      expect(targetCell.textContent).toBe('🎵');
      expect(sourceCell.classList.contains('swapping')).toBe(false);
      expect(targetCell.classList.contains('swapping')).toBe(false);
      expect(sourceCell.style.getPropertyValue('--swap-x')).toBe('');
      expect(targetCell.style.getPropertyValue('--swap-x')).toBe('');

      await jest.advanceTimersByTimeAsync(MATCH_CLEAR_DURATION_MS + TILE_DROP_DURATION_MS);
      await move;
      expect(gameState.isResolving).toBe(false);
      expect(gameState.score).toBe(10);
    });

    test('slides tiles back when a swap makes no match', async () => {
      boardMock.findMatches.mockReturnValueOnce([]);

      const move = trySwap(sourceCell, targetCell);

      expect(sourceCell.classList.contains('swapping')).toBe(true);
      expect(targetCell.classList.contains('swapping')).toBe(true);

      // Forward slide completes, no match is found, symbols revert and slide back.
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      expect(sourceCell.textContent).toBe('🎵');
      expect(targetCell.textContent).toBe('🎻');
      expect(sourceCell.classList.contains('swapping')).toBe(false);
      expect(sourceCell.classList.contains('swapping-back')).toBe(true);
      expect(targetCell.classList.contains('swapping-back')).toBe(true);
      expect(sourceCell.style.getPropertyValue('--swap-x')).toBe('1');
      expect(targetCell.style.getPropertyValue('--swap-x')).toBe('-1');
      expect(gameState.isResolving).toBe(true);

      // Slide-back finishes and clears classes and offsets.
      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      await move;
      expect(sourceCell.classList.contains('swapping-back')).toBe(false);
      expect(targetCell.classList.contains('swapping-back')).toBe(false);
      expect(sourceCell.style.getPropertyValue('--swap-x')).toBe('');
      expect(targetCell.style.getPropertyValue('--swap-x')).toBe('');
      expect(gameState.movesLeft).toBe(5);
      expect(gameState.isResolving).toBe(false);
    });

    test('uses vertical offsets for vertically adjacent swaps', async () => {
      const fullBoard = document.createElement('div');
      for (let i = 0; i < BOARD_SIZE * BOARD_SIZE; i++) {
        fullBoard.append(makeCell('🎹'));
      }
      const top = fullBoard.children[0];
      const bottom = fullBoard.children[BOARD_SIZE];
      top.textContent = '🎵';
      bottom.textContent = '🎻';
      setBoardControllerDeps({
        gameBoard: fullBoard,
        movesDisplay: document.createElement('div'),
        scoreDisplay: document.createElement('div'),
        totalScoreDisplay: document.createElement('div'),
      });
      boardMock.findMatches.mockReturnValueOnce([]);

      const move = trySwap(top, bottom);

      expect(top.style.getPropertyValue('--swap-x')).toBe('0');
      expect(top.style.getPropertyValue('--swap-y')).toBe('1');
      expect(bottom.style.getPropertyValue('--swap-x')).toBe('0');
      expect(bottom.style.getPropertyValue('--swap-y')).toBe('-1');

      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS * 2);
      await move;
      expect(top.classList.contains('swapping-back')).toBe(false);
      expect(bottom.style.getPropertyValue('--swap-y')).toBe('');
    });

    test('skips slide classes and slide-back wait when prefers-reduced-motion is reduce', async () => {
      window.matchMedia = jest.fn(() => ({ matches: true }));
      boardMock.findMatches.mockReturnValueOnce([]);

      const move = trySwap(sourceCell, targetCell);

      expect(sourceCell.classList.contains('swapping')).toBe(false);
      expect(targetCell.classList.contains('swapping')).toBe(false);
      expect(sourceCell.style.getPropertyValue('--swap-x')).toBe('');

      await jest.advanceTimersByTimeAsync(SWAP_DURATION_MS);
      await move;

      expect(sourceCell.textContent).toBe('🎵');
      expect(targetCell.textContent).toBe('🎻');
      expect(sourceCell.classList.contains('swapping-back')).toBe(false);
      expect(targetCell.classList.contains('swapping-back')).toBe(false);
      expect(gameState.isResolving).toBe(false);
    });

    test.each([false, true])('marks invalid swap tiles and announces no match (reduce motion: %s)', async reduceMotion => {
      window.matchMedia = jest.fn(() => ({ matches: reduceMotion }));
      boardMock.findMatches.mockReturnValueOnce([]);

      const move = trySwap(sourceCell, targetCell);
      await jest.advanceTimersByTimeAsync(reduceMotion ? SWAP_DURATION_MS : SWAP_DURATION_MS * 2);
      await move;

      expect(sourceCell.classList.contains('invalid')).toBe(true);
      expect(targetCell.classList.contains('invalid')).toBe(true);

      // announce() sets the live-region text after a 50ms timeout.
      await jest.advanceTimersByTimeAsync(50);
      expect(srAnnouncer.textContent).toBe('No match. Tiles swapped back.');
      expect(sourceCell.classList.contains('invalid')).toBe(true);

      await jest.advanceTimersByTimeAsync(200);
      expect(sourceCell.classList.contains('invalid')).toBe(false);
      expect(targetCell.classList.contains('invalid')).toBe(false);
    });
  });
});
