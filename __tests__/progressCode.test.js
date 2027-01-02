import fs from 'fs';
import path from 'path';
import {
  PROGRESS_CODE_VERSION,
  MAX_PROGRESS_CODE_LENGTH,
  computeCrc32Hex,
  encodeCompactBoard,
  decodeCompactBoard,
  encodeProgressCode,
  parseProgressCode,
  summarizeProgress
} from '../src/progressCode.js';
import {
  STORAGE_KEY,
  BACKUP_KEY,
  TIMER_MODE_KEY,
  THEME_KEY,
  BACKGROUND_KEY,
  ACHIEVEMENTS_STORAGE_KEY,
  LEADERBOARD_KEY,
  STATS_VERSION,
  SAVE_VERSION,
  exportProgressSnapshot,
  importProgressSnapshot,
  validateProgressSnapshot,
  getHighScore,
  getHighestLevel,
  loadGameProgress,
  getUnlockedAchievements,
  getLeaderboard,
  loadStats,
  getLevelBest,
  getLevelBestMedal,
  getZenBestScore,
  hasTutorialCompleted,
  markTutorialCompleted
} from '../src/storage.js';
import { BOARD_SIZE, SYMBOLS } from '../src/constants.js';
import { LEVELS } from '../src/levels.js';

function makeValidBoard() {
  return Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (__, c) => (
      r === 0 && c === 0
        ? { symbol: '🎻', special: 'row-clear' }
        : { symbol: SYMBOLS[(r + c) % SYMBOLS.length], special: null }
    ))
  );
}

function makeRichSnapshot() {
  const levelConfig = LEVELS[1]; // level 2
  return {
    highScore: 12400,
    highestLevel: 13,
    savedProgress: {
      version: SAVE_VERSION,
      level: 2,
      lives: 4,
      score: 350,
      totalScore: 1550,
      movesLeft: 10,
      timer: 42,
      timerMode: 'normal',
      bestTimerMode: 'extra',
      boardState: makeValidBoard(),
      timestamp: 1700000000000,
      keepGoingUsed: false,
      objectivesLeft: Object.fromEntries(levelConfig.objectives.map(({ label, count }) => [label, count])),
      bestScoreAtStart: 900,
      medals: { gold: 1, silver: 0, bronze: 0 }
    },
    achievements: ['first-move', 'first-match', 'win-a-level'],
    leaderboard: [
      {
        score: 12400,
        level: LEVELS.length,
        date: 1700000000000,
        timerMode: 'normal',
        completed: true,
        medals: { gold: 3, silver: 5, bronze: 2 }
      }
    ],
    stats: {
      version: STATS_VERSION,
      gamesPlayed: 4,
      levelsWon: 14,
      biggestCombo: 5,
      tilesMatched: 320,
      instruments: { '🎻': 120, '🎹': 80, '🎵': 120 }
    },
    levelBests: {
      1: { score: 1200, medal: 'gold' },
      2: 950 // legacy numeric score-only entry
    },
    zenBest: 4500,
    tutorialCompleted: true
  };
}

