// storage.js - localStorage utilities for game data persistence
import { LEVELS } from './levels.js';
import { BOARD_SIZE, SYMBOLS, INITIAL_LIVES, TIMER_MODES, DEFAULT_TIMER_MODE, TIMER_MODE_GENEROSITY, THEMES, DEFAULT_THEME, TEXT_SIZES, DEFAULT_TEXT_SIZE, SPECIAL_TYPES } from './constants.js';
import { isMedal, pickBetterMedal, cleanMedalCounts } from './medals.js';
import { DEFAULT_BACKGROUND, isBackgroundId } from './backgrounds.js';

export const STORAGE_KEY = 'musicalMatchSaga';
export const BACKUP_KEY = 'musicalMatchSaga.backup';
// Saves written before versions existed count as version 1. Version 2 stores
// objective progress in objectivesLeft, keyed by objective label.
export const SAVE_VERSION = 2;
// Kept apart from the game save so it survives a new game and doesn't
// trigger the "changed in another tab" warning.
export const TIMER_MODE_KEY = 'musicalMatchSaga.timerMode';
export const THEME_KEY = 'musicalMatchSaga.theme';
export const TEXT_SIZE_KEY = 'musicalMatchSaga.textSize';
export const BACKGROUND_KEY = 'musicalMatchSaga.background';
// The leaderboard is also kept apart from the game save, so starting a new
// game or a damaged save cannot wipe it. It holds only finished games.
export const LEADERBOARD_KEY = 'musicalMatchSaga.leaderboard';
export const LEADERBOARD_LIMIT = 10;
// Kept apart from the game save, like the leaderboard, so starting a new
// game or a damaged save cannot wipe it.
export const ZEN_BEST_KEY = 'musicalMatchSaga.zenBest';

export const LEVEL_BESTS_KEY = 'musicalMatchSaga.levelBests';

// Remembers the last level shown on the level map so the mascot can walk
// forward when the player has progressed (#517).
export const LEVEL_MAP_LAST_KEY = 'musicalMatchSaga.levelMapLast';

// Tutorial completion key - kept apart from the game save so starting a new
// game or a damaged save cannot wipe it. It only needs to persist once.
export const TUTORIAL_COMPLETED_KEY = 'musicalMatchSaga.tutorialCompleted';

// Player statistics key - kept apart from the game save so counts survive
// a new game or a damaged save (like the leaderboard and achievements).
export const STATS_STORAGE_KEY = 'musicalMatchSaga.stats';
export const STATS_VERSION = 1;

function readStoreState() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    console.error('Error reading from localStorage:', e);
    return { data: {}, damagedRaw: null, readFailed: true };
  }

  if (raw === null || raw === '') {
    return { data: {}, damagedRaw: null, readFailed: false };
  }

  try {
    const parsed = JSON.parse(raw);
    const data = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    return { data, damagedRaw: null, readFailed: false };
  } catch {
    return { data: {}, damagedRaw: raw, readFailed: false };
  }
}

export function readStore() {
  return readStoreState().data;
}

// Keep one raw copy of unparseable save text before writeStore replaces it.
function preserveDamagedSave(damagedRaw) {
  if (damagedRaw === null || damagedRaw === '') {return;}

  try {
    const backup = localStorage.getItem(BACKUP_KEY);
    if (backup !== null) {
      if (backup !== damagedRaw) {
        console.warn('Keeping the existing backup. The newer damaged save cannot be backed up.');
      }
      return;
    }

    localStorage.setItem(BACKUP_KEY, damagedRaw);
    console.warn(
      `Saved game data in "${STORAGE_KEY}" was damaged and could not be parsed. A copy was saved to "${BACKUP_KEY}".`
    );
  } catch (e) {
    console.warn('Could not back up the damaged save. Continuing with the new save.', e);
  }
}

function writeStore(parsed, { damagedRaw = null, readFailed = false } = {}) {
  // Never overwrite primary storage when the prior read failed; an unreadable
  // existing save cannot be merged or backed up safely.
  if (readFailed) {
    return false;
  }

  preserveDamagedSave(damagedRaw);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    return true;
  } catch (e) {
    console.error('Error writing to localStorage:', e);
    return false;
  }
}

