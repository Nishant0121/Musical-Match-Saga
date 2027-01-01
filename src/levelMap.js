// levelMap.js - Bottom-to-top winding stave level map screen (#517, #72)
import { createMedalIcon, getMedalLabel, isMedal } from './medals.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const MAP_TRACK_WIDTH = 360;
export const MAP_STEP_HEIGHT = 96;
export const MAP_TOP_PADDING = 112;
export const MAP_BOTTOM_PADDING = 76;
export const MAP_STAVE_OFFSETS = [-16, -8, 0, 8, 16];

// Cycles through the six soft instrument tile colours (#496) for won levels.
export const MAP_TILE_CLASSES = [
  'level-map-tile-violin',
  'level-map-tile-piano',
  'level-map-tile-trumpet',
  'level-map-tile-drum',
  'level-map-tile-saxophone',
  'level-map-tile-musicalnote'
];

let activeWalkRaf = null;

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, String(value)));
  return el;
}

export function computeLevelMapProgress({ highestLevel = 0, savedProgress = null, totalLevels = 20 }) {
  const safeTotal = Math.max(1, totalLevels);
  const safeHighest = Number.isInteger(highestLevel) && highestLevel > 0
    ? Math.min(highestLevel, safeTotal)
    : 0;
  const savedLevel = savedProgress && Number.isInteger(savedProgress.level) &&
    savedProgress.level >= 1 && savedProgress.level <= safeTotal
    ? savedProgress.level
    : null;

  if (savedLevel !== null) {
    return {
      currentLevel: savedLevel,
      completedCount: Math.min(safeTotal, Math.max(safeHighest, savedLevel - 1)),
      allComplete: false,
      totalLevels: safeTotal
    };
  }

  if (safeHighest >= safeTotal) {
    return {
      currentLevel: safeTotal,
      completedCount: safeTotal,
      allComplete: true,
      totalLevels: safeTotal
    };
  }

  if (safeHighest > 0) {
    return {
      currentLevel: safeHighest + 1,
      completedCount: safeHighest,
      allComplete: false,
      totalLevels: safeTotal
    };
  }

  return {
    currentLevel: 1,
    completedCount: 0,
    allComplete: false,
    totalLevels: safeTotal
  };
}

export function formatLevelMapSummary({ currentLevel, completedCount, allComplete, totalLevels }) {
  if (allComplete) {
    return `All ${totalLevels} levels complete! You finished the musical adventure!`;
  }
  const levelWord = completedCount === 1 ? 'level' : 'levels';
  return `Level ${currentLevel} of ${totalLevels}. ${completedCount} ${levelWord} complete.`;
}

// Level 1 sits at the bottom and climbs up in a gentle side-to-side wave.
export function getLevelMapNodePosition(level, totalLevels, trackWidth = MAP_TRACK_WIDTH, stepHeight = MAP_STEP_HEIGHT) {
  const index = level - 1;
  const trackHeight = MAP_TOP_PADDING + (totalLevels - 1) * stepHeight + MAP_BOTTOM_PADDING;
  const centerX = trackWidth / 2;
  const amplitude = Math.min(96, trackWidth * 0.27);
  const wave = Math.sin(index * 0.95);
  return {
    x: Math.round((centerX + wave * amplitude) * 10) / 10,
    y: Math.round((trackHeight - MAP_BOTTOM_PADDING - index * stepHeight) * 10) / 10
  };
}

