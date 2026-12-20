import fs from 'fs';
import path from 'path';

/**
 * Issue #326: on touch screens a tap also applies :hover, and the lift stays
 * until the player taps elsewhere. The button :hover rules therefore have to
 * live inside `@media (hover: hover)`, like `.cell:hover` in game.css, while
 * :active and :focus feedback stays outside the guard so tapping a button
 * still gives feedback on a phone or tablet.
 */

const stylesDir = path.resolve(__dirname, '..', 'styles');

function readCss(name) {
  return fs.readFileSync(path.join(stylesDir, name), 'utf8');
}

/**
 * Walks the stylesheet keeping a stack of the @media conditions around each
 * `{`, so we can ask "which media queries enclose position `index`?".
 */
function mediaQueriesEnclosing(css, index) {
  const enclosing = [];
  const stack = [];
  let head = '';
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '{') {
      const media = head.match(/@media\b([\s\S]*)$/);
      stack.push(media ? media[1].trim() : null);
      head = '';
    } else if (ch === '}') {
      stack.pop();
      head = '';
    } else {
      head += ch;
    }
    if (i === index) {
      for (let depth = stack.length - 1; depth >= 0; depth -= 1) {
        if (stack[depth] !== null) {
          enclosing.push(stack[depth]);
        }
      }
      return enclosing;
    }
  }
  return enclosing;
}

const isHoverGuarded = (conditions) =>
  conditions.some((condition) => condition.replace(/\s+/g, '').includes('hover:hover'));

/**
 * Result of scanning every occurrence of `selector:hover` in `css`:
 * `found` how many exist, `unguarded` the offsets of any that are not inside
 * a (hover: hover) media query.
 */
function scanHoverRule(css, selector) {
  const needle = `${selector}:hover`;
  const found = [];
  const unguarded = [];
  let position = css.indexOf(needle);
  while (position !== -1) {
    found.push(position);
    if (!isHoverGuarded(mediaQueriesEnclosing(css, position))) {
      unguarded.push(position);
    }
    position = css.indexOf(needle, position + 1);
  }
  return { found, unguarded };
}

/** Offsets where `selector:active` sits inside a (hover: hover) media query. */
function scanActiveRule(css, selector) {
  const needle = `${selector}:active`;
  const hidden = [];
  let position = css.indexOf(needle);
  while (position !== -1) {
    if (isHoverGuarded(mediaQueriesEnclosing(css, position))) {
      hidden.push(position);
    }
    position = css.indexOf(needle, position + 1);
  }
  return hidden;
}

const homeButtons = [
  '#playBtn',
  '#howToPlayBtn',
  '#zenBtn',
  '#leaderboardBtn',
  '#continueBtn',
  '#restartGameBtn',
  '.home-active.container:not(.game-active) .home-soft-button',
];
const modalMainButtons = [
  '#confirmHomeBtn', '#confirmNextLevelBtn', '#confirmRestartBtn',
  '#gameOverPlayAgainBtn', '#congratsPlayAgainBtn', '#otherTabUseThisBtn',
  '#keepGoingKeepBtn', '#zenSummaryContinueBtn',
];
const modalSecondButtons = [
  '#cancelHomeBtn', '#nextLevelHomeBtn', '#cancelRestartBtn',
  '#gameOverHomeBtn', '#congratsHomeBtn', '#otherTabGoHomeBtn',
  '#zenSummaryHomeBtn',
];

describe('button hover styles only apply on devices that can hover', () => {
  test('the Achievements close button is the first element in the dialog', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const achievements = html.match(/<div id="achievementsModal"[\s\S]*?<div class="modal-content">([\s\S]*?)<\/div>\s*<\/div>\s*<!-- LEADERBOARD MODAL -->/);

    expect(achievements).not.toBeNull();
    expect(achievements[1].trim().startsWith('<button id="closeAchievementsBtn"')).toBe(true);
  });

  test('home screen buttons lift on hover only when the device can hover', () => {
    const css = readCss('home.css');
    const missing = homeButtons.filter((s) => scanHoverRule(css, s).found.length === 0);
    const unguarded = homeButtons.filter((s) => scanHoverRule(css, s).unguarded.length > 0);
    expect(missing).toEqual([]);
    expect(unguarded).toEqual([]);
  });

  test('modal buttons lift on hover only when the device can hover', () => {
    const css = readCss('modals.css');
    const selectors = [...modalMainButtons, ...modalSecondButtons];
    const missing = selectors.filter((s) => scanHoverRule(css, s).found.length === 0);
    const unguarded = selectors.filter((s) => scanHoverRule(css, s).unguarded.length > 0);
    expect(missing).toEqual([]);
    expect(unguarded).toEqual([]);
  });

  test('the in-game Home button lifts on hover only when the device can hover', () => {
    const css = readCss('game.css');
    const scan = scanHoverRule(css, '.home-btn');
    expect(scan.found.length).toBeGreaterThan(0);
    expect(scan.unguarded).toEqual([]);
  });

  test('tapping still gives feedback: button :active rules stay outside the hover guard', () => {
    const home = readCss('home.css');
    const game = readCss('game.css');
    const hidden = homeButtons.filter((s) => scanActiveRule(home, s).length > 0);
    expect(hidden).toEqual([]);
    expect(scanActiveRule(game, '.home-btn')).toEqual([]);
  });
});
