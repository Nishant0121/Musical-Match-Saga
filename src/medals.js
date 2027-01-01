// medals.js - Medal calculation, labels, hints and SVG icons (#72)

import { MEDAL_RANK, MEDAL_LABELS } from './constants.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function isMedal(value) {
  return Object.prototype.hasOwnProperty.call(MEDAL_RANK, value);
}

export function createEmptyMedals() {
  return { gold: 0, silver: 0, bronze: 0 };
}

export function cleanMedalCounts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const counts = {};
  for (const key of ['gold', 'silver', 'bronze']) {
    if (!Number.isInteger(value[key]) || value[key] < 0) {
      return null;
    }
    counts[key] = value[key];
  }
  return counts;
}

export function pickBetterMedal(a, b) {
  const rankA = isMedal(a) ? MEDAL_RANK[a] : 0;
  const rankB = isMedal(b) ? MEDAL_RANK[b] : 0;
  if (rankA === 0 && rankB === 0) { return null; }
  return rankA >= rankB ? a : b;
}

// Calculates the medal earned for winning a level:
//   - Gold:   >= 50% of base level moves left
//   - Silver: >= 25% of base level moves left
//   - Bronze: any win (including wins using Keep Going's extra moves)
export function calculateMedal(totalMoves, movesLeft, { keepGoingUsed = false } = {}) {
  if (keepGoingUsed === true) { return 'bronze'; }
  const safeTotal = Number(totalMoves);
  const safeLeft = Math.max(0, Number(movesLeft) || 0);
  if (!Number.isFinite(safeTotal) || safeTotal <= 0) { return 'bronze'; }
  if (safeLeft * 2 >= safeTotal) { return 'gold'; }
  if (safeLeft * 4 >= safeTotal) { return 'silver'; }
  return 'bronze';
}

export function getMedalLabel(medal) {
  return isMedal(medal) ? MEDAL_LABELS[medal] : '';
}

// Returns one short line describing how many more moves were needed for the
// next medal, or null for gold / after using Keep Going.
export function getNextMedalHint(medal, totalMoves, movesLeft, { keepGoingUsed = false } = {}) {
  if (keepGoingUsed === true || medal === 'gold') { return null; }
  const safeTotal = Number(totalMoves);
  const safeLeft = Math.max(0, Number(movesLeft) || 0);
  if (!Number.isFinite(safeTotal) || safeTotal <= 0) { return null; }

  const targetMoves = medal === 'silver'
    ? Math.ceil(safeTotal / 2)
    : Math.ceil(safeTotal / 4);
  const targetName = medal === 'silver' ? 'gold' : 'silver';
  const needed = Math.max(1, targetMoves - safeLeft);
  return `${needed} more ${needed === 1 ? 'move' : 'moves'} left for ${targetName}`;
}

// Formats a leaderboard entry's medal counts (e.g. "3 gold, 5 silver, 2 bronze").
// Returns '' for legacy entries without medal counts or when all counts are 0.
export function formatLeaderboardMedals(medals) {
  const cleaned = cleanMedalCounts(medals);
  if (!cleaned) { return ''; }
  const parts = [];
  for (const key of ['gold', 'silver', 'bronze']) {
    if (cleaned[key] > 0) {
      parts.push(`${cleaned[key]} ${key}`);
    }
  }
  return parts.join(', ');
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  return el;
}

// Flat decorative medal SVG (circle + ribbon, intentionally NOT a star because
// stars represent clear-all pieces on the board).
export function createMedalIcon(medal, size = 16) {
  if (!isMedal(medal)) { return null; }
  const svg = createSvgEl('svg', {
    class: `medal-icon medal-icon--${medal}`,
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    'aria-hidden': 'true',
    focusable: 'false'
  });

  const fillVar = `var(--color-medal-${medal})`;
  const bgVar = `var(--color-medal-${medal}-bg)`;

  svg.append(
    createSvgEl('path', {
      d: 'M8 2h3.2L12 8.5 9.2 8.5z',
      fill: 'var(--color-primary)'
    }),
    createSvgEl('path', {
      d: 'M16 2h-3.2L12 8.5l2.8 0z',
      fill: 'var(--color-primary-bright)'
    }),
    createSvgEl('circle', {
      cx: 12,
      cy: 14.5,
      r: 7,
      fill: bgVar,
      stroke: fillVar,
      'stroke-width': 2.2
    }),
    createSvgEl('circle', {
      cx: 12,
      cy: 14.5,
      r: 3.4,
      fill: fillVar
    })
  );

  return svg;
}
