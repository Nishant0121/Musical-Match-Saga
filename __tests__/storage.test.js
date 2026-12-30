// add tests to storage.js

import { LEVELS } from '../src/levels.js';
import { BOARD_SIZE, SYMBOLS, INITIAL_LIVES } from '../src/constants.js';
import {
  STORAGE_KEY,
  BACKUP_KEY,
  readStore,
  getHighScore,
  saveHighScore,
  getHighestLevel,
  saveHighestLevel,
  saveGameProgress,
  saveLevelStart,
  loadGameProgress,
  clearGameProgress,
  canSave,
  isValidBoardState,
  isValidSaveExceptBoard,
  getTimerMode,
  saveTimerMode,
  THEME_KEY,
  isTheme,
  getTheme,
  saveTheme,
  getLeaderboard,
  addLeaderboardEntry,
  LEADERBOARD_KEY,
  LEADERBOARD_LIMIT,
  getLevelBest,
  saveLevelBest,
  LEVEL_BESTS_KEY,
  getZenBestScore,
  saveZenBestScore,
  STATS_STORAGE_KEY,
  STATS_VERSION,
  createDefaultStats,
  loadStats,
  saveStats,
  ZEN_BEST_KEY
} from '../src/storage.js';

describe('storage.js', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('getHighScore returns 0 if no score saved', () => {
    expect(getHighScore()).toBe(0);
  });

  test('saveHighScore saves a new high score', () => {
    expect(saveHighScore(100)).toEqual({ isNewBest: true, saved: true });
    expect(getHighScore()).toBe(100);
  });

  test('saveHighScore does not update if score is lower', () => {
    saveHighScore(100);
    expect(saveHighScore(50)).toEqual({ isNewBest: false, saved: true });
    expect(getHighScore()).toBe(100);
  });

  test('getHighestLevel returns 0 if no level saved', () => {
    expect(getHighestLevel()).toBe(0);
  });

  test('saveHighestLevel saves a new highest level', () => {
    expect(saveHighestLevel(5)).toEqual({ updated: true, saved: true });
    expect(getHighestLevel()).toBe(5);
  });

  test('saveHighestLevel does not update if level is lower', () => {
    saveHighestLevel(5);
    expect(saveHighestLevel(3)).toEqual({ updated: false, saved: true });
    expect(getHighestLevel()).toBe(5);
  });

  test('saveHighScore updates localStorage correctly', () => {
    saveHighScore(150);
    const storedData = JSON.parse(localStorage.getItem('musicalMatchSaga'));
    expect(storedData.highScore).toBe(150);
  });

  test('saveHighestLevel updates localStorage correctly', () => {
    saveHighestLevel(10);
    const storedData = JSON.parse(localStorage.getItem('musicalMatchSaga'));
    expect(storedData.highestLevel).toBe(10);
  });    

  test.each(['null', '"abc"', '5', '[]', '{"highScore":"abc","highestLevel":"abc"}', '{"highScore":-1,"highestLevel":-1}', '{"highScore":1e999,"highestLevel":1e999}'])('recovers from damaged stored data: %s', (stored) => {
    localStorage.setItem('musicalMatchSaga', stored);
    expect(getHighScore()).toBe(0);
    expect(getHighestLevel()).toBe(0);
    expect(saveHighScore(12)).toEqual({ isNewBest: true, saved: true });
    expect(saveHighestLevel(2)).toEqual({ updated: true, saved: true });
    expect(getHighScore()).toBe(12);
    expect(getHighestLevel()).toBe(2);
  });

  test('reads decimal stored values as 0', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highestLevel: 2.5, highScore: 12.345 }));
    expect(getHighScore()).toBe(0);
    expect(getHighestLevel()).toBe(0);
  });

  test('replaces decimal stored values with the next real score and level', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highestLevel: 2.5, highScore: 12.345 }));
    expect(saveHighScore(12)).toEqual({ isNewBest: true, saved: true });
    expect(saveHighestLevel(2)).toEqual({ updated: true, saved: true });
    const storedData = JSON.parse(localStorage.getItem('musicalMatchSaga'));
    expect(storedData.highScore).toBe(12);
    expect(storedData.highestLevel).toBe(2);
  });

  test('saveHighScore and saveHighestLevel ignore decimal input', () => {
    expect(saveHighScore(12.5)).toEqual({ isNewBest: false, saved: true });
    expect(saveHighestLevel(2.5)).toEqual({ updated: false, saved: true });
    expect(getHighScore()).toBe(0);
    expect(getHighestLevel()).toBe(0);
  });

  test('reads a stored highest level above the last playable level as 0', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highestLevel: LEVELS.length + 3 }));
    expect(getHighestLevel()).toBe(0);
  });

  test('a stored highest level above the last playable level is replaced when the final level is saved', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highestLevel: LEVELS.length + 3 }));
    expect(saveHighestLevel(LEVELS.length)).toEqual({ updated: true, saved: true });
    expect(getHighestLevel()).toBe(LEVELS.length);
    const storedData = JSON.parse(localStorage.getItem('musicalMatchSaga'));
    expect(storedData.highestLevel).toBe(LEVELS.length);
  });

  test('saveHighestLevel ignores a level above the last playable level', () => {
    expect(saveHighestLevel(LEVELS.length + 1)).toEqual({ updated: false, saved: true });
    expect(getHighestLevel()).toBe(0);
  });

  test('getHighScore handles invalid JSON gracefully', () => {
    localStorage.setItem('musicalMatchSaga', 'invalid json');
    expect(getHighScore()).toBe(0);
  });

  test('getHighestLevel handles invalid JSON gracefully', () => {
    localStorage.setItem('musicalMatchSaga', 'invalid json');
    expect(getHighestLevel()).toBe(0);
  });

  test('savedProgress is cleared after game over', () => {
    saveHighScore(250);
    saveHighestLevel(20);
    localStorage.clear();
    expect(getHighScore()).toBe(0);
    expect(getHighestLevel()).toBe(0);
  });

  test('savedGameProgress stores savedProgress and objectives correctly', () => {
    const savedProgress = {
      level: 3,
      score: 500,
      lives: 2,
      objectives: {
        collectRedLeft: 1,
        collectBlueLeft: 0
      }
    };
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ savedProgress }));
    const storedData = JSON.parse(localStorage.getItem('musicalMatchSaga'));
    expect(storedData.savedProgress).toEqual(savedProgress);
  });

  test('loadGameProgress returns null when nothing has been saved', () => {
    expect(loadGameProgress()).toBeNull();
  });

  test('loadGameProgress converts an old save with xLeft objective keys', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({
      savedProgress: {
        level: 1,
        lives: 3,
        score: 10,
        totalScore: 10,
        movesLeft: 8,
        timer: 20,
        objectives: { violinLeft: 2, pianoLeft: 0 },
        boardState: []
      }
    }));

    const loaded = loadGameProgress();
    expect(loaded.objectivesLeft).toEqual({ violin: 2, piano: 0 });
  });

  test('loadGameProgress ignores a save from an unknown future version', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({
      savedProgress: { version: 99, level: 1 }
    }));

    expect(loadGameProgress()).toBeNull();
  });

  test('saveGameProgress persists gameState fields, boardState, and objective counters', () => {
    const gameState = {
      level: 3,
      lives: 2,
      score: 120,
      totalScore: 640,
      movesLeft: 8,
      timer: 20,
      timerMode: 'extra',
      bestTimerMode: 'off',
      objectivesLeft: { violin: 2, piano: 0 }
    };
    const boardState = [['🎻', '🎹'], ['', '🥁']];

    expect(saveGameProgress(gameState, boardState)).toBe(true);

    const loaded = loadGameProgress();
    expect(loaded.level).toBe(3);
    expect(loaded.lives).toBe(2);
    expect(loaded.score).toBe(120);
    expect(loaded.totalScore).toBe(640);
    expect(loaded.movesLeft).toBe(8);
    expect(loaded.timer).toBe(20);
    expect(loaded.timerMode).toBe('extra');
    expect(loaded.bestTimerMode).toBe('off');
    expect(loaded.boardState).toEqual(boardState);
    expect(loaded.objectivesLeft).toEqual({ violin: 2, piano: 0 });
  });

  test('a level start without an explicit best timer mode keeps the stored best', () => {
    saveGameProgress({
      level: 1, lives: 5, score: 0, totalScore: 0, movesLeft: 10, timer: 30,
      timerMode: 'extra', bestTimerMode: 'off',
    }, []);
    saveLevelStart({ level: 2, lives: 5, totalScore: 100, timerMode: 'normal' });

    expect(loadGameProgress()).toEqual(expect.objectContaining({
      timerMode: 'normal',
      bestTimerMode: 'off',
    }));
  });

  test('a retry keeps the played mode from a save without bestTimerMode', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({
      savedProgress: { level: 1, timerMode: 'extra', timer: 1 },
    }));

    saveLevelStart({ level: 1, lives: 2, totalScore: 0, timerMode: 'normal' });
    expect(loadGameProgress().bestTimerMode).toBe('extra');
  });

  test('saveGameProgress never saves a zen session, so level progress is untouched', () => {
    const levelState = {
      mode: 'levels',
      level: 3,
      lives: 2,
      score: 120,
      totalScore: 640,
      movesLeft: 8,
      timer: 20,
      violinLeft: 2,
    };
    expect(saveGameProgress(levelState, [])).toBe(true);
    const before = localStorage.getItem('musicalMatchSaga');

    const zenState = {
      mode: 'zen',
      level: 3,
      lives: 2,
      score: 9999,
      totalScore: 9999,
      movesLeft: Infinity,
      timer: 0,
    };
    expect(saveGameProgress(zenState, [['🎻']])).toBe(true);

    expect(localStorage.getItem('musicalMatchSaga')).toBe(before);
    expect(loadGameProgress().score).toBe(120);
    expect(loadGameProgress().totalScore).toBe(640);
  });

  test('saveLevelStart writes the best-score baseline it is given, in the same save', () => {
    expect(saveLevelStart({ level: 2, lives: 3, totalScore: 500, timerMode: 'normal', bestScoreAtStart: 900 })).toBe(true);

    const loaded = loadGameProgress();
    expect(loaded.level).toBe(2);
    expect(loaded.lives).toBe(3);
    expect(loaded.totalScore).toBe(500);
    expect(loaded.keepGoingUsed).toBe(false);
    expect(loaded.bestScoreAtStart).toBe(900);
    expect(loaded.timerMode).toBe('normal');
    expect(loaded.bestTimerMode).toBe('normal');
    expect(loaded.boardState).toEqual([]);
  });

  test('saveLevelStart writes the level start and the baseline in a single storage write', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');

    expect(saveLevelStart({ level: 1, lives: 3, totalScore: 100, timerMode: 'normal', keepGoingUsed: true, bestScoreAtStart: 42 })).toBe(true);

    const writes = setItemSpy.mock.calls.filter(([key]) => key === 'musicalMatchSaga');
    expect(writes).toHaveLength(1);
    const saved = JSON.parse(writes[0][1]);
    expect(saved.savedProgress.keepGoingUsed).toBe(true);
    expect(saved.savedProgress.bestScoreAtStart).toBe(42);
    setItemSpy.mockRestore();
  });

  test('saveLevelStart writes keepGoingUsed and bestScoreAtStart from the options object', () => {
    expect(saveLevelStart({ level: 1, lives: 2, totalScore: 200, timerMode: 'normal', keepGoingUsed: true, bestScoreAtStart: 700 })).toBe(true);

    const loaded = loadGameProgress();
    expect(loaded.keepGoingUsed).toBe(true);
    expect(loaded.bestScoreAtStart).toBe(700);
  });

  test('saveLevelStart without a baseline leaves the field absent on a fresh save', () => {
    expect(saveLevelStart({ level: 1, lives: 3, totalScore: 0, timerMode: 'normal' })).toBe(true);

    expect(loadGameProgress()).not.toHaveProperty('bestScoreAtStart');
  });

  test('saveLevelStart without a baseline keeps the baseline already stored', () => {
    saveLevelStart({ level: 1, lives: 3, totalScore: 100, timerMode: 'normal', bestScoreAtStart: 900 });

    // The zero-move repair in continueSavedGame() re-saves the level start;
    // that path passes the saved baseline explicitly, and a caller that
    // gives none must not drop the game's baseline either.
    saveLevelStart({ level: 1, lives: 2, totalScore: 100, timerMode: 'normal', keepGoingUsed: true });

    expect(loadGameProgress().bestScoreAtStart).toBe(900);
  });

  test('saveGameProgress with an explicit baseline replaces the stored one', () => {
    saveLevelStart({ level: 1, lives: 3, totalScore: 100, timerMode: 'normal', bestScoreAtStart: 900 });

    saveGameProgress(
      { level: 2, lives: 3, score: 0, totalScore: 100, movesLeft: 10, timer: 30, bestScoreAtStart: 300 },
      []
    );

    expect(loadGameProgress().bestScoreAtStart).toBe(300);
  });

  test('clearGameProgress removes savedProgress but preserves high score and highest level', () => {
    saveHighScore(300);
    saveHighestLevel(12);
    saveGameProgress({ level: 1, lives: 5, score: 0, totalScore: 0, movesLeft: 10, timer: 30 }, []);

    expect(clearGameProgress()).toBe(true);

    expect(loadGameProgress()).toBeNull();
    expect(getHighScore()).toBe(300);
    expect(getHighestLevel()).toBe(12);
  });

  test('clearGameProgress returns false when there is nothing to clear', () => {
    expect(clearGameProgress()).toBe(false);

    saveHighScore(50); // data exists, but no savedProgress key
    expect(clearGameProgress()).toBe(false);
  });

  test('saveHighScore returns false when localStorage.setItem throws', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(saveHighScore(100)).toEqual({ isNewBest: true, saved: false });
    setItemSpy.mockRestore();
  });

  test('saveHighestLevel returns saved false when localStorage.setItem throws', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(saveHighestLevel(5)).toEqual({ updated: true, saved: false });
    setItemSpy.mockRestore();
  });

  test('saveHighScore reports a non-new-best as saved when the write would fail', () => {
    saveHighScore(100);
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    expect(saveHighScore(50)).toEqual({ isNewBest: false, saved: true });
    setItemSpy.mockRestore();
  });

  test('canSave is true when localStorage works', () => {
    expect(canSave()).toBe(true);
  });

  test('canSave is false when localStorage.setItem throws', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(canSave()).toBe(false);
    spy.mockRestore();
  });

  describe('isValidSaveExceptBoard and isValidBoardState', () => {
    const isValidWholeSave = (save) => isValidSaveExceptBoard(save) && isValidBoardState(save.boardState);
    const goodSave = () => {
      const objectives = {};
      LEVELS[0].objectives.forEach((o) => { objectives[o.label + 'Left'] = o.count; });
      return {
        level: 1,
        lives: INITIAL_LIVES,
        score: 0,
        totalScore: 0,
        movesLeft: 10,
        timer: 30,
        objectives,
        boardState: Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(SYMBOLS[0]))
      };
    };

    test('accepts a good save, including empty cells and special tile objects', () => {
      expect(isValidWholeSave(goodSave())).toBe(true);
      const save = goodSave();
      save.boardState[2][2] = '';
      save.boardState[0][0] = { symbol: '🎻', special: 'row-clear' };
      save.boardState[0][1] = { symbol: '🎹', special: null };
      expect(isValidWholeSave(save)).toBe(true);
    });

    test('rejects an empty tile that has a special', () => {
      const save = goodSave();
      save.boardState[0][0] = { symbol: '', special: 'row-clear' };
      expect(isValidBoardState(save.boardState)).toBe(false);
      expect(isValidWholeSave(save)).toBe(false);
    });

    test('rejects tile objects with unknown symbol or unknown special', () => {
      const badSymbol = goodSave();
      badSymbol.boardState[0][0] = { symbol: 'X', special: null };
      expect(isValidBoardState(badSymbol.boardState)).toBe(false);

      const badSpecial = goodSave();
      badSpecial.boardState[0][0] = { symbol: '🎻', special: 'mega-bomb' };
      expect(isValidBoardState(badSpecial.boardState)).toBe(false);
    });

    test('rejects an empty tile object that has a special', () => {
      const save = goodSave();
      save.boardState[0][0] = { symbol: '', special: 'row-clear' };
      expect(isValidBoardState(save.boardState)).toBe(false);
      expect(isValidWholeSave(save)).toBe(false);
    });

    test('rejects things that are not saves', () => {
      expect(isValidSaveExceptBoard(null)).toBe(false);
      expect(isValidSaveExceptBoard('save')).toBe(false);
      expect(isValidSaveExceptBoard([])).toBe(false);
    });

    test.each([
      ['level 99', (s) => { s.level = 99; }],
      ['level 0', (s) => { s.level = 0; }],
      ['a fractional level', (s) => { s.level = 1.5; }],
      ['missing lives', (s) => { delete s.lives; }],
      ['a string for lives', (s) => { s.lives = '5'; }],
      ['too many lives', (s) => { s.lives = INITIAL_LIVES + 1; }],
      ['zero lives', (s) => { s.lives = 0; }],
      ['negative movesLeft', (s) => { s.movesLeft = -1; }],
      ['a string timer', (s) => { s.timer = '30'; }],
      ['an infinite score', (s) => { s.score = Infinity; }],
      ['a missing totalScore', (s) => { delete s.totalScore; }],
      ['missing objectives', (s) => { delete s.objectives; }],
      ['an extra objective key', (s) => { s.objectives.extraLeft = 1; }],
      ['a wrong objective key', (s) => { s.objectives = { wrongLeft: 1 }; }],
      ['a negative objective count', (s) => { const k = Object.keys(s.objectives)[0]; s.objectives[k] = -1; }]
    ])('rejects a save with %s', (_name, damage) => {
      const save = goodSave();
      damage(save);
      expect(isValidWholeSave(save)).toBe(false);
      expect(isValidSaveExceptBoard(save)).toBe(false);
    });

    test.each([
      ['a board that is not an array', 'board'],
      ['too few rows', Array.from({ length: BOARD_SIZE - 1 }, () => Array(BOARD_SIZE).fill(SYMBOLS[0]))],
      ['a row of the wrong size', (() => { const b = goodSave().boardState; b[0] = b[0].slice(1); return b; })()],
      ['a row that is not an array', (() => { const b = goodSave().boardState; b[0] = 'abc'; return b; })()],
      ['an unknown symbol', (() => { const b = goodSave().boardState; b[1][1] = 'X'; return b; })()]
    ])('rejects only the board for %s', (_name, board) => {
      const save = goodSave();
      save.boardState = board;
      expect(isValidBoardState(board)).toBe(false);
      expect(isValidWholeSave(save)).toBe(false);
      expect(isValidSaveExceptBoard(save)).toBe(true);
    });
  });

  test('getTimerMode defaults to normal', () => {
    expect(getTimerMode()).toBe('normal');
  });

  test('saveTimerMode remembers each option, apart from the game save', () => {
    saveGameProgress({ level: 1, lives: 5, score: 0, totalScore: 0, movesLeft: 10, timer: 30 }, []);
    for (const mode of ['extra', 'off', 'normal']) {
      expect(saveTimerMode(mode)).toBe(true);
      expect(getTimerMode()).toBe(mode);
    }
    saveTimerMode('off');
    clearGameProgress();
    expect(getTimerMode()).toBe('off');
  });

  test('saveTimerMode ignores unknown options, and a bad stored value falls back to normal', () => {
    expect(saveTimerMode('fast')).toBe(false);
    expect(getTimerMode()).toBe('normal');
    localStorage.setItem('musicalMatchSaga.timerMode', 'toString');
    expect(getTimerMode()).toBe('normal');
  });

  describe('damaged save backup', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    test('copies raw damaged data to musicalMatchSaga.backup once before saveHighScore overwrites it and warns without player data', () => {
      const damaged = '{"highScore": 12';
      localStorage.setItem(STORAGE_KEY, damaged);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual({ highScore: 50 });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const warningText = warnSpy.mock.calls[0].join(' ');
      expect(warningText).toMatch(/damaged/i);
      expect(warningText).toContain('musicalMatchSaga.backup');
      expect(warningText).not.toContain('12');
      expect(errorSpy).not.toHaveBeenCalled();

      // A second save leaves the backup intact and does not warn again.
      expect(saveHighScore(100)).toEqual({ isNewBest: true, saved: true });
      expect(saveHighestLevel(3)).toEqual({ updated: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    test('does not write a backup on reads or non-overwriting calls, and preserves raw text on saveHighestLevel and saveGameProgress', () => {
      const damaged = '{"highScore": 12';
      localStorage.setItem(STORAGE_KEY, damaged);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      expect(getHighScore()).toBe(0);
      expect(getHighestLevel()).toBe(0);
      expect(loadGameProgress()).toBeNull();
      expect(clearGameProgress()).toBe(false);
      expect(saveHighScore(0)).toEqual({ isNewBest: false, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
      expect(localStorage.getItem(STORAGE_KEY)).toBe(damaged);
      expect(warnSpy).not.toHaveBeenCalled();

      expect(saveHighestLevel(2)).toEqual({ updated: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(warnSpy).toHaveBeenCalledTimes(1);

      localStorage.clear();
      localStorage.setItem(STORAGE_KEY, damaged);
      expect(
        saveGameProgress({ level: 1, lives: 5, score: 10, totalScore: 10, movesLeft: 9, timer: 30 }, [])
      ).toBe(true);
      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(warnSpy).toHaveBeenCalledTimes(2);
    });

    test('keeps an existing backup and warns when damaged data is overwritten again', () => {
      const firstDamaged = '{"highScore": 12';
      const newerDamaged = '{"highScore": 99';
      localStorage.setItem(BACKUP_KEY, firstDamaged);
      localStorage.setItem(STORAGE_KEY, newerDamaged);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBe(firstDamaged);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual({ highScore: 50 });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    test('warns once and preserves the backup across repeated primary-write failures', () => {
      const damaged = '{"highScore": 12';
      localStorage.setItem(STORAGE_KEY, damaged);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const originalSetItem = Storage.prototype.setItem;

      const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
        if (key === STORAGE_KEY) {
          throw new Error('quota exceeded');
        }
        return originalSetItem.call(this, key, value);
      });

      expect(
        saveGameProgress({ level: 1, lives: 5, score: 10, totalScore: 10, movesLeft: 14, timer: 60 }, [])
      ).toBe(false);
      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(localStorage.getItem(STORAGE_KEY)).toBe(damaged);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0].join(' ')).toContain('musicalMatchSaga.backup');
      expect(warnSpy.mock.calls[0].join(' ')).not.toContain('12');
      expect(errorSpy).toHaveBeenCalledTimes(1);

      // Subsequent primary-write retries do not rewrite the backup or emit extra warnings.
      expect(
        saveGameProgress({ level: 1, lives: 5, score: 20, totalScore: 20, movesLeft: 13, timer: 58 }, [])
      ).toBe(false);
      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: false });
      expect(saveHighestLevel(2)).toEqual({ updated: true, saved: false });

      expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged);
      expect(localStorage.getItem(STORAGE_KEY)).toBe(damaged);
      expect(setItemSpy.mock.calls.filter(([key]) => key === BACKUP_KEY)).toHaveLength(1);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledTimes(4);
    });

    test('readStore returns plain object data when exported for callers', () => {
      expect(readStore()).toEqual({});
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ highScore: 42 }));
      expect(readStore()).toEqual({ highScore: 42 });
      localStorage.setItem(STORAGE_KEY, '{"highScore": 12');
      expect(readStore()).toEqual({});
    });

    test('does not write a backup or warn for good data, missing storage, or valid non-object JSON', () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      expect(saveHighScore(80)).toEqual({ isNewBest: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();

      localStorage.setItem(STORAGE_KEY, '[]');
      expect(saveHighScore(90)).toEqual({ isNewBest: true, saved: true });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    test('handles empty raw text without creating an empty backup', () => {
      localStorage.setItem(STORAGE_KEY, '');
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      expect(getHighScore()).toBe(0);
      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual({ highScore: 50 });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    test('distinguishes a localStorage read error from malformed data', () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('storage blocked');
      });

      expect(getHighScore()).toBe(0);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    test('aborts primary saves without writing primary or backup when reading storage fails', () => {
      const existing = '{"highScore":999,"highestLevel":12}';
      localStorage.setItem(STORAGE_KEY, existing);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const originalGetItem = Storage.prototype.getItem;
      const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');

      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
        if (key === STORAGE_KEY) {
          throw new Error('read failed');
        }
        return originalGetItem.call(this, key);
      });

      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: false });
      expect(saveHighestLevel(2)).toEqual({ updated: true, saved: false });
      expect(
        saveGameProgress({ level: 1, lives: 5, score: 10, totalScore: 10, movesLeft: 9, timer: 30 }, [])
      ).toBe(false);
      expect(saveLevelStart({ level: 1, lives: 5, totalScore: 0, timerMode: 'normal' })).toBe(false);
      expect(clearGameProgress()).toBe(false);

      expect(setItemSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(5);

      Storage.prototype.getItem.mockRestore();
      expect(localStorage.getItem(STORAGE_KEY)).toBe(existing);
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
    });

    test('warns and saves the score if checking or writing the backup fails', () => {
      const damaged = '{"highScore": 12';
      localStorage.setItem(STORAGE_KEY, damaged);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const originalGetItem = Storage.prototype.getItem;
      const originalSetItem = Storage.prototype.setItem;

      const getItemSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (key) {
        if (key === BACKUP_KEY) {
          throw new Error('backup read blocked');
        }
        return originalGetItem.call(this, key);
      });
      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      getItemSpy.mockRestore();
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual({ highScore: 50 });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();

      expect(warnSpy).toHaveBeenCalledTimes(1);
      localStorage.setItem(STORAGE_KEY, damaged);
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
        if (key === BACKUP_KEY) {
          throw new Error('quota exceeded');
        }
        return originalSetItem.call(this, key, value);
      });

      expect(saveHighScore(50)).toEqual({ isNewBest: true, saved: true });
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual({ highScore: 50 });
      expect(localStorage.getItem(BACKUP_KEY)).toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('leaderboard', () => {
    const entry = (overrides = {}) => ({
      score: 100,
      level: 3,
      date: 1733000000000,
      timerMode: 'normal',
      completed: false,
      ...overrides
    });

    test('starts empty and uses its own key', () => {
      expect(LEADERBOARD_KEY).toBe('musicalMatchSaga.leaderboard');
      expect(getLeaderboard()).toEqual([]);
      expect(addLeaderboardEntry(entry())).toEqual({ rank: 1, saved: true });
      expect(JSON.parse(localStorage.getItem(LEADERBOARD_KEY))).toEqual([entry()]);
      // The game save itself is untouched by adding an entry.
      expect(localStorage.getItem('musicalMatchSaga')).toBeNull();
    });

    test('adds entries in score order and reports the rank', () => {
      expect(addLeaderboardEntry(entry({ score: 300, date: 1 }))).toEqual({ rank: 1, saved: true });
      expect(addLeaderboardEntry(entry({ score: 100, date: 2 }))).toEqual({ rank: 2, saved: true });
      expect(addLeaderboardEntry(entry({ score: 200, date: 3 }))).toEqual({ rank: 2, saved: true });
      expect(getLeaderboard().map((e) => e.score)).toEqual([300, 200, 100]);
    });

    test('puts the newer game first when scores are equal', () => {
      addLeaderboardEntry(entry({ score: 100, date: 10, level: 2 }));
      addLeaderboardEntry(entry({ score: 100, date: 20, level: 5 }));
      expect(getLeaderboard().map((e) => e.level)).toEqual([5, 2]);
    });

    test('keeps only the top 10 and reports no rank beyond that', () => {
      for (let i = 0; i < LEADERBOARD_LIMIT + 3; i += 1) {
        addLeaderboardEntry(entry({ score: 100 + i, date: i }));
      }
      const board = getLeaderboard();
      expect(board).toHaveLength(LEADERBOARD_LIMIT);
      expect(board[0].score).toBe(100 + LEADERBOARD_LIMIT + 2);
      expect(board[board.length - 1].score).toBe(103);
      expect(addLeaderboardEntry(entry({ score: 1, date: 9999 }))).toEqual({ rank: null, saved: true });
      expect(getLeaderboard()).toHaveLength(LEADERBOARD_LIMIT);
    });

    test.each([
      ['a missing entry', null],
      ['a string', 'game'],
      ['an array', []],
      ['a fractional score', entry({ score: 12.5 })],
      ['a negative score', entry({ score: -1 })],
      ['a string score', entry({ score: '100' })],
      ['level 0', entry({ level: 0 })],
      ['a level above the last level', entry({ level: LEVELS.length + 1 })],
      ['a fractional level', entry({ level: 2.5 })],
      ['a negative date', entry({ date: -1 })],
      ['a missing date', { score: 100, level: 3, timerMode: 'normal' }],
      ['an unknown timer mode', entry({ timerMode: 'fast' })],
      ['a missing timer mode', { score: 100, level: 3, date: 1 }]
    ])('ignores %s when adding', (_name, bad) => {
      expect(addLeaderboardEntry(bad)).toEqual({ rank: null, saved: true });
      expect(getLeaderboard()).toEqual([]);
    });

    test('keeps only the checked fields of an added entry', () => {
      addLeaderboardEntry(entry({ player: 'sam', extra: true }));
      expect(getLeaderboard()).toEqual([entry()]);
    });

    test('keeps completed true when saving and reading a finished game', () => {
      addLeaderboardEntry(entry({ level: LEVELS.length, completed: true }));
      expect(getLeaderboard()).toEqual([entry({ level: LEVELS.length, completed: true })]);
    });

    test('loads an older entry without completed as not completed', () => {
      const legacyEntry = { score: 5400, level: LEVELS.length, date: 1733000000000, timerMode: 'normal' };
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify([legacyEntry]));
      expect(getLeaderboard()).toEqual([{ ...legacyEntry, completed: false }]);
    });

    test.each([false, 'true', 1, null, {}])('treats completed value %p as not completed', (completed) => {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify([
        entry({ level: LEVELS.length, completed })
      ]));
      expect(getLeaderboard()).toEqual([entry({ level: LEVELS.length, completed: false })]);
    });

    test('sorts and trims a stored list, skipping bad entries', () => {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify([
        entry({ score: 10, date: 1 }),
        entry({ score: -5, date: 2 }),
        'nonsense',
        entry({ score: 30, date: 3, level: LEVELS.length, timerMode: 'off' }),
        entry({ score: 20, date: 4, timerMode: 'toString' }),
        entry({ score: 20, date: 5, timerMode: 'extra' })
      ]));
      expect(getLeaderboard()).toEqual([
        entry({ score: 30, date: 3, level: LEVELS.length, timerMode: 'off' }),
        entry({ score: 20, date: 5, timerMode: 'extra' }),
        entry({ score: 10, date: 1 })
      ]);
    });

    test.each(['null', '"abc"', '5', '{}', 'invalid json', '{"score":1}'])(
      'reads damaged stored data as empty: %s', (stored) => {
        localStorage.setItem(LEADERBOARD_KEY, stored);
        expect(getLeaderboard()).toEqual([]);
        // A damaged leaderboard can still accept a new entry afterwards.
        expect(addLeaderboardEntry(entry())).toEqual({ rank: 1, saved: true });
        expect(getLeaderboard()).toEqual([entry()]);
      }
    );

    test('the leaderboard survives a cleared and a damaged game save', () => {
      addLeaderboardEntry(entry({ score: 400 }));
      saveHighScore(900);
      saveHighestLevel(8);
      saveGameProgress({ level: 1, lives: 5, score: 0, totalScore: 0, movesLeft: 10, timer: 30 }, []);
      clearGameProgress();
      expect(getLeaderboard()).toEqual([entry({ score: 400 })]);

      // Damage the separate game save; the leaderboard key is untouched.
      localStorage.setItem('musicalMatchSaga', 'invalid json');
      expect(getLeaderboard()).toEqual([entry({ score: 400 })]);
      expect(getHighScore()).toBe(0);
    });

    test('adding entries does not change the best score or highest level', () => {
      saveHighScore(250);
      saveHighestLevel(9);
      addLeaderboardEntry(entry({ score: 1000 }));
      expect(getHighScore()).toBe(250);
      expect(getHighestLevel()).toBe(9);
    });

    test('reports saved false and no rank when storage is blocked', () => {
      const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(addLeaderboardEntry(entry())).toEqual({ rank: null, saved: false });
      } finally {
        spy.mockRestore();
      }
      expect(getLeaderboard()).toEqual([]);
    });

    test('reads as empty when storage cannot be read', () => {
      const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getLeaderboard()).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('zen best score', () => {
    test('starts at 0, saves only higher whole-number scores, and leaves Best Score untouched', () => {
      expect(ZEN_BEST_KEY).toBe('musicalMatchSaga.zenBest');
      expect(getZenBestScore()).toBe(0);
      saveHighScore(250);

      expect(saveZenBestScore(0)).toEqual({ isNewBest: false, saved: true });
      expect(localStorage.getItem(ZEN_BEST_KEY)).toBeNull();
      expect(saveZenBestScore(1000)).toEqual({ isNewBest: true, saved: true });
      expect(getZenBestScore()).toBe(1000);
      expect(saveZenBestScore(500)).toEqual({ isNewBest: false, saved: true });
      expect(saveZenBestScore(1000)).toEqual({ isNewBest: false, saved: true });
      expect(saveZenBestScore(1200.5)).toEqual({ isNewBest: false, saved: true });
      expect(getZenBestScore()).toBe(1000);
      expect(getHighScore()).toBe(250);
    });

    test.each(['null', '"abc"', '-1', '12.5', '[]', '{}', 'invalid json', '1e999'])(
      'reads damaged stored value %s as 0', (stored) => {
        localStorage.setItem(ZEN_BEST_KEY, stored);
        expect(getZenBestScore()).toBe(0);
        expect(saveZenBestScore(50)).toEqual({ isNewBest: true, saved: true });
        expect(getZenBestScore()).toBe(50);
      }
    );

    test('handles blocked storage without throwing', () => {
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(saveZenBestScore(100)).toEqual({ isNewBest: true, saved: false });
      } finally {
        setSpy.mockRestore();
      }
      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getZenBestScore()).toBe(0);
      } finally {
        getSpy.mockRestore();
      }
    });
  });

  describe('levelBests', () => {
    test('saves the first best under its own key without marking it as a new best', () => {
      expect(LEVEL_BESTS_KEY).toBe('musicalMatchSaga.levelBests');
      expect(getLevelBest(1)).toBeNull();
      expect(saveLevelBest(1, 0)).toEqual({ best: 0, isNewBest: false, saved: true });
      expect(getLevelBest(1)).toBe(0);
      expect(JSON.parse(localStorage.getItem(LEVEL_BESTS_KEY))).toEqual({ 1: 0 });
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    });

    test('replaces the best only when the score is higher', () => {
      expect(saveLevelBest(2, 100)).toEqual({ best: 100, isNewBest: false, saved: true });
      expect(saveLevelBest(2, 50)).toEqual({ best: 100, isNewBest: false, saved: true });
      expect(saveLevelBest(2, 100)).toEqual({ best: 100, isNewBest: false, saved: true });
      expect(saveLevelBest(2, 250)).toEqual({ best: 250, isNewBest: true, saved: true });
      expect(getLevelBest(2)).toBe(250);
    });

    test.each([
      'null',
      '"abc"',
      '5',
      '[]',
      'invalid json',
      '{"1":-1,"2":40}',
      '{"1":12.5,"2":40}',
      '{"1":"abc","2":40}'
    ])('ignores damaged stored data: %s', (stored) => {
      localStorage.setItem(LEVEL_BESTS_KEY, stored);
      expect(getLevelBest(1)).toBeNull();
      expect(saveLevelBest(1, 100)).toEqual({ best: 100, isNewBest: false, saved: true });
      expect(getLevelBest(1)).toBe(100);
      if (stored.includes('"2":40')) {
        expect(getLevelBest(2)).toBe(40);
      }
    });

    test('handles blocked storage', () => {
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(saveLevelBest(1, 500)).toEqual({ best: 500, isNewBest: false, saved: false });
      } finally {
        setSpy.mockRestore();
      }
      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getLevelBest(1)).toBeNull();
      } finally {
        getSpy.mockRestore();
      }
    });
  });

  describe('player statistics', () => {
    test('defaults to versioned zeroes when nothing is stored', () => {
      expect(loadStats()).toEqual(createDefaultStats());
      expect(loadStats().version).toBe(STATS_VERSION);
    });

    test('saves and loads counts apart from the game save', () => {
      const sample = {
        version: STATS_VERSION,
        gamesPlayed: 4,
        levelsWon: 9,
        biggestCombo: 5,
        tilesMatched: 120,
        instruments: { '🎻': 50, '🎹': 70 }
      };
      expect(saveStats(sample)).toBe(true);
      clearGameProgress();
      expect(loadStats()).toEqual(sample);
    });

    test.each([
      'not json',
      '[]',
      '"text"',
      '{"gamesPlayed":-1,"levelsWon":2.5,"biggestCombo":"bad","tilesMatched":null,"instruments":{"bad":5,"🎻":-2}}'
    ])('falls back safely when stored stats are damaged: %s', (raw) => {
      localStorage.setItem(STATS_STORAGE_KEY, raw);
      expect(loadStats()).toEqual(createDefaultStats());
    });

    test('returns defaults / false when localStorage is blocked', () => {
      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(loadStats()).toEqual(createDefaultStats());
        expect(saveStats({ gamesPlayed: 1 })).toBe(false);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
      }
    });
  });

  describe('theme setting', () => {
    test('defaults to system when nothing or invalid data is stored', () => {
      expect(THEME_KEY).toBe('musicalMatchSaga.theme');
      expect(getTheme()).toBe('system');
      localStorage.setItem(THEME_KEY, 'sepia');
      expect(getTheme()).toBe('system');
      expect(isTheme('dark')).toBe(true);
      expect(isTheme('high-contrast')).toBe(true);
      expect(isTheme('sepia')).toBe(false);
    });

    test('saves valid themes, ignores invalid ones, and survives clearing game progress', () => {
      expect(saveTheme('dark')).toBe(true);
      expect(getTheme()).toBe('dark');
      expect(saveTheme('high-contrast')).toBe(true);
      expect(getTheme()).toBe('high-contrast');
      expect(saveTheme('invalid')).toBe(false);
      expect(getTheme()).toBe('high-contrast');
      clearGameProgress();
      expect(getTheme()).toBe('high-contrast');
    });

    test('falls back safely when localStorage is blocked', () => {
      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getTheme()).toBe('system');
        expect(saveTheme('dark')).toBe(false);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
      }
    });
  });
});