// Returns true only if this browser lets us write to and remove from
// localStorage (it can be blocked, or full).
export function canSave() {
  try {
    const testKey = STORAGE_KEY + '.test';
    localStorage.setItem(testKey, '1');
    localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

// A usable high score is a whole number of 0 or more; anything else counts as 0.
function cleanHighScore(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

// Remember completion for this page even when the browser blocks storage.
let tutorialCompletedThisVisit = false;

export function hasTutorialCompleted() {
  if (tutorialCompletedThisVisit) {
    return true;
  }
  try {
    const data = localStorage.getItem(TUTORIAL_COMPLETED_KEY);
    return data === 'true';
  } catch {
    return false;
  }
}

export function markTutorialCompleted() {
  tutorialCompletedThisVisit = true;
  try {
    localStorage.setItem(TUTORIAL_COMPLETED_KEY, 'true');
  } catch {
    // storage may be blocked; don't crash
  }
}

export function resetTutorialStatus() {
  tutorialCompletedThisVisit = false;
  try {
    localStorage.removeItem(TUTORIAL_COMPLETED_KEY);
  } catch {
    // storage may be blocked; don't crash
  }
}
// A usable highest level is a whole number from 0 to LEVELS.length; anything else counts as 0.
function cleanHighestLevel(value) {
  return isWholeNumberInRange(value, 0, LEVELS.length) ? value : 0;
}

export function getHighScore() {
  return cleanHighScore(readStore().highScore);
}

export function saveHighScore(score) {
  const { data: parsed, damagedRaw, readFailed } = readStoreState();

  // Only update if new score is a whole number and higher than the cleaned stored score
  if (Number.isInteger(score) && score > cleanHighScore(parsed.highScore)) {
    parsed.highScore = score;
    // A new best and whether the write succeeded are separate results:
    // a score that is not a new best is not a failed save.
    return { isNewBest: true, saved: writeStore(parsed, { damagedRaw, readFailed }) };
  }
  return { isNewBest: false, saved: true };
}

export function getHighestLevel() {
  return cleanHighestLevel(readStore().highestLevel);
}

export function saveHighestLevel(level) {
  const { data: parsed, damagedRaw, readFailed } = readStoreState();

  // Only update if new level is valid and higher than the cleaned stored level
  if (isWholeNumberInRange(level, 0, LEVELS.length) && level > cleanHighestLevel(parsed.highestLevel)) {
    parsed.highestLevel = level;
    // As with saveHighScore: a level that is not higher is not a failed save.
    return { updated: true, saved: writeStore(parsed, { damagedRaw, readFailed }) };
  }
  return { updated: false, saved: true };
}

export function isTimerMode(mode) {
  return Object.prototype.hasOwnProperty.call(TIMER_MODES, mode);
}

// The most generous of two settings (No timer > Extra time > Normal).
export function mostGenerousTimerMode(a, b) {
  const aRank = TIMER_MODE_GENEROSITY[a];
  const bRank = TIMER_MODE_GENEROSITY[b];
  if (aRank === undefined) {return bRank === undefined ? DEFAULT_TIMER_MODE : b;}
  if (bRank === undefined) {return a;}
  return aRank >= bRank ? a : b;
}

export function saveGameProgress(gameState, boardState) {
  // Zen sessions and level replays are never saved, so they cannot overwrite level progress.
  if (gameState?.mode === 'zen' || gameState?.mode === 'replay') {return true;}
  const { data: parsed, damagedRaw, readFailed } = readStoreState();

  const existing = parsed.savedProgress || {};
  const timerMode = isTimerMode(gameState.timerMode)
    ? gameState.timerMode
    : (isTimerMode(existing.timerMode) ? existing.timerMode : DEFAULT_TIMER_MODE);
  // Keep the most generous setting used during this run. A caller that only
  // supplies the current setting (saveLevelStart) still keeps the stored
  // best, which can never be less generous than the mode being saved.
  const bestTimerMode = isTimerMode(gameState.bestTimerMode)
    ? gameState.bestTimerMode
    : mostGenerousTimerMode(
      isTimerMode(existing.bestTimerMode) ? existing.bestTimerMode : existing.timerMode,
      timerMode
    );

  const callerKeepGoing = gameState.keepGoingUsed;
  const existingKeepGoing = parsed.savedProgress?.keepGoingUsed;
  const keepGoingUsed = typeof callerKeepGoing === 'boolean' ? callerKeepGoing : existingKeepGoing;
  // The best-score baseline belongs to the game, not the level, so keep it
  // across the mid-level autosaves that rebuild this object from scratch.
  // saveLevelStart() may pass a new baseline for this save; that wins over
  // the stored one, so the level start and the baseline land in this one
  // write instead of a second, separate save.
  const bestScoreAtStart = gameState.bestScoreAtStart !== undefined
    ? gameState.bestScoreAtStart
    : parsed.savedProgress?.bestScoreAtStart;
  const medals = cleanMedalCounts(gameState.medals) || cleanMedalCounts(parsed.savedProgress?.medals);

  parsed.savedProgress = {
    version: SAVE_VERSION,
    level: gameState.level,
    lives: gameState.lives,
    score: gameState.score,
    totalScore: gameState.totalScore,
    movesLeft: gameState.movesLeft,
    timer: gameState.timer,
    timerMode,
    bestTimerMode,
    boardState: boardState,
    timestamp: Date.now(),
    keepGoingUsed,
    objectivesLeft: { ...(gameState.objectivesLeft || {}) },
    ...(bestScoreAtStart !== undefined ? { bestScoreAtStart } : {}),
    ...(medals ? { medals } : {}),
  };

  return writeStore(parsed, { damagedRaw, readFailed });
}

// An empty board tells Continue to generate a fresh board for this level.
// The best-score baseline is written in the same save (see
// saveGameProgress()). When none is given, saveGameProgress() keeps the one
// already stored.
export function saveLevelStart({ level, lives, totalScore, timerMode, keepGoingUsed = false, bestScoreAtStart, medals }) {
  const config = LEVELS[level - 1];
  const progress = {
    level, lives, score: 0, totalScore,
    movesLeft: config.moves,
    timer: config.timer * (TIMER_MODES[timerMode] || TIMER_MODES.normal).factor,
    timerMode,
    keepGoingUsed: keepGoingUsed === true,
    objectivesLeft: Object.fromEntries(config.objectives.map(({ label, count }) => [label, count])),
    ...(bestScoreAtStart !== undefined ? { bestScoreAtStart } : {}),
    ...(medals !== undefined ? { medals } : {})
  };
  return saveGameProgress(progress, []);
}

// Old saves kept objective progress in savedProgress.objectives with keys
// like "violinLeft". New saves use objectivesLeft with plain labels.
export function getSavedObjectives(save) {
  if (save.objectivesLeft && typeof save.objectivesLeft === 'object' && !Array.isArray(save.objectivesLeft)) {
    return save.objectivesLeft;
  }
  if (!save.objectives || typeof save.objectives !== 'object' || Array.isArray(save.objectives)) {
    return null;
  }
  const objectives = {};
  Object.entries(save.objectives).forEach(([key, count]) => {
    objectives[key.replace(/Left$/, '')] = count;
  });
  return objectives;
}

export function normalizeSavedProgress(save) {
  if (!save || typeof save !== 'object' || Array.isArray(save)) {return null;}
  const version = save.version ?? 1;
  if (!Number.isInteger(version) || version < 1 || version > SAVE_VERSION) {return null;}
  const objectives = getSavedObjectives(save);
  if (!objectives) {return null;}
  const timerMode = isTimerMode(save.timerMode) ? save.timerMode : DEFAULT_TIMER_MODE;
  const bestTimerMode = isTimerMode(save.bestTimerMode)
    ? save.bestTimerMode
    : mostGenerousTimerMode(timerMode, timerMode);
  const medals = cleanMedalCounts(save.medals);
  return {
    ...save,
    version: SAVE_VERSION,
    objectivesLeft: { ...objectives },
    timerMode,
    bestTimerMode,
    keepGoingUsed: save.keepGoingUsed === true,
    ...(save.bestScoreAtStart !== undefined ? { bestScoreAtStart: save.bestScoreAtStart } : {}),
    ...(medals ? { medals } : {})
  };
}

export function loadGameProgress() {
  const save = readStore().savedProgress;
  if (!save || typeof save !== 'object' || Array.isArray(save)) {return save || null;}
  const version = save.version ?? 1;
  if (!Number.isInteger(version) || version < 1 || version > SAVE_VERSION) {return null;}
  const objectives = getSavedObjectives(save);
  return objectives ? { ...save, objectivesLeft: objectives } : save;
}

export function clearGameProgress() {
  const { data: parsed, damagedRaw, readFailed } = readStoreState();
  if (readFailed) {return false;}
  if (parsed.savedProgress) {
    delete parsed.savedProgress;
    return writeStore(parsed, { damagedRaw, readFailed });
  }
  return false;
}

function isNumberAtLeastZero(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isWholeNumberInRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

const VALID_SPECIALS = new Set(Object.values(SPECIAL_TYPES));

function isValidBoardCell(cell) {
  if (cell === '' || SYMBOLS.includes(cell)) {return true;}
  if (!cell || typeof cell !== 'object' || Array.isArray(cell)) {return false;}
  const validSymbol = cell.symbol === '' || SYMBOLS.includes(cell.symbol);
  const validSpecial = cell.special === null || cell.special === undefined ||
    (cell.symbol !== '' && VALID_SPECIALS.has(cell.special));
  return validSymbol && validSpecial;
}

// True if boardState is BOARD_SIZE rows of BOARD_SIZE entries, each a symbol
// string or a { symbol, special } tile object.
export function isValidBoardState(boardState) {
  return (
    Array.isArray(boardState) &&
    boardState.length === BOARD_SIZE &&
    boardState.every(
      (row) =>
        Array.isArray(row) &&
        row.length === BOARD_SIZE &&
        row.every(isValidBoardCell)
    )
  );
}

// True if everything in a save except the board is usable.
export function isValidSaveExceptBoard(save) {
  if (!save || typeof save !== 'object' || Array.isArray(save)) {return false;}

  const version = save.version ?? 1;
  if (!Number.isInteger(version) || version < 1 || version > SAVE_VERSION) {return false;}
  if (!isWholeNumberInRange(save.level, 1, LEVELS.length)) {return false;}
  if (!isWholeNumberInRange(save.lives, 1, INITIAL_LIVES)) {return false;}
  for (const field of ['movesLeft', 'timer', 'score', 'totalScore']) {
    if (!isNumberAtLeastZero(save[field])) {return false;}
  }

  const objectives = getSavedObjectives(save);
  if (!objectives) {return false;}
  const expectedLabels = (LEVELS[save.level - 1].objectives || []).map((o) => o.label);
  const savedKeys = Object.keys(objectives);
  if (savedKeys.length !== expectedLabels.length) {return false;}
  return expectedLabels.every(
    (label) => Object.prototype.hasOwnProperty.call(objectives, label) && isNumberAtLeastZero(objectives[label])
  );
}

export function getTimerMode() {
  try {
    const mode = localStorage.getItem(TIMER_MODE_KEY);
    return isTimerMode(mode) ? mode : DEFAULT_TIMER_MODE;
  } catch {
    return DEFAULT_TIMER_MODE;
  }
}

export function saveTimerMode(mode) {
  if (!isTimerMode(mode)) {return false;}
  try {
    localStorage.setItem(TIMER_MODE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export function isTheme(theme) {
  return Object.prototype.hasOwnProperty.call(THEMES, theme);
}

export function getTheme() {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    return isTheme(theme) ? theme : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(theme) {
  if (!isTheme(theme)) {return false;}
  try {
    localStorage.setItem(THEME_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

export function isTextSize(size) {
  return Object.prototype.hasOwnProperty.call(TEXT_SIZES, size);
}

export function getTextSize() {
  try {
    const size = localStorage.getItem(TEXT_SIZE_KEY);
    return isTextSize(size) ? size : DEFAULT_TEXT_SIZE;
  } catch {
    return DEFAULT_TEXT_SIZE;
  }
}

export function saveTextSize(size) {
  if (!isTextSize(size)) {return false;}
  try {
    localStorage.setItem(TEXT_SIZE_KEY, size);
    return true;
  } catch {
    return false;
  }
}

export function getBackground() {
  try {
    const id = localStorage.getItem(BACKGROUND_KEY);
    return isBackgroundId(id) ? id : DEFAULT_BACKGROUND;
  } catch {
    return DEFAULT_BACKGROUND;
  }
}

export function saveBackground(id) {
  if (!isBackgroundId(id)) {return false;}
  try {
    localStorage.setItem(BACKGROUND_KEY, id);
    return true;
  } catch {
    return false;
  }
}

// Achievements are stored separately from the game progress so unlocking
// badges does not rewrite the game save, and a new game keeps its badges.
export const ACHIEVEMENTS_STORAGE_KEY = 'musicalMatchSaga.achievements';

function readAchievementsStore() {
  try {
    const data = localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY);
    if (!data) {return [];}
    const parsed = JSON.parse(data);
    if (!Array.isArray(parsed)) {return [];}
    return parsed.filter((id) => typeof id === 'string');
  } catch (e) {
    console.error('Error reading achievements from localStorage:', e);
    return [];
  }
}

// A usable leaderboard entry has a whole-number score of 0 or more, a level
// from 1 to the last level, a timestamp, and a known timer mode. Anything
// else is skipped when reading, rather than failing the whole list. Like
// cleanHighScore(), only the checked fields are kept. Entries saved before
// games recorded whether they were completed count as not completed.
function cleanLeaderboardEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {return null;}
  if (!Number.isInteger(entry.score) || entry.score < 0) {return null;}
  if (!isWholeNumberInRange(entry.level, 1, LEVELS.length)) {return null;}
  if (!isNumberAtLeastZero(entry.date)) {return null;}
  if (!isTimerMode(entry.timerMode)) {return null;}
  const medals = cleanMedalCounts(entry.medals);
  return {
    score: entry.score,
    level: entry.level,
    date: entry.date,
    timerMode: entry.timerMode,
    completed: entry.completed === true,
    ...(medals ? { medals } : {})
  };
}

// Highest score first; for equal scores the most recent game comes first.
function sortLeaderboardEntries(entries) {
  return entries.sort((a, b) => (b.score - a.score) || (b.date - a.date));
}

export function getLeaderboard() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEADERBOARD_KEY));
    if (!Array.isArray(parsed)) {return [];}
    return sortLeaderboardEntries(
      parsed.map(cleanLeaderboardEntry).filter((entry) => entry !== null)
    ).slice(0, LEADERBOARD_LIMIT);
  } catch {
    return [];
  }
}

export function getZenBestScore() {
  try {
    return cleanHighScore(JSON.parse(localStorage.getItem(ZEN_BEST_KEY)));
  } catch {
    return 0;
  }
}

export function saveZenBestScore(score) {
  if (Number.isInteger(score) && score > getZenBestScore()) {
    try {
      localStorage.setItem(ZEN_BEST_KEY, JSON.stringify(score));
      return { isNewBest: true, saved: true };
    } catch {
      return { isNewBest: true, saved: false };
    }
  }
  return { isNewBest: false, saved: true };
}

export function getUnlockedAchievements() {
  return readAchievementsStore();
}

export function saveUnlockedAchievements(ids) {
  if (!Array.isArray(ids)) {return false;}
  try {
    localStorage.setItem(ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(ids));
    return true;
  } catch (e) {
    console.error('Error writing achievements to localStorage:', e);
    return false;
  }
}

export function createDefaultStats() {
  return {
    version: STATS_VERSION,
    gamesPlayed: 0,
    levelsWon: 0,
    biggestCombo: 0,
    tilesMatched: 0,
    instruments: {}
  };
}

function cleanStats(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createDefaultStats();
  }
  const safeCount = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  const instruments = {};
  if (parsed.instruments && typeof parsed.instruments === 'object' && !Array.isArray(parsed.instruments)) {
    for (const symbol of SYMBOLS) {
      const count = safeCount(parsed.instruments[symbol]);
      if (count > 0) {
        instruments[symbol] = count;
      }
    }
  }
  return {
    version: STATS_VERSION,
    gamesPlayed: safeCount(parsed.gamesPlayed),
    levelsWon: safeCount(parsed.levelsWon),
    biggestCombo: safeCount(parsed.biggestCombo),
    tilesMatched: safeCount(parsed.tilesMatched),
    instruments
  };
}

export function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) { return createDefaultStats(); }
    return cleanStats(JSON.parse(raw));
  } catch {
    return createDefaultStats();
  }
}

export function saveStats(stats) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(cleanStats(stats)));
    return true;
  } catch {
    return false;
  }
}

