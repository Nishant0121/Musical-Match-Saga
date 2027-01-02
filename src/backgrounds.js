// backgrounds.js - Medal-unlocked decorative board backgrounds (#808)

export const DEFAULT_BACKGROUND = 'plain';

export const BOARD_BACKGROUNDS = [
  {
    id: 'plain',
    label: 'Plain',
    className: '',
    requirement: null,
    requirementText: 'Always available'
  },
  {
    id: 'stave',
    label: 'Stave lines and notes',
    className: 'board-bg-stave',
    requirement: { type: 'silverOrGold', count: 5 },
    requirementText: 'Silver or gold on 5 levels'
  },
  {
    id: 'piano',
    label: 'Piano keys',
    className: 'board-bg-piano',
    requirement: { type: 'silverOrGold', count: 10 },
    requirementText: 'Silver or gold on 10 levels'
  },
  {
    id: 'stage',
    label: 'Concert stage',
    className: 'board-bg-stage',
    requirement: { type: 'gold', count: 10 },
    requirementText: 'Gold on 10 levels'
  }
];

const BACKGROUND_BY_ID = new Map(BOARD_BACKGROUNDS.map((bg) => [bg.id, bg]));

export const BACKGROUND_CLASS_NAMES = BOARD_BACKGROUNDS
  .map((bg) => bg.className)
  .filter(Boolean);

export function isBackgroundId(id) {
  return typeof id === 'string' && BACKGROUND_BY_ID.has(id);
}

// Counts medal progress straight from the saved per-level best medals so
// unlocks never drift out of step with a separate counter.
export function countMedalProgress(levelMedals = {}) {
  let silverOrGold = 0;
  let gold = 0;
  if (!levelMedals || typeof levelMedals !== 'object') {
    return { silverOrGold, gold };
  }
  for (const medal of Object.values(levelMedals)) {
    if (medal === 'gold') {
      silverOrGold += 1;
      gold += 1;
    } else if (medal === 'silver') {
      silverOrGold += 1;
    }
  }
  return { silverOrGold, gold };
}

export function isBackgroundUnlocked(id, levelMedals = {}) {
  const bg = BACKGROUND_BY_ID.get(id);
  if (!bg) { return false; }
  if (!bg.requirement) { return true; }
  const counts = countMedalProgress(levelMedals);
  return counts[bg.requirement.type] >= bg.requirement.count;
}

export function getBackgroundStatus(id, levelMedals = {}) {
  const bg = BACKGROUND_BY_ID.get(id);
  if (!bg) { return null; }
  const unlocked = isBackgroundUnlocked(id, levelMedals);
  if (!bg.requirement) {
    return { id: bg.id, label: bg.label, unlocked: true, progressText: bg.requirementText };
  }
  if (unlocked) {
    return { id: bg.id, label: bg.label, unlocked: true, progressText: 'Unlocked' };
  }
  const current = countMedalProgress(levelMedals)[bg.requirement.type];
  return {
    id: bg.id,
    label: bg.label,
    unlocked: false,
    progressText: `${bg.requirementText} (${current} so far)`
  };
}

// Missing, unknown, or locked choices always fall back to Plain.
export function resolveBackground(requestedId, levelMedals = {}) {
  if (!isBackgroundId(requestedId)) { return DEFAULT_BACKGROUND; }
  return isBackgroundUnlocked(requestedId, levelMedals) ? requestedId : DEFAULT_BACKGROUND;
}

export function getNewlyUnlockedBackgrounds(previousMedals = {}, nextMedals = {}) {
  return BOARD_BACKGROUNDS.filter(
    (bg) => bg.requirement !== null &&
      !isBackgroundUnlocked(bg.id, previousMedals) &&
      isBackgroundUnlocked(bg.id, nextMedals)
  );
}

export function formatUnlockedBackgroundNotice(unlockedList) {
  if (!Array.isArray(unlockedList) || unlockedList.length === 0) { return ''; }
  if (unlockedList.length === 1) {
    return `New background unlocked: ${unlockedList[0].label}! Choose it in Settings.`;
  }
  const names = unlockedList.map((bg) => bg.label).join(' and ');
  return `New backgrounds unlocked: ${names}! Choose one in Settings.`;
}

export function applyBoardBackground(container, backgroundId, { zen = false, levelMedals = {} } = {}) {
  if (!container?.classList) { return DEFAULT_BACKGROUND; }
  BACKGROUND_CLASS_NAMES.forEach((cls) => container.classList.remove(cls));
  if (zen) { return DEFAULT_BACKGROUND; }
  const resolved = resolveBackground(backgroundId, levelMedals);
  const bg = BACKGROUND_BY_ID.get(resolved);
  if (bg?.className) {
    container.classList.add(bg.className);
  }
  return resolved;
}
