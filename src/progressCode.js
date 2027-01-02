// progressCode.js - Encode, validate and decode portable progress codes (#630)
// Formats:
//   MMS2.<base64url-utf8-json>.<crc32-hex> (current: compact keys, compact board, defaults omitted)
//   MMS1.<base64url-utf8-json>.<crc32-hex> (legacy verbose format, read-only backwards compatibility)
// Note: CRC-32 detects accidental corruption or edits, not cryptographic tampering.

import { BOARD_SIZE, SYMBOLS, SPECIAL_TYPES } from './constants.js';
import { LEVELS } from './levels.js';
import { validateProgressSnapshot } from './storage.js';
import { formatScore } from './utils.js';

export const PROGRESS_CODE_PREFIX = 'MMS2';
export const PROGRESS_CODE_VERSION = 2;
export const MAX_PROGRESS_CODE_LENGTH = 65536;

const ALLOWED_V1_ENVELOPE_KEYS = new Set(['v', 'createdAt', 'data']);
const ALLOWED_V2_KEYS = new Set(['v', 'hs', 'hl', 'sp', 'a', 'lb', 'st', 'lbm', 'zb', 'tc']);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CODE_PATTERN = /^(MMS(\d+))\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/;

const TIMER_TO_CODE = { normal: 'n', extra: 'e', off: 'o' };
const CODE_TO_TIMER = { n: 'normal', e: 'extra', o: 'off' };
const MEDAL_TO_CODE = { bronze: 'b', silver: 's', gold: 'g' };
const CODE_TO_MEDAL = { b: 'bronze', s: 'silver', g: 'gold' };
const SPECIAL_TO_CODE = {
  [SPECIAL_TYPES.ROW_CLEAR]: 'r',
  [SPECIAL_TYPES.COL_CLEAR]: 'c',
  [SPECIAL_TYPES.COLOR_BOMB]: 'b'
};
const CODE_TO_SPECIAL = {
  r: SPECIAL_TYPES.ROW_CLEAR,
  c: SPECIAL_TYPES.COL_CLEAR,
  b: SPECIAL_TYPES.COLOR_BOMB
};
const SYMBOL_TO_INDEX = new Map(SYMBOLS.map((sym, idx) => [sym, String(idx)]));

// Precompute CRC-32 table (IEEE 802.3 polynomial 0xEDB88320).
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

// Pure UTF-8 encoder/decoder so progress codes work identically in browsers,
// Node and jsdom without relying on global TextEncoder/TextDecoder.
function encodeUtf8(str) {
  if (typeof TextEncoder === 'function') {
    return new TextEncoder().encode(str);
  }
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(++i);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      } else {
        throw new Error('Invalid UTF-16 string');
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new Error('Invalid UTF-16 string');
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

// Strict fatal UTF-8 decoder: rejects truncated sequences, invalid continuations,
// overlong encodings, UTF-16 surrogates, and code points above U+10FFFF.
function decodeUtf8Strict(bytes) {
  if (typeof TextDecoder === 'function') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if (b0 >= 0xc2 && b0 <= 0xdf) {
      if (i >= bytes.length) { throw new Error('Invalid UTF-8'); }
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) { throw new Error('Invalid UTF-8'); }
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      if (i + 1 >= bytes.length) { throw new Error('Invalid UTF-8'); }
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) { throw new Error('Invalid UTF-8'); }
      const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) { throw new Error('Invalid UTF-8'); }
      out += String.fromCharCode(cp);
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      if (i + 2 >= bytes.length) { throw new Error('Invalid UTF-8'); }
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
        throw new Error('Invalid UTF-8');
      }
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      if (cp < 0x10000 || cp > 0x10ffff) { throw new Error('Invalid UTF-8'); }
      const offset = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
    } else {
      throw new Error('Invalid UTF-8');
    }
  }
  return out;
}

export function computeCrc32Hex(input) {
  const bytes = encodeUtf8(input);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  if (!str || !/^[A-Za-z0-9_-]+$/.test(str) || str.length % 4 === 1) {
    return null;
  }
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { return false; }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOnlyKeys(obj, allowedSet) {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (DANGEROUS_KEYS.has(key) || !allowedSet.has(key)) {
      return false;
    }
  }
  return true;
}

