
// Centralised constants for the game
export const BOARD_SIZE = 7;
export const SYMBOLS = ['🎵', '🎹', '🎻', '🎷', '🎺', '🥁'];
export const INITIAL_LIVES = 5;
export const KEEP_GOING_MOVES = 5;
export const MOVE_BONUS = 20; // points per move left when a level is won
export const TIME_BONUS = 2; // points per second left when a level is won

// Level medals earned by moves left (#72).
export const MEDAL_RANK = {
  bronze: 1,
  silver: 2,
  gold: 3
};
export const MEDAL_LABELS = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold'
};

// Timer choices for players who need more time (WCAG 2.2.1).
// factor multiplies each level's timer; 'off' has no timer at all.
export const TIMER_MODES = {
  normal: { factor: 1, label: 'Normal' },
  extra: { factor: 2, label: 'Extra time (x2)' },
  off: { factor: 0, label: 'No timer' }
};
export const DEFAULT_TIMER_MODE = 'normal';

// Theme choices (#85). 'system' follows prefers-color-scheme and
// prefers-contrast automatically.
export const THEMES = {
  system: { label: 'System' },
  light: { label: 'Light' },
  dark: { label: 'Dark' },
  'high-contrast': { label: 'High contrast' }
};
export const DEFAULT_THEME = 'system';

// Text size choices (#629).
export const TEXT_SIZES = {
  normal: { label: 'Normal' },
  large: { label: 'Large' }
};
export const DEFAULT_TEXT_SIZE = 'normal';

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

export const SYMBOL_TO_ICON = {
  '🎻': 'images/instruments/violin.svg',
  '🎹': 'images/instruments/piano.svg',
  '🎺': 'images/instruments/trumpet.svg',
  '🥁': 'images/instruments/drum.svg',
  '🎷': 'images/instruments/saxophone.svg',
  '🎵': 'images/instruments/musicalnote.svg'
};

export const UI_EMOJI_TO_ICON = {
  ...SYMBOL_TO_ICON,
  '🎶': 'images/icons/notes.svg',
  '🎮': 'images/icons/gamepad.svg',
  '▶️': 'images/icons/play.svg',
  '🧘': 'images/icons/zen.svg',
  '📖': 'images/icons/book.svg',
  '🏅': 'images/icons/medal.svg',
  '🏆': 'images/icons/trophy.svg',
  '✨': 'images/icons/sparkles.svg',
  '❤️': 'images/icons/heart.svg',
  '🏠': 'images/icons/home.svg',
  '📱': 'images/icons/phone.svg',
  '🎯': 'images/icons/target.svg',
  '⏱️': 'images/icons/timer.svg',
  '🎼': 'images/icons/score.svg',
  '⚡': 'images/icons/bolt.svg',
  '💡': 'images/icons/bulb.svg',
  '👆': 'images/icons/point.svg',
  '🖐️': 'images/icons/hand.svg',
  '🔗': 'images/icons/chain.svg',
  '💪': 'images/icons/strength.svg',
  '🎉': 'images/icons/party.svg',
  '⭐': 'images/icons/star.svg'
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

// Zen mode score milestones, highest first. After the last one, every 10,000
// points is a milestone too.
export const ZEN_MILESTONES = [
  { points: 10000, words: 'wonderful playing' },
  { points: 5000, words: "you're in the flow" },
  { points: 2500, words: 'nice and steady' },
  { points: 1000, words: 'lovely playing' }
];
export const ZEN_MILESTONE_STEP = 10000;
// How long the milestone message stays under the top bar.
export const ZEN_MILESTONE_DURATION_MS = 2000;

// Animation durations (ms), kept in step with styles/game.css
export const SWAP_DURATION_MS = 180;
export const MATCH_CLEAR_DURATION_MS = 200;
export const TILE_DROP_DURATION_MS = 240;
export const SPECIAL_LINE_FX_DURATION_MS = 220;
export const SPECIAL_BOMB_FX_DURATION_MS = 280;
export const SPECIAL_SPAWN_DURATION_MS = 240;
export const SHUFFLE_MESSAGE_DURATION_MS = 1500;
export const LEVEL_TILE_DROP_DURATION_MS = 260;
export const LEVEL_TILE_ROW_DELAY_MS = 40;
export const COMBO_WORD_DURATION_MS = 1000;
// How long the board stays in view before a result dialog opens: a wave
// across the columns on a win, a calm pause on a loss, and a shorter still
// pause instead of the wave with reduce motion. A tap, click or key press
// skips the wait, but not in the first moments, so the winning tap cannot
// skip it by accident.
export const WIN_WAVE_DURATION_MS = 1500;
export const WIN_WAVE_COLUMN_DELAY_MS = 120;
export const LEVEL_LOSE_PAUSE_MS = 800;
export const REDUCED_MOTION_RESULT_PAUSE_MS = 500;
export const RESULT_SKIP_GRACE_MS = 300;
// How long a player can stay idle during a level before a valid swap is highlighted.
export const HINT_IDLE_DELAY_MS = 5000;