// Adds one finished game and keeps only the top LEADERBOARD_LIMIT entries.
// rank is the 1-based place in the kept list, or null when the entry did not
// make the top 10, was invalid, or could not be saved.
export function addLeaderboardEntry(entry) {
  const cleaned = cleanLeaderboardEntry(entry);
  if (!cleaned) {return { rank: null, saved: true };}

  const entries = sortLeaderboardEntries([...getLeaderboard(), cleaned]);
  const trimmed = entries.slice(0, LEADERBOARD_LIMIT);
  const index = trimmed.indexOf(cleaned);

  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(trimmed));
    return { rank: index >= 0 ? index + 1 : null, saved: true };
  } catch {
    return { rank: null, saved: false };
  }
}

function readRawLevelBestEntries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEVEL_BESTS_KEY)) || {};
    const entries = {};
    for (let level = 1; level <= LEVELS.length; level++) {
      const value = parsed[level];
      if (Number.isInteger(value) && value >= 0) {
        entries[level] = { score: value, medal: null };
      } else if (value && typeof value === 'object' && !Array.isArray(value) &&
        Number.isInteger(value.score) && value.score >= 0) {
        entries[level] = {
          score: value.score,
          medal: isMedal(value.medal) ? value.medal : null
        };
      }
    }
    return entries;
  } catch {
    return {};
  }
}

