
// Centralised constants for the game
export const BOARD_SIZE = 7;
export const SYMBOLS = ['🎵', '🎹', '🎻', '🎷', '🎺', '🥁'];
export const INITIAL_LIVES = 5;
export const KEEP_GOING_MOVES = 5;
export const MOVE_BONUS = 20; // points per move left when a level is won
export const TIME_BONUS = 2; // points per second left when a level is won

// Timer choices for players who need more time (WCAG 2.2.1).
// factor multiplies each level's timer; 'off' has no timer at all.
export const TIMER_MODES = {
  normal: { factor: 1, label: 'Normal' },
  extra: { factor: 2, label: 'Extra time (x2)' },
  off: { factor: 0, label: 'No timer' }
};
export const DEFAULT_TIMER_MODE = 'normal';

// Generosity ranking of the timer settings, most generous last. A finished
// game is recorded with the most generous setting used during its run.
export const TIMER_MODE_GENEROSITY = { normal: 0, extra: 1, off: 2 };

export const SYMBOL_TO_CLASS = {
  '🎻': 'cell-violin',
  '🎹': 'cell-piano',
  '🎺': 'cell-trumpet',
  '🥁': 'cell-drum',
  '🎷': 'cell-saxophone',
  '🎵': 'cell-musicalnote'
};


export const SYMBOL_TO_NAME = {
  '🎻': 'Violin',
  '🎹': 'Piano',
  '🎺': 'Trumpet',
  '🥁': 'Drum',
  '🎷': 'Saxophone',
  '🎵': 'Musical Note'
};

export const SPECIAL_TYPES = {
  ROW_CLEAR: 'row-clear',
  COL_CLEAR: 'col-clear',
  COLOR_BOMB: 'color-bomb'
};

export const COMBO_CLEARS = {
  BOARD: 'board-clear',
  CROSS: 'cross-clear'
};

export const SPECIAL_TO_CLASS = {
  [SPECIAL_TYPES.ROW_CLEAR]: 'cell-special-row-clear',
  [SPECIAL_TYPES.COL_CLEAR]: 'cell-special-col-clear',
  [SPECIAL_TYPES.COLOR_BOMB]: 'cell-special-color-bomb'
};

export const SPECIAL_TO_LABEL = {
  [SPECIAL_TYPES.ROW_CLEAR]: 'row line clear',
  [SPECIAL_TYPES.COL_CLEAR]: 'column line clear',
  [SPECIAL_TYPES.COLOR_BOMB]: 'clear all'
};

export const SPECIAL_BONUS = {
  [SPECIAL_TYPES.ROW_CLEAR]: 30,
  [SPECIAL_TYPES.COL_CLEAR]: 30,
  [SPECIAL_TYPES.COLOR_BOMB]: 50
};

export const SPECIAL_TILE_BONUS = 10;

// Animation durations (ms), kept in step with styles/game.css
export const SWAP_DURATION_MS = 180;
export const MATCH_CLEAR_DURATION_MS = 200;
export const TILE_DROP_DURATION_MS = 240;
export const SPECIAL_LINE_FX_DURATION_MS = 220;
export const SPECIAL_BOMB_FX_DURATION_MS = 280;
export const SPECIAL_SPAWN_DURATION_MS = 240;
export const SHUFFLE_MESSAGE_DURATION_MS = 1500;