export function buildStavePath(points, yOffset = 0) {
  if (!points.length) { return ''; }
  let d = `M ${points[0].x} ${points[0].y + yOffset}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midY = (prev.y + curr.y) / 2;
    d += ` C ${prev.x} ${midY + yOffset}, ${curr.x} ${midY + yOffset}, ${curr.x} ${curr.y + yOffset}`;
  }
  return d;
}

function createPadlockIcon() {
  const svg = createSvgElement('svg', {
    class: 'level-map-lock',
    viewBox: '0 0 24 24',
    width: 14,
    height: 14,
    'aria-hidden': 'true',
    focusable: 'false'
  });
  svg.append(
    createSvgElement('path', {
      d: 'M7 11V8a5 5 0 0 1 10 0v3',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2.2,
      'stroke-linecap': 'round'
    }),
    createSvgElement('rect', {
      x: 5,
      y: 11,
      width: 14,
      height: 10,
      rx: 2.5,
      fill: 'currentColor'
    })
  );
  return svg;
}

// Purple eighth-note mascot with a cute smiling face and tiny feet (#624).
function createMascotSvg(allComplete) {
  const svg = createSvgElement('svg', {
    class: 'level-map-mascot-svg',
    viewBox: '0 0 56 64',
    width: 56,
    height: 64,
    'aria-hidden': 'true',
    focusable: 'false'
  });

  if (allComplete) {
    svg.append(
      createSvgElement('path', {
        d: 'M9 12l1.8 4.2L15 18l-4.2 1.8L9 24l-1.8-4.2L3 18l4.2-1.8z',
        fill: 'var(--color-fx-amber-bg)',
        stroke: 'var(--color-warning-border)',
        'stroke-width': 1.2
      }),
      createSvgElement('path', {
        d: 'M48 6l1.5 3.5L53 11l-3.5 1.5L48 16l-1.5-3.5L43 11l3.5-1.5z',
        fill: 'var(--color-fx-amber-bg)',
        stroke: 'var(--color-warning-border)',
        'stroke-width': 1.2
      })
    );
  }

  // Feet
  svg.append(
    createSvgElement('ellipse', {
      class: 'mascot-foot mascot-foot-left',
      cx: 21,
      cy: 56,
      rx: 5.5,
      ry: 3.4,
      fill: 'var(--color-primary-hover)',
      stroke: 'var(--color-on-primary)',
      'stroke-width': 1.6
    }),
    createSvgElement('ellipse', {
      class: 'mascot-foot mascot-foot-right',
      cx: 32,
      cy: 56,
      rx: 5.5,
      ry: 3.4,
      fill: 'var(--color-primary-hover)',
      stroke: 'var(--color-on-primary)',
      'stroke-width': 1.6
    }),
    // Stem and flag
    createSvgElement('path', {
      d: 'M34 39V10c5 1 11 4.5 12 11.5-1.8-2.6-6-4.5-12-5',
      fill: 'none',
      stroke: 'var(--color-primary)',
      'stroke-width': 5.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }),
    createSvgElement('path', {
      d: 'M34 10c6 1 11.5 4.8 12.5 11.5-3.2-2.6-7.6-4.2-12.5-4.4z',
      fill: 'var(--color-primary)'
    }),
    // Note head body with soft white outline for legibility on all themes
    createSvgElement('ellipse', {
      cx: 25,
      cy: 42,
      rx: 13.5,
      ry: 11.5,
      transform: 'rotate(-14 25 42)',
      fill: 'var(--color-primary)',
      stroke: 'var(--color-on-primary)',
      'stroke-width': 2.2
    }),
    // Eyes and smile
    createSvgElement('circle', { cx: 20.5, cy: 40, r: 2.1, fill: 'var(--color-on-primary)' }),
    createSvgElement('circle', { cx: 29, cy: 38.5, r: 2.1, fill: 'var(--color-on-primary)' }),
    createSvgElement('path', {
      d: 'M21 44.5c2 2.4 6 2.2 8.2-.7',
      fill: 'none',
      stroke: 'var(--color-on-primary)',
      'stroke-width': 2,
      'stroke-linecap': 'round'
    })
  );

  return svg;
}

function createBackgroundDecor(totalLevels, trackWidth, trackHeight) {
  const layer = createSvgElement('svg', {
    class: 'level-map-decor',
    viewBox: `0 0 ${trackWidth} ${trackHeight}`,
    width: trackWidth,
    height: trackHeight,
    'aria-hidden': 'true',
    focusable: 'false'
  });

  const glyphs = ['𝄞', '♪', '♫', '♩', '𝄞', '♪'];
  const count = Math.max(6, Math.ceil(totalLevels / 3));
  for (let i = 0; i < count; i++) {
    const leftSide = i % 2 === 0;
    const x = leftSide ? 24 : trackWidth - 26;
    const y = MAP_TOP_PADDING + ((trackHeight - MAP_TOP_PADDING - MAP_BOTTOM_PADDING) * (i / Math.max(1, count - 1)));
    const text = createSvgElement('text', {
      x: Math.round(x),
      y: Math.round(y),
      'text-anchor': 'middle',
      class: 'level-map-decor-glyph'
    });
    text.textContent = glyphs[i % glyphs.length];
    layer.appendChild(text);
  }
  return layer;
}

function createStaveSvg(points, trackWidth, trackHeight) {
  const svg = createSvgElement('svg', {
    class: 'level-map-stave',
    viewBox: `0 0 ${trackWidth} ${trackHeight}`,
    width: trackWidth,
    height: trackHeight,
    'aria-hidden': 'true',
    focusable: 'false'
  });

  MAP_STAVE_OFFSETS.forEach((offset) => {
    svg.appendChild(createSvgElement('path', {
      class: offset === 0 ? 'level-map-stave-line level-map-stave-center' : 'level-map-stave-line',
      d: buildStavePath(points, offset),
      fill: 'none'
    }));
  });

  return svg;
}

function positionElementPercent(el, point, trackWidth, trackHeight) {
  el.style.left = `${(point.x / trackWidth) * 100}%`;
  el.style.top = `${(point.y / trackHeight) * 100}%`;
}

export function cancelMascotWalk() {
  if (activeWalkRaf !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(activeWalkRaf);
    activeWalkRaf = null;
  }
}

export function animateMascotWalk({ mascot, points, fromLevel, toLevel, trackWidth, trackHeight, reducedMotion }) {
  cancelMascotWalk();
  if (!mascot || !points.length) { return; }

  const targetPoint = points[toLevel - 1] || points[0];
  const shouldWalk = !reducedMotion &&
    Number.isInteger(fromLevel) &&
    fromLevel >= 1 &&
    fromLevel < toLevel &&
    fromLevel <= points.length &&
    typeof requestAnimationFrame === 'function';

  if (!shouldWalk) {
    mascot.classList.remove('is-walking');
    positionElementPercent(mascot, targetPoint, trackWidth, trackHeight);
    return;
  }

  const startIndex = fromLevel - 1;
  const endIndex = toLevel - 1;
  const segmentCount = endIndex - startIndex;
  const durationMs = Math.min(1200, Math.max(420, segmentCount * 280));
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  positionElementPercent(mascot, points[startIndex], trackWidth, trackHeight);
  mascot.classList.add('is-walking');

  const step = (now) => {
    const elapsed = Math.max(0, (now || Date.now()) - startTime);
    const rawT = Math.min(1, elapsed / durationMs);
    const eased = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

    const scaled = eased * segmentCount;
    const segIdx = Math.min(segmentCount - 1, Math.floor(scaled));
    const localT = scaled - segIdx;
    const a = points[startIndex + segIdx];
    const b = points[startIndex + segIdx + 1];

    const point = {
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT
    };
    positionElementPercent(mascot, point, trackWidth, trackHeight);

    if (rawT < 1) {
      activeWalkRaf = requestAnimationFrame(step);
    } else {
      mascot.classList.remove('is-walking');
      activeWalkRaf = null;
    }
  };

  activeWalkRaf = requestAnimationFrame(step);
}

// The scroll is instant, so it also runs when reduced motion is on.
export function scrollToCurrentLevel(viewport, currentNode) {
  if (!viewport || !currentNode) { return; }
  if (typeof currentNode.scrollIntoView === 'function') {
    currentNode.scrollIntoView({ block: 'center', behavior: 'auto' });
  }
}

export function renderLevelMap(
  { track, list, summary, viewport },
  progress,
  { previousLevel = null, reducedMotion = false, levelMedals = {}, onSelectCurrent = null, onReplayLevel = null } = {}
) {
  if (!track || !list) { return null; }

  const { currentLevel, completedCount, allComplete, totalLevels } = progress;
  const trackWidth = MAP_TRACK_WIDTH;
  const trackHeight = MAP_TOP_PADDING + (totalLevels - 1) * MAP_STEP_HEIGHT + MAP_BOTTOM_PADDING;

  if (summary) {
    summary.textContent = formatLevelMapSummary(progress);
  }

  track.style.height = `${trackHeight}px`;
  track.querySelectorAll('.level-map-decor, .level-map-stave, .level-map-mascot').forEach((el) => el.remove());

  const points = [];
  for (let level = 1; level <= totalLevels; level++) {
    points.push(getLevelMapNodePosition(level, totalLevels, trackWidth, MAP_STEP_HEIGHT));
  }

  track.insertBefore(createStaveSvg(points, trackWidth, trackHeight), list);
  track.insertBefore(createBackgroundDecor(totalLevels, trackWidth, trackHeight), list);

  // Build nodes in ascending level order (1 first in the DOM) so screen readers
  // read the progression from level 1 upward while visual layout climbs bottom to top.
  list.replaceChildren();
  let currentNode = null;

  for (let level = 1; level <= totalLevels; level++) {
    const isCurrent = level === currentLevel;
    const isWon = allComplete || level <= completedCount;
    const state = isCurrent ? 'current' : isWon ? 'won' : 'locked';

    const li = document.createElement('li');
    li.className = `level-map-node level-map-node--${state}`;
    li.dataset.level = String(level);
    li.dataset.state = state;
    if (isCurrent) {
      li.setAttribute('aria-current', 'step');
      if (allComplete) {
        li.dataset.celebrating = 'true';
      }
      currentNode = li;
    }
    positionElementPercent(li, points[level - 1], trackWidth, trackHeight);

    // Replayable won circles become buttons (#72); when all levels are won,
    // even the final celebration circle replays safely without resetting progress.
    const canReplay = isWon && typeof onReplayLevel === 'function' && (!isCurrent || allComplete);
    const canPlayCurrent = isCurrent && !allComplete && typeof onSelectCurrent === 'function';
    const isInteractive = canReplay || canPlayCurrent;
    const medal = isWon && isMedal(levelMedals[level]) ? levelMedals[level] : null;
    const medalLabel = medal ? getMedalLabel(medal) : '';

    const circle = document.createElement(isInteractive ? 'button' : 'div');
    circle.className = 'level-map-circle';
    if (isInteractive) {
      circle.type = 'button';
      circle.classList.add('level-map-circle--interactive');
      if (canReplay) {
        circle.classList.add('level-map-circle--replay');
        const replayLabel = medal
          ? `Level ${level}, ${medalLabel.toLowerCase()} medal, replay`
          : `Level ${level}, complete, replay`;
        circle.setAttribute('aria-label', replayLabel);
        circle.addEventListener('click', () => onReplayLevel(level));
      } else {
        circle.setAttribute(
          'aria-label',
          isWon
            ? `Level ${level}, current level, previously complete. Play level ${level}`
            : `Level ${level}, current level. Play level ${level}`
        );
        circle.addEventListener('click', () => onSelectCurrent(level));
      }
    }
    if (isWon) {
      circle.classList.add(MAP_TILE_CLASSES[(level - 1) % MAP_TILE_CLASSES.length]);
    }

    const number = document.createElement('span');
    number.className = 'level-map-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = String(level);
    circle.appendChild(number);

    if (state === 'locked') {
      circle.appendChild(createPadlockIcon());
    }

    li.appendChild(circle);

    if (!isInteractive) {
      const srLabel = document.createElement('span');
      srLabel.className = 'sr-only';
      if (isCurrent && allComplete) {
        srLabel.textContent = medal
          ? `Level ${level}, ${medalLabel.toLowerCase()} medal, all levels complete`
          : `Level ${level}, complete, all levels complete`;
      } else if (isCurrent) {
        srLabel.textContent = `Level ${level}, current level`;
      } else if (isWon) {
        srLabel.textContent = medal
          ? `Level ${level}, ${medalLabel.toLowerCase()} medal, complete`
          : `Level ${level}, complete`;
      } else {
        srLabel.textContent = `Level ${level}, locked`;
      }
      li.appendChild(srLabel);
    }

    // Best medal badge beneath each won level (#72); stays empty for levels without a medal.
    const medalSlot = document.createElement('div');
    medalSlot.className = 'level-map-medal-slot';
    medalSlot.setAttribute('aria-hidden', 'true');
    if (medal) {
      const badge = document.createElement('span');
      badge.className = `level-map-medal level-map-medal--${medal}`;
      const icon = createMedalIcon(medal, 14);
      if (icon) { badge.appendChild(icon); }
      const word = document.createElement('span');
      word.className = 'level-map-medal-word';
      word.textContent = medalLabel;
      badge.appendChild(word);
      medalSlot.appendChild(badge);
    }

    li.appendChild(medalSlot);
    list.appendChild(li);
  }

  const mascot = document.createElement('div');
  mascot.className = 'level-map-mascot';
  if (allComplete) {
    mascot.classList.add('level-map-mascot--celebrating');
  }
  mascot.setAttribute('aria-hidden', 'true');
  mascot.appendChild(createMascotSvg(allComplete));
  track.appendChild(mascot);

  animateMascotWalk({
    mascot,
    points,
    fromLevel: previousLevel,
    toLevel: currentLevel,
    trackWidth,
    trackHeight,
    reducedMotion
  });

  scrollToCurrentLevel(viewport, currentNode);

  // Arrow keys move focus between interactive level buttons on the map (#72).
  if (!list.dataset.arrowNavBound) {
    list.dataset.arrowNavBound = 'true';
    list.addEventListener('keydown', (event) => {
      if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) { return; }
      const buttons = Array.from(list.querySelectorAll('button'));
      const currentIdx = buttons.indexOf(document.activeElement);
      if (currentIdx === -1 || buttons.length < 2) { return; }
      const step = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (currentIdx + step + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[nextIdx].focus();
    });
  }

  return { currentNode, mascot, points };
}