// Compact board encoding: each cell is '.' (empty) or symbol index '0'..'5'
// optionally followed by 'r' (row-clear), 'c' (col-clear), or 'b' (color-bomb).
export function encodeCompactBoard(boardState) {
  if (!Array.isArray(boardState) || boardState.length === 0) { return ''; }
  let out = '';
  for (const row of boardState) {
    for (const cell of row) {
      const symbol = typeof cell === 'string' ? cell : cell?.symbol;
      const special = typeof cell === 'object' && cell !== null ? cell.special : null;
      if (!symbol) {
        out += '.';
        continue;
      }
      const symIdx = SYMBOL_TO_INDEX.get(symbol);
      if (symIdx === undefined) {
        throw new Error('Invalid board symbol.');
      }
      out += symIdx;
      if (special) {
        const spCode = SPECIAL_TO_CODE[special];
        if (!spCode) { throw new Error('Invalid special piece.'); }
        out += spCode;
      }
    }
  }
  return out;
}

export function decodeCompactBoard(encoded) {
  if (encoded === '') { return []; }
  if (typeof encoded !== 'string') { return null; }
  const expectedCells = BOARD_SIZE * BOARD_SIZE;
  const cells = [];
  let i = 0;
  while (i < encoded.length) {
    const ch = encoded[i++];
    if (ch === '.') {
      cells.push({ symbol: '', special: null });
    } else if (ch >= '0' && ch <= '9') {
      const idx = Number(ch);
      if (idx >= SYMBOLS.length) { return null; }
      let special = null;
      if (i < encoded.length && Object.prototype.hasOwnProperty.call(CODE_TO_SPECIAL, encoded[i])) {
        special = CODE_TO_SPECIAL[encoded[i++]];
      }
      cells.push({ symbol: SYMBOLS[idx], special });
    } else {
      return null;
    }
  }
  if (cells.length !== expectedCells) { return null; }
  const grid = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    grid.push(cells.slice(r * BOARD_SIZE, (r + 1) * BOARD_SIZE));
  }
  return grid;
}

function encodeCompactPayload(data) {
  const out = { v: PROGRESS_CODE_VERSION };
  if (data.highScore > 0) { out.hs = data.highScore; }
  if (data.highestLevel > 0) { out.hl = data.highestLevel; }

  if (data.savedProgress) {
    const sp = data.savedProgress;
    const config = LEVELS[sp.level - 1];
    const objectives = (config?.objectives || []).map(({ label }) => sp.objectivesLeft?.[label] ?? 0);
    const medals = sp.medals ? [sp.medals.gold, sp.medals.silver, sp.medals.bronze] : null;
    out.sp = [
      sp.level,
      sp.lives,
      sp.score,
      sp.totalScore,
      sp.movesLeft,
      sp.timer,
      TIMER_TO_CODE[sp.timerMode] ?? 'n',
      TIMER_TO_CODE[sp.bestTimerMode] ?? 'n',
      encodeCompactBoard(sp.boardState),
      sp.keepGoingUsed ? 1 : 0,
      objectives,
      sp.bestScoreAtStart ?? null,
      medals
    ];
  }

  if (data.achievements.length > 0) { out.a = data.achievements; }

  if (data.leaderboard.length > 0) {
    out.lb = data.leaderboard.map((entry) => {
      const tuple = [
        entry.score,
        entry.level,
        entry.date,
        TIMER_TO_CODE[entry.timerMode] ?? 'n',
        entry.completed ? 1 : 0
      ];
      if (entry.medals) {
        tuple.push([entry.medals.gold, entry.medals.silver, entry.medals.bronze]);
      }
      return tuple;
    });
  }

  if (data.stats) {
    const st = data.stats;
    const instCounts = SYMBOLS.map((sym) => st.instruments?.[sym] || 0);
    const hasInst = instCounts.some((n) => n > 0);
    if (st.gamesPlayed > 0 || st.levelsWon > 0 || st.biggestCombo > 0 || st.tilesMatched > 0 || hasInst) {
      out.st = hasInst
        ? [st.gamesPlayed, st.levelsWon, st.biggestCombo, st.tilesMatched, instCounts]
        : [st.gamesPlayed, st.levelsWon, st.biggestCombo, st.tilesMatched];
    }
  }

  const levelBestKeys = Object.keys(data.levelBests);
  if (levelBestKeys.length > 0) {
    const lbm = {};
    for (const key of levelBestKeys) {
      const val = data.levelBests[key];
      if (typeof val === 'number') {
        lbm[key] = val;
      } else if (val && typeof val === 'object') {
        lbm[key] = val.medal ? [val.score, MEDAL_TO_CODE[val.medal]] : val.score;
      }
    }
    out.lbm = lbm;
  }

  if (data.zenBest > 0) { out.zb = data.zenBest; }
  if (data.tutorialCompleted) { out.tc = 1; }
  return out;
}

