import fs from 'fs';
import path from 'path';

// Issue #645: Windows high-contrast mode (forced-colors) removes
// gradient backgrounds, so dialogs need a solid background colour and
// the filled Play/Continue buttons need a visible border.

function read(relativePath) {
  return fs.readFileSync(path.resolve(__dirname, '..', relativePath), 'utf8').replace(/\r\n/g, '\n');
}

const modalsCss = read('styles/modals.css');
const homeCss = read('styles/home.css');
const gameCss = read('styles/game.css');
const accessibilityHtml = read('accessibility.html');

function ruleBody(css, header) {
  const start = css.indexOf(header);
  if (start === -1) {throw new Error('Missing rule: ' + header);}
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  if (open === -1 || close === -1) {throw new Error('Unclosed rule: ' + header);}
  return css.slice(open + 1, close);
}

function forcedColorsBlock(css) {
  const start = css.indexOf('@media (forced-colors: active)');
  if (start === -1) {throw new Error('Missing forced-colors block');}
  return css.slice(start);
}

describe('Windows high-contrast styles (#645)', () => {
  test('dialogs have a solid background colour, not only a gradient', () => {
    const headers = [
      '.modal-content {',
      '#howToPlayModal .modal-content {',
      '#achievementsModal .modal-content,\n#leaderboardModal .modal-content {',
      '#keepGoingModal .modal-content {',
    ];
    headers.forEach((header) => {
      const body = ruleBody(modalsCss, header);
      expect(body).toMatch(/background-color:\s*(#ffffff|var\(--color-surface\))/);
      expect(body.indexOf('background-color')).toBeGreaterThan(body.indexOf('linear-gradient'));
    });
  });

  test('dialogs and achievement toasts use system colours in forced-colors mode', () => {
    const forced = forcedColorsBlock(modalsCss);
    expect(forced).toMatch(/\.modal-content,[\s\S]*background:\s*Canvas;/);
    expect(forced).toMatch(/color:\s*CanvasText;/);
    expect(forced).toMatch(/\.achievement-toast\s*\{[^}]*border:\s*2px solid CanvasText;/);
  });

  test('Play and Continue get a border in forced-colors mode', () => {
    const forced = forcedColorsBlock(homeCss);
    expect(forced).toMatch(/#playBtn,\s*\n\s*#continueBtn,/);
    expect(forced).toMatch(/\.home-active\.container:not\(\.game-active\) #playBtn,\s*\n\s*\.home-active\.container:not\(\.game-active\) #continueBtn\s*\{[^}]*border:\s*2px solid ButtonText;/);
    expect(forced).toMatch(/\.save-failed-notice,[\s\S]*border:\s*2px solid CanvasText;/);
  });

  test('menu buttons get a border in forced-colors mode', () => {
    const forced = forcedColorsBlock(homeCss);
    expect(forced).toMatch(/\.home-menu-button,[^{}]*\{[^}]*border:\s*2px solid ButtonText;/);
  });

  test('Home and End session buttons keep an edge in forced-colors mode', () => {
    const forced = forcedColorsBlock(gameCss);
    expect(forced).toMatch(/\.home-btn,\s*\n\s*\.zen-end-btn\s*\{[^}]*border:\s*2px solid ButtonText;/);
  });

  test('Level timer dropdown keeps a visible border and native arrow in forced-colors mode', () => {
    const forced = forcedColorsBlock(homeCss);
    const select = ruleBody(forced, '.timer-setting select {');
    expect(select).toMatch(/appearance:\s*auto/);
    expect(select).toMatch(/background-image:\s*none/);
    expect(select).toMatch(/border:\s*2px solid ButtonText;/);
    expect(forced).toMatch(/\.home-active\.container:not\(\.game-active\) \.timer-setting select:focus-visible\s*\{[^}]*outline:\s*3px solid Highlight;/);
  });

  test('accessibility statement describes the high-contrast support', () => {
    expect(accessibilityHtml).toMatch(/Windows high-contrast mode/);
    expect(accessibilityHtml).not.toMatch(/hard to read in Windows high-contrast/);
  });
});