function buildRawCode(prefix, envelopeObj) {
  const bytes = Buffer.from(JSON.stringify(envelopeObj), 'utf8');
  let binary = '';
  for (let i = 0; i < bytes.length; i++) { binary += String.fromCharCode(bytes[i]); }
  const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${prefix}.${payload}.${computeCrc32Hex(payload)}`;
}

describe('progressCode (#630)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('round-trips complete progress including emoji tiles, specials, stats and medals', () => {
    const snapshot = makeRichSnapshot();
    const code = encodeProgressCode(snapshot);
    expect(code.startsWith('MMS2.')).toBe(true);
    // Compact MMS2 with full 7x7 board stays well under 500 chars (vs ~3,000 in MMS1).
    expect(code.length).toBeLessThan(500);

    // Compact board round-trip check.
    const board = makeValidBoard();
    expect(decodeCompactBoard(encodeCompactBoard(board))).toEqual(board);
    expect(decodeCompactBoard('0r')).toBeNull(); // wrong cell count
    expect(decodeCompactBoard('9'.repeat(BOARD_SIZE * BOARD_SIZE))).toBeNull(); // invalid symbol index

    // Tolerate chat-app whitespace wrapping.
    const wrapped = code.slice(0, 40) + '\n  ' + code.slice(40);
    const parsed = parseProgressCode(wrapped);
    expect(parsed.ok).toBe(true);
    expect(parsed.version).toBe(PROGRESS_CODE_VERSION);
    expect(parsed.summary).toBe('Level 2, Best Score 12,400, 3 achievements, 1 leaderboard game, 1 medal');

    const imported = importProgressSnapshot(parsed.data);
    expect(imported.ok).toBe(true);
    expect(getHighScore()).toBe(12400);
    expect(getHighestLevel()).toBe(13);
    expect(loadGameProgress().boardState[0][0]).toEqual({ symbol: '🎻', special: 'row-clear' });
    expect(getUnlockedAchievements()).toEqual(['first-move', 'first-match', 'win-a-level']);
    expect(getLeaderboard()).toHaveLength(1);
    expect(loadStats().instruments).toEqual({ '🎻': 120, '🎹': 80, '🎵': 120 });
    expect(getLevelBest(1)).toBe(1200);
    expect(getLevelBestMedal(1)).toBe('gold');
    expect(getLevelBest(2)).toBe(950);
    expect(getLevelBestMedal(2)).toBeNull();
    expect(getZenBestScore()).toBe(4500);
    expect(hasTutorialCompleted()).toBe(true);

    // Re-export matches the imported state.
    const reExported = exportProgressSnapshot();
    expect(reExported.highScore).toBe(12400);
    expect(reExported.levelBests).toEqual(snapshot.levelBests);
  });

  test('preserves all per-device settings and backup untouched during export and import', () => {
    localStorage.setItem(TIMER_MODE_KEY, 'extra');
    localStorage.setItem(THEME_KEY, 'dark');
    localStorage.setItem(BACKGROUND_KEY, 'stage');
    localStorage.setItem(BACKUP_KEY, '{"corrupt":');
    localStorage.setItem('musicalMatchSaga.textSize', 'large');
    localStorage.setItem('musicalMatchSaga.sound', '0.4');

    const exported = exportProgressSnapshot();
    expect(exported).not.toHaveProperty('timerMode');
    expect(exported).not.toHaveProperty('theme');
    expect(exported).not.toHaveProperty('background');

    const code = encodeProgressCode(makeRichSnapshot());
    const parsed = parseProgressCode(code);
    expect(importProgressSnapshot(parsed.data).ok).toBe(true);

    expect(localStorage.getItem(TIMER_MODE_KEY)).toBe('extra');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('stage');
    expect(localStorage.getItem(BACKUP_KEY)).toBe('{"corrupt":');
    expect(localStorage.getItem('musicalMatchSaga.textSize')).toBe('large');
    expect(localStorage.getItem('musicalMatchSaga.sound')).toBe('0.4');
  });

  test('migrates legacy v1 savedProgress (objectives.*Left) and score-only levelBests', () => {
    const legacy = {
      highScore: 2000,
      highestLevel: 1,
      savedProgress: {
        // no version -> defaults to 1
        level: 1,
        lives: 3,
        score: 50,
        totalScore: 50,
        movesLeft: 8,
        timer: 30,
        objectives: { violinLeft: 2, pianoLeft: 3 },
        boardState: []
      },
      levelBests: { 1: 400 }
    };
    const code = buildRawCode('MMS1', { v: 1, data: legacy });
    const parsed = parseProgressCode(code);
    expect(parsed.ok).toBe(true);
    expect(parsed.data.savedProgress.version).toBe(SAVE_VERSION);
    expect(parsed.data.savedProgress.objectivesLeft).toEqual({ violin: 2, piano: 3 });
    expect(parsed.data.levelBests).toEqual({ 1: 400 });
  });

  test('uses game level-display semantics in summary when no saved game is active', () => {
    expect(summarizeProgress({
      highScore: 500,
      highestLevel: 4,
      savedProgress: null,
      achievements: ['win-a-level'],
      leaderboard: [],
      levelBests: { 1: { score: 100, medal: 'gold' }, 2: 200 }
    })).toBe('Highest Level: 5, Best Score 500, 1 achievement, 1 medal');

    expect(summarizeProgress({
      highScore: 9999,
      highestLevel: LEVELS.length,
      savedProgress: null,
      achievements: [],
      leaderboard: [],
      levelBests: {}
    })).toBe(`All ${LEVELS.length} levels complete, Best Score 9,999, 0 achievements`);
  });

  test('rejects damaged, altered, oversized, future-version, bad-UTF8 and invalid-key codes without touching storage', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ highScore: 777 }));
    const valid = encodeProgressCode(makeRichSnapshot());
    const parts = valid.split('.');
    const flippedPayload = parts[1].slice(0, -1) + (parts[1].slice(-1) === 'A' ? 'B' : 'A');

    const badCodes = [
      ['', 'empty'],
      ['   \n\t  ', 'empty'],
      ['INVALID.abc.12345678', 'bad_format'],
      [valid.slice(0, -1), 'bad_format'],
      [`${parts[0]}.${flippedPayload}.${parts[2]}`, 'checksum_mismatch'],
      [`MMS3.${parts[1]}.${parts[2]}`, 'unsupported_version'],
      ['A'.repeat(MAX_PROGRESS_CODE_LENGTH + 1), 'too_large']
    ];

    for (const [code, expectedError] of badCodes) {
      const res = parseProgressCode(code);
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe(expectedError);
    }

    // Invalid Base64URL length (len % 4 === 1) with matching CRC.
    const badB64 = 'abcde';
    expect(parseProgressCode(`MMS1.${badB64}.${computeCrc32Hex(badB64)}`).errorCode).toBe('bad_format');

    // Invalid UTF-8 byte sequence (0xFF) with matching CRC.
    const badUtf8 = btoa('\xff').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(parseProgressCode(`MMS1.${badUtf8}.${computeCrc32Hex(badUtf8)}`).errorCode).toBe('bad_format');

    // Unexpected envelope key on legacy MMS1.
    expect(parseProgressCode(buildRawCode('MMS1', { v: 1, data: {}, extra: 1 })).errorCode).toBe('invalid_data');

    // Unexpected key on compact MMS2.
    expect(parseProgressCode(buildRawCode('MMS2', { v: 2, theme: 'dark' })).errorCode).toBe('invalid_data');

    // Unexpected data key (e.g. trying to sneak in theme).
    expect(parseProgressCode(buildRawCode('MMS1', { v: 1, data: { theme: 'dark' } })).errorCode).toBe('invalid_data');

    // Clean minimal MMS2 code omits defaults and stays very short.
    const minCode = encodeProgressCode({ highScore: 500, highestLevel: 2 });
    expect(minCode.startsWith('MMS2.')).toBe(true);
    expect(minCode.length).toBeLessThan(60);
    expect(parseProgressCode(minCode).data.highScore).toBe(500);

    // Prototype pollution attempt via JSON string.
    const protoJson = '{"v":1,"data":{"__proto__":{"polluted":true}}}';
    const protoBytes = Buffer.from(protoJson, 'utf8');
    let bin = '';
    for (let i = 0; i < protoBytes.length; i++) { bin += String.fromCharCode(protoBytes[i]); }
    const protoPayload = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(parseProgressCode(`MMS1.${protoPayload}.${computeCrc32Hex(protoPayload)}`).ok).toBe(false);
    expect(({}).polluted).toBeUndefined();

    // Exact size boundary: MAX_PROGRESS_CODE_LENGTH is allowed past the length check.
    expect(parseProgressCode('A'.repeat(MAX_PROGRESS_CODE_LENGTH)).errorCode).toBe('bad_format');

    // Existing progress was never touched.
    expect(getHighScore()).toBe(777);
  });

  test('validates snapshot independently inside importProgressSnapshot()', () => {
    expect(validateProgressSnapshot({ highScore: -5 }).ok).toBe(false);
    expect(importProgressSnapshot({ highScore: -5 }).ok).toBe(false);
    expect(importProgressSnapshot({ theme: 'dark' }).ok).toBe(false);
    expect(importProgressSnapshot({ savedProgress: { level: 999 } }).ok).toBe(false);
    expect(getHighScore()).toBe(0);
  });

  test('rolls back on write failure and reports rollback failure honestly', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ highScore: 555 }));
    localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(['first-move']));
    const snapshot = makeRichSnapshot();

    // Succeeding rollback: throw once when writing LEADERBOARD_KEY, then allow restores.
    const origSet = Storage.prototype.setItem;
    let failedOnce = false;
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, val) {
      if (!failedOnce && key === LEADERBOARD_KEY) {
        failedOnce = true;
        throw new Error('quota');
      }
      return origSet.call(this, key, val);
    });
    const r1 = importProgressSnapshot(snapshot);
    expect(r1).toMatchObject({ ok: false, reason: 'storage_error', rollbackOk: true, failedKeys: [] });
    expect(getHighScore()).toBe(555);
    expect(getUnlockedAchievements()).toEqual(['first-move']);
    jest.restoreAllMocks();

    // Failed rollback: throw for both write and restore of ACHIEVEMENTS_STORAGE_KEY.
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, val) {
      if (key === ACHIEVEMENTS_STORAGE_KEY) {
        throw new Error('blocked');
      }
      return origSet.call(this, key, val);
    });
    const r2 = importProgressSnapshot(snapshot);
    expect(r2.ok).toBe(false);
    expect(r2.rollbackOk).toBe(false);
    expect(r2.failedKeys).toContain(ACHIEVEMENTS_STORAGE_KEY);
  });

  test('resets the in-memory tutorialCompletedThisVisit cache when importing tutorialCompleted: false', () => {
    markTutorialCompleted();
    expect(hasTutorialCompleted()).toBe(true);

    const code = encodeProgressCode({ highScore: 100, tutorialCompleted: false });
    const parsed = parseProgressCode(code);
    expect(parsed.ok).toBe(true);
    expect(importProgressSnapshot(parsed.data).ok).toBe(true);
    expect(hasTutorialCompleted()).toBe(false);
  });

  test('privacy.html documents progress codes', () => {
    const privacyHtml = fs.readFileSync(path.resolve(__dirname, '..', 'privacy.html'), 'utf8');
    expect(privacyHtml).toMatch(/Copy my progress/i);
    expect(privacyHtml).toMatch(/only leaves your\s+device if you copy or share it yourself/i);
  });
});