function serializeLevelBestEntries(entries) {
  const out = {};
  for (const [level, entry] of Object.entries(entries)) {
    out[level] = entry.medal ? { score: entry.score, medal: entry.medal } : entry.score;
  }
  return out;
}

// The best score of one level, or null if it hasn't been won yet.
export function getLevelBest(level) {
  return readRawLevelBestEntries()[level]?.score ?? null;
}

// The best medal of one level ('bronze' | 'silver' | 'gold'), or null.
export function getLevelBestMedal(level) {
  return readRawLevelBestEntries()[level]?.medal ?? null;
}

// Map of { [level]: 'bronze' | 'silver' | 'gold' } for all won levels with medals.
export function getAllLevelMedals() {
  const entries = readRawLevelBestEntries();
  const medals = {};
  for (const [level, entry] of Object.entries(entries)) {
    if (entry.medal) { medals[level] = entry.medal; }
  }
  return medals;
}

// Keeps the best score and (when passed) the best medal independently.
// Legacy callers without a medal get the original { best, isNewBest, saved }
// shape and store plain numbers when no medal exists yet.
export function saveLevelBest(level, score, medal = null) {
  const entries = readRawLevelBestEntries();
  const existing = entries[level] ?? null;
  const previousScore = existing?.score ?? null;
  const previousMedal = existing?.medal ?? null;
  const hasNewScore = previousScore === null || score > previousScore;
  const nextScore = hasNewScore ? score : previousScore;
  const isNewBest = previousScore !== null && score > previousScore;

  const validMedal = isMedal(medal) ? medal : null;
  const nextMedal = validMedal ? pickBetterMedal(previousMedal, validMedal) : previousMedal;
  const isNewMedal = validMedal !== null && nextMedal !== previousMedal && previousMedal !== null;

  const scoreUnchanged = previousScore !== null && score <= previousScore;
  const medalUnchanged = validMedal === null || nextMedal === previousMedal;

  if (scoreUnchanged && medalUnchanged) {
    return validMedal !== null
      ? { best: previousScore, isNewBest: false, medal: nextMedal, isNewMedal: false, saved: true }
      : { best: previousScore, isNewBest: false, saved: true };
  }

  const nextEntries = {
    ...entries,
    [level]: { score: nextScore, medal: nextMedal }
  };
  const result = validMedal !== null
    ? { best: nextScore, isNewBest, medal: nextMedal, isNewMedal }
    : { best: nextScore, isNewBest };

  try {
    localStorage.setItem(LEVEL_BESTS_KEY, JSON.stringify(serializeLevelBestEntries(nextEntries)));
    return { ...result, saved: true };
  } catch {
    return { ...result, saved: false };
  }
}