function decodeMedalsTuple(tuple) {
  if (!Array.isArray(tuple) || tuple.length !== 3) { return null; }
  const [gold, silver, bronze] = tuple;
  if (!Number.isInteger(gold) || !Number.isInteger(silver) || !Number.isInteger(bronze)) { return null; }
  return { gold, silver, bronze };
}

function decodeCompactPayload(raw) {
  if (!isPlainObject(raw) || !hasOnlyKeys(raw, ALLOWED_V2_KEYS)) {
    return { ok: false, message: 'This progress code structure is not valid.' };
  }
  const expanded = {};
  if (raw.hs !== undefined) { expanded.highScore = raw.hs; }
  if (raw.hl !== undefined) { expanded.highestLevel = raw.hl; }

  if (raw.sp !== undefined) {
    if (!Array.isArray(raw.sp) || raw.sp.length !== 13) {
      return { ok: false, message: 'The saved game in this code is not valid.' };
    }
    const [
      level, lives, score, totalScore, movesLeft, timer,
      timerCode, bestTimerCode, boardStr, keepGoingBit,
      objectivesArr, bestScoreAtStart, medalsTuple
    ] = raw.sp;
    const config = Number.isInteger(level) ? LEVELS[level - 1] : null;
    const timerMode = Object.prototype.hasOwnProperty.call(CODE_TO_TIMER, timerCode) ? CODE_TO_TIMER[timerCode] : null;
    const bestTimerMode = Object.prototype.hasOwnProperty.call(CODE_TO_TIMER, bestTimerCode) ? CODE_TO_TIMER[bestTimerCode] : null;
    const boardState = decodeCompactBoard(boardStr);
    if (!config || !timerMode || !bestTimerMode || boardState === null ||
      (keepGoingBit !== 0 && keepGoingBit !== 1) ||
      !Array.isArray(objectivesArr) || objectivesArr.length !== (config.objectives || []).length) {
      return { ok: false, message: 'The saved game in this code could not be loaded.' };
    }
    const objectivesLeft = {};
    config.objectives.forEach(({ label }, idx) => {
      objectivesLeft[label] = objectivesArr[idx];
    });
    const sp = {
      version: 2,
      level,
      lives,
      score,
      totalScore,
      movesLeft,
      timer,
      timerMode,
      bestTimerMode,
      boardState,
      keepGoingUsed: keepGoingBit === 1,
      objectivesLeft
    };
    if (bestScoreAtStart !== null) { sp.bestScoreAtStart = bestScoreAtStart; }
    if (medalsTuple !== null) {
      const medals = decodeMedalsTuple(medalsTuple);
      if (!medals) { return { ok: false, message: 'The saved medals in this code are not valid.' }; }
      sp.medals = medals;
    }
    expanded.savedProgress = sp;
  }

  if (raw.a !== undefined) { expanded.achievements = raw.a; }

  if (raw.lb !== undefined) {
    if (!Array.isArray(raw.lb)) {
      return { ok: false, message: 'The leaderboard in this code is not valid.' };
    }
    const lb = [];
    for (const entry of raw.lb) {
      if (!Array.isArray(entry) || (entry.length !== 5 && entry.length !== 6)) {
        return { ok: false, message: 'A leaderboard entry in this code is not valid.' };
      }
      const [score, level, date, timerCode, completedBit, medalsTuple] = entry;
      const timerMode = Object.prototype.hasOwnProperty.call(CODE_TO_TIMER, timerCode) ? CODE_TO_TIMER[timerCode] : null;
      if (!timerMode || (completedBit !== 0 && completedBit !== 1)) {
        return { ok: false, message: 'A leaderboard entry in this code is not valid.' };
      }
      const obj = { score, level, date, timerMode, completed: completedBit === 1 };
      if (entry.length === 6) {
        const medals = decodeMedalsTuple(medalsTuple);
        if (!medals) { return { ok: false, message: 'A leaderboard entry in this code is not valid.' }; }
        obj.medals = medals;
      }
      lb.push(obj);
    }
    expanded.leaderboard = lb;
  }

  if (raw.st !== undefined) {
    if (!Array.isArray(raw.st) || (raw.st.length !== 4 && raw.st.length !== 5)) {
      return { ok: false, message: 'The statistics in this code are not valid.' };
    }
    const [gamesPlayed, levelsWon, biggestCombo, tilesMatched, instArr] = raw.st;
    const instruments = {};
    if (instArr !== undefined) {
      if (!Array.isArray(instArr) || instArr.length !== SYMBOLS.length) {
        return { ok: false, message: 'The statistics in this code are not valid.' };
      }
      SYMBOLS.forEach((sym, idx) => {
        if (instArr[idx] > 0) { instruments[sym] = instArr[idx]; }
      });
    }
    expanded.stats = { version: 1, gamesPlayed, levelsWon, biggestCombo, tilesMatched, instruments };
  }

  if (raw.lbm !== undefined) {
    if (!isPlainObject(raw.lbm)) {
      return { ok: false, message: 'The level best scores in this code are not valid.' };
    }
    const levelBests = {};
    for (const key of Object.getOwnPropertyNames(raw.lbm)) {
      if (DANGEROUS_KEYS.has(key)) {
        return { ok: false, message: 'The level best scores in this code are not valid.' };
      }
      const val = raw.lbm[key];
      if (Number.isInteger(val) && val >= 0) {
        levelBests[key] = val;
      } else if (Array.isArray(val) && val.length === 2 &&
        Object.prototype.hasOwnProperty.call(CODE_TO_MEDAL, val[1])) {
        levelBests[key] = { score: val[0], medal: CODE_TO_MEDAL[val[1]] };
      } else {
        return { ok: false, message: 'A level best score or medal in this code is not valid.' };
      }
    }
    expanded.levelBests = levelBests;
  }

  if (raw.zb !== undefined) { expanded.zenBest = raw.zb; }
  if (raw.tc !== undefined) {
    if (raw.tc !== 0 && raw.tc !== 1) {
      return { ok: false, message: 'The tutorial flag in this code is not valid.' };
    }
    expanded.tutorialCompleted = raw.tc === 1;
  }

  return { ok: true, data: expanded };
}

export function encodeProgressCode(snapshot) {
  const validated = validateProgressSnapshot(snapshot);
  if (!validated.ok) {
    throw new Error(validated.message);
  }
  const compact = encodeCompactPayload(validated.data);
  const jsonBytes = encodeUtf8(JSON.stringify(compact));
  const payload = bytesToBase64Url(jsonBytes);
  const checksum = computeCrc32Hex(payload);
  const code = `${PROGRESS_CODE_PREFIX}.${payload}.${checksum}`;
  if (code.length > MAX_PROGRESS_CODE_LENGTH) {
    throw new Error('This progress code is too large to encode safely.');
  }
  return code;
}

export function summarizeProgress(data) {
  const parts = [];

  if (data.savedProgress && Number.isInteger(data.savedProgress.level)) {
    parts.push(`Level ${data.savedProgress.level}`);
  } else if (data.highestLevel >= LEVELS.length) {
    parts.push(`All ${LEVELS.length} levels complete`);
  } else if (data.highestLevel > 0) {
    const nextAvailable = Math.min(data.highestLevel + 1, LEVELS.length);
    parts.push(`Highest Level: ${nextAvailable}`);
  }

  parts.push(`Best Score ${formatScore(data.highScore || 0)}`);

  const achievementCount = Array.isArray(data.achievements) ? data.achievements.length : 0;
  parts.push(`${achievementCount} ${achievementCount === 1 ? 'achievement' : 'achievements'}`);

  const leaderboardCount = Array.isArray(data.leaderboard) ? data.leaderboard.length : 0;
  if (leaderboardCount > 0) {
    parts.push(`${leaderboardCount} leaderboard ${leaderboardCount === 1 ? 'game' : 'games'}`);
  }

  // Medal count = unique levels with a saved best medal (bronze, silver, or gold).
  const medalCount = data.levelBests && typeof data.levelBests === 'object'
    ? Object.values(data.levelBests).filter((v) => v && typeof v === 'object' && v.medal).length
    : 0;
  if (medalCount > 0) {
    parts.push(`${medalCount} ${medalCount === 1 ? 'medal' : 'medals'}`);
  }

  return parts.join(', ');
}