export function getLevelMapLastLevel() {
  try {
    const raw = localStorage.getItem(LEVEL_MAP_LAST_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return isWholeNumberInRange(parsed, 1, LEVELS.length) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLevelMapLastLevel(level) {
  if (!isWholeNumberInRange(level, 1, LEVELS.length)) {return false;}
  try {
    localStorage.setItem(LEVEL_MAP_LAST_KEY, String(level));
    return true;
  } catch {
    return false;
  }
}

// Progress snapshot export/import (#630).
// Explicit allowlist of progress-only keys. Per-device settings (timerMode,
// theme, background, backup, levelMapLast, and any future text-size/sound
// preferences) are NEVER exported or modified on import.
export const PROGRESS_DATA_KEYS = Object.freeze([
  'highScore',
  'highestLevel',
  'savedProgress',
  'achievements',
  'leaderboard',
  'stats',
  'levelBests',
  'zenBest',
  'tutorialCompleted'
]);

const ALLOWED_PROGRESS_KEYS = new Set(PROGRESS_DATA_KEYS);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ACHIEVEMENTS_COUNT = 200;
const MAX_ACHIEVEMENT_ID_LENGTH = 80;
const ALLOWED_SAVE_KEYS = new Set([
  'version',
  'level',
  'lives',
  'score',
  'totalScore',
  'movesLeft',
  'timer',
  'timerMode',
  'bestTimerMode',
  'boardState',
  'timestamp',
  'keepGoingUsed',
  'objectivesLeft',
  'objectives',
  'bestScoreAtStart',
  'medals'
]);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { return false; }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOnlyAllowedKeys(obj, allowedSet) {
  const keys = Object.getOwnPropertyNames(obj);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key) || !allowedSet.has(key)) {
      return false;
    }
  }
  return true;
}

// Validates and normalizes a raw progress snapshot using the game's own
// storage validators and save migration pipeline. Returns either
// { ok: true, data } or { ok: false, message }.
export function validateProgressSnapshot(raw) {
  if (!isPlainObject(raw)) {
    return { ok: false, message: 'This code does not contain valid game progress.' };
  }
  if (!hasOnlyAllowedKeys(raw, ALLOWED_PROGRESS_KEYS)) {
    return { ok: false, message: 'This code contains unexpected fields and was rejected.' };
  }

  const highScore = raw.highScore ?? 0;
  if (!Number.isInteger(highScore) || highScore < 0) {
    return { ok: false, message: 'The best score in this code is not valid.' };
  }

  const highestLevel = raw.highestLevel ?? 0;
  if (!isWholeNumberInRange(highestLevel, 0, LEVELS.length)) {
    return { ok: false, message: 'The highest level in this code is not valid.' };
  }

  let savedProgress = null;
  if (raw.savedProgress !== undefined && raw.savedProgress !== null) {
    if (!isPlainObject(raw.savedProgress) || !hasOnlyAllowedKeys(raw.savedProgress, ALLOWED_SAVE_KEYS)) {
      return { ok: false, message: 'The saved game in this code is not valid.' };
    }
    const migrated = normalizeSavedProgress(raw.savedProgress);
    if (!migrated || !isValidSaveExceptBoard(migrated)) {
      return { ok: false, message: 'The saved game in this code could not be loaded.' };
    }
    const board = migrated.boardState;
    const validBoard = board === undefined ||
      (Array.isArray(board) && board.length === 0) ||
      isValidBoardState(board);
    if (!validBoard) {
      return { ok: false, message: 'The saved board layout in this code is damaged.' };
    }
    if (migrated.bestScoreAtStart !== undefined &&
      (!Number.isInteger(migrated.bestScoreAtStart) || migrated.bestScoreAtStart < 0)) {
      return { ok: false, message: 'The saved score history in this code is not valid.' };
    }
    if (migrated.timestamp !== undefined && !isNumberAtLeastZero(migrated.timestamp)) {
      return { ok: false, message: 'The saved game timestamp in this code is not valid.' };
    }
    savedProgress = {
      version: SAVE_VERSION,
      level: migrated.level,
      lives: migrated.lives,
      score: migrated.score,
      totalScore: migrated.totalScore,
      movesLeft: migrated.movesLeft,
      timer: migrated.timer,
      timerMode: migrated.timerMode,
      bestTimerMode: migrated.bestTimerMode,
      boardState: board ?? [],
      timestamp: migrated.timestamp ?? Date.now(),
      keepGoingUsed: migrated.keepGoingUsed,
      objectivesLeft: migrated.objectivesLeft,
      ...(migrated.bestScoreAtStart !== undefined ? { bestScoreAtStart: migrated.bestScoreAtStart } : {}),
      ...(migrated.medals ? { medals: migrated.medals } : {})
    };
  }

  const rawAchievements = raw.achievements ?? [];
  if (!Array.isArray(rawAchievements) || rawAchievements.length > MAX_ACHIEVEMENTS_COUNT) {
    return { ok: false, message: 'The achievements list in this code is not valid.' };
  }
  const achievementSet = new Set();
  for (const id of rawAchievements) {
    if (typeof id !== 'string' || id.length === 0 || id.length > MAX_ACHIEVEMENT_ID_LENGTH) {
      return { ok: false, message: 'An achievement entry in this code is not valid.' };
    }
    achievementSet.add(id);
  }
  const achievements = Array.from(achievementSet);

  const rawLeaderboard = raw.leaderboard ?? [];
  if (!Array.isArray(rawLeaderboard) || rawLeaderboard.length > LEADERBOARD_LIMIT) {
    return { ok: false, message: 'The leaderboard in this code is not valid.' };
  }
  const leaderboard = [];
  for (const entry of rawLeaderboard) {
    const cleaned = cleanLeaderboardEntry(entry);
    if (!cleaned) {
      return { ok: false, message: 'A leaderboard entry in this code is not valid.' };
    }
    leaderboard.push(cleaned);
  }
  sortLeaderboardEntries(leaderboard);

  const rawStats = raw.stats ?? createDefaultStats();
  if (!isPlainObject(rawStats)) {
    return { ok: false, message: 'The statistics in this code are not valid.' };
  }
  const stats = cleanStats(rawStats);

  const rawLevelBests = raw.levelBests ?? {};
  if (!isPlainObject(rawLevelBests)) {
    return { ok: false, message: 'The level best scores in this code are not valid.' };
  }
  const levelBestEntries = {};
  for (const key of Object.getOwnPropertyNames(rawLevelBests)) {
    if (DANGEROUS_KEYS.has(key)) {
      return { ok: false, message: 'The level best scores in this code are not valid.' };
    }
    const levelNum = Number(key);
    if (!/^\d+$/.test(key) || !isWholeNumberInRange(levelNum, 1, LEVELS.length)) {
      return { ok: false, message: 'A level number in this code is not valid.' };
    }
    const val = rawLevelBests[key];
    if (Number.isInteger(val) && val >= 0) {
      levelBestEntries[levelNum] = { score: val, medal: null };
    } else if (isPlainObject(val) && hasOnlyAllowedKeys(val, new Set(['score', 'medal'])) &&
      Number.isInteger(val.score) && val.score >= 0 &&
      (val.medal === null || val.medal === undefined || isMedal(val.medal))) {
      levelBestEntries[levelNum] = { score: val.score, medal: isMedal(val.medal) ? val.medal : null };
    } else {
      return { ok: false, message: 'A level best score or medal in this code is not valid.' };
    }
  }
  const levelBests = serializeLevelBestEntries(levelBestEntries);

  const zenBest = raw.zenBest ?? 0;
  if (!Number.isInteger(zenBest) || zenBest < 0) {
    return { ok: false, message: 'The Zen best score in this code is not valid.' };
  }

  const tutorialCompleted = raw.tutorialCompleted ?? false;
  if (typeof tutorialCompleted !== 'boolean') {
    return { ok: false, message: 'The tutorial flag in this code is not valid.' };
  }

  return {
    ok: true,
    data: {
      highScore,
      highestLevel,
      savedProgress,
      achievements,
      leaderboard,
      stats,
      levelBests,
      zenBest,
      tutorialCompleted
    }
  };
}