export function parseProgressCode(rawInput) {
  if (typeof rawInput !== 'string') {
    return { ok: false, errorCode: 'empty', message: 'Paste a progress code first.' };
  }
  const normalized = rawInput.replace(/\s+/g, '');
  if (!normalized) {
    return { ok: false, errorCode: 'empty', message: 'Paste a progress code first.' };
  }
  if (normalized.length > MAX_PROGRESS_CODE_LENGTH) {
    return { ok: false, errorCode: 'too_large', message: 'This progress code is too large.' };
  }

  const match = normalized.match(CODE_PATTERN);
  if (!match) {
    return {
      ok: false,
      errorCode: 'bad_format',
      message: 'This does not look like a valid Musical Match Saga progress code.'
    };
  }

  const prefixVersion = Number(match[2]);
  if (!Number.isInteger(prefixVersion) || prefixVersion < 1) {
    return { ok: false, errorCode: 'bad_format', message: 'This progress code format is not valid.' };
  }
  if (prefixVersion > PROGRESS_CODE_VERSION) {
    return {
      ok: false,
      errorCode: 'unsupported_version',
      message: 'This code was made by a newer version of the game. Refresh the page and try again.'
    };
  }

  const payload = match[3];
  const checksum = match[4];
  if (computeCrc32Hex(payload) !== checksum) {
    return {
      ok: false,
      errorCode: 'checksum_mismatch',
      message: 'This code looks changed or incomplete. Please check that you copied the whole code.'
    };
  }

  const bytes = base64UrlToBytes(payload);
  if (!bytes) {
    return { ok: false, errorCode: 'bad_format', message: 'This progress code could not be decoded.' };
  }

  let jsonText;
  try {
    jsonText = decodeUtf8Strict(bytes);
  } catch {
    return { ok: false, errorCode: 'bad_format', message: 'This progress code contains invalid text encoding.' };
  }

  let envelope;
  try {
    envelope = JSON.parse(jsonText);
  } catch {
    return { ok: false, errorCode: 'invalid_json', message: 'This progress code is damaged and cannot be read.' };
  }

  if (!isPlainObject(envelope)) {
    return { ok: false, errorCode: 'invalid_data', message: 'This progress code structure is not valid.' };
  }
  if (!Number.isInteger(envelope.v) || envelope.v !== prefixVersion) {
    return { ok: false, errorCode: 'invalid_data', message: 'This progress code version does not match.' };
  }
  if (envelope.v > PROGRESS_CODE_VERSION) {
    return {
      ok: false,
      errorCode: 'unsupported_version',
      message: 'This code was made by a newer version of the game. Refresh the page and try again.'
    };
  }

  let candidateData;
  if (envelope.v === 1) {
    if (!hasOnlyKeys(envelope, ALLOWED_V1_ENVELOPE_KEYS)) {
      return { ok: false, errorCode: 'invalid_data', message: 'This progress code structure is not valid.' };
    }
    if (envelope.createdAt !== undefined &&
      (typeof envelope.createdAt !== 'number' || !Number.isFinite(envelope.createdAt) || envelope.createdAt < 0)) {
      return { ok: false, errorCode: 'invalid_data', message: 'This progress code timestamp is not valid.' };
    }
    candidateData = envelope.data;
  } else if (envelope.v === 2) {
    const decoded = decodeCompactPayload(envelope);
    if (!decoded.ok) {
      return { ok: false, errorCode: 'invalid_data', message: decoded.message };
    }
    candidateData = decoded.data;
  } else {
    return { ok: false, errorCode: 'unsupported_version', message: 'This progress code version is not supported.' };
  }

  const validated = validateProgressSnapshot(candidateData);
  if (!validated.ok) {
    return { ok: false, errorCode: 'invalid_data', message: validated.message };
  }

  return {
    ok: true,
    version: envelope.v,
    data: validated.data,
    summary: summarizeProgress(validated.data)
  };
}