export function exportProgressSnapshot() {
  return {
    highScore: getHighScore(),
    highestLevel: getHighestLevel(),
    savedProgress: loadGameProgress(),
    achievements: getUnlockedAchievements(),
    leaderboard: getLeaderboard(),
    stats: loadStats(),
    levelBests: serializeLevelBestEntries(readRawLevelBestEntries()),
    zenBest: getZenBestScore(),
    tutorialCompleted: hasTutorialCompleted()
  };
}

const IMPORT_STORAGE_KEYS = [
  STORAGE_KEY,
  ACHIEVEMENTS_STORAGE_KEY,
  LEADERBOARD_KEY,
  STATS_STORAGE_KEY,
  LEVEL_BESTS_KEY,
  ZEN_BEST_KEY,
  TUTORIAL_COMPLETED_KEY
];

// Validates independently, snapshots existing values, writes only progress keys
// (leaving all device-specific settings untouched), and attempts rollback on
// write failure. Reports accurately whether rollback succeeded for every key.
export function importProgressSnapshot(rawSnapshot) {
  const validated = validateProgressSnapshot(rawSnapshot);
  if (!validated.ok) {
    return { ok: false, reason: 'invalid_data', message: validated.message };
  }
  const { data } = validated;

  // Read previous values for rollback.
  const previous = new Map();
  try {
    for (const key of IMPORT_STORAGE_KEYS) {
      previous.set(key, localStorage.getItem(key));
    }
  } catch {
    return {
      ok: false,
      reason: 'storage_error',
      rollbackOk: true,
      failedKeys: [],
      message: 'Your browser is blocking storage, so progress could not be loaded.'
    };
  }

  const primary = {};
  if (data.highScore > 0) { primary.highScore = data.highScore; }
  if (data.highestLevel > 0) { primary.highestLevel = data.highestLevel; }
  if (data.savedProgress) { primary.savedProgress = data.savedProgress; }

  const writes = [
    [STORAGE_KEY, JSON.stringify(primary)],
    [ACHIEVEMENTS_STORAGE_KEY, JSON.stringify(data.achievements)],
    [LEADERBOARD_KEY, JSON.stringify(data.leaderboard)],
    [STATS_STORAGE_KEY, JSON.stringify(data.stats)],
    [LEVEL_BESTS_KEY, JSON.stringify(data.levelBests)],
    [ZEN_BEST_KEY, JSON.stringify(data.zenBest)],
    [TUTORIAL_COMPLETED_KEY, data.tutorialCompleted ? 'true' : null]
  ];

  const touchedKeys = [];
  try {
    for (const [key, value] of writes) {
      touchedKeys.push(key);
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
      }
    }
    tutorialCompletedThisVisit = data.tutorialCompleted;
    return { ok: true, data };
  } catch {
    const failedKeys = [];
    for (const key of touchedKeys) {
      const oldValue = previous.get(key);
      try {
        if (oldValue === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, oldValue);
        }
      } catch {
        failedKeys.push(key);
      }
    }
    const rollbackOk = failedKeys.length === 0;
    return {
      ok: false,
      reason: 'storage_error',
      rollbackOk,
      failedKeys,
      message: rollbackOk
        ? 'Could not save the loaded progress. Your previous progress was restored.'
        : 'Could not save the loaded progress, and restoring all previous data failed.'
    };
  }
}
