import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
const baseCss = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'base.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

function ruleBody(header, source = css) {
  const start = source.indexOf(header);
  if (start === -1) { throw new Error('Missing CSS rule: ' + header); }
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  if (open === -1 || close === -1) { throw new Error('Unclosed CSS rule: ' + header); }
  return source.slice(open + 1, close);
}

describe('home screen button styles (#325) and layout (#601)', () => {
  test('only Play or Continue is the filled primary action', () => {
    const main = ruleBody('#playBtn,\n#continueBtn {');
    expect(main).toMatch(/background:\s*linear-gradient/);
    expect(main).toMatch(/color:\s*#fff/);
    expect(main).not.toMatch(/border:/);

    const second = ruleBody('#howToPlayBtn,\n#zenBtn,\n#achievementsBtn,\n#leaderboardBtn {');
    expect(second).not.toMatch(/linear-gradient/);
    expect(css).not.toMatch(/#zenBtn\b[^{}]*\{[^}]*linear-gradient/);
    const restart = ruleBody('#restartGameBtn {');
    expect(restart).not.toMatch(/linear-gradient/);
  });

  test('second-level buttons are outlined like the modal Cancel buttons', () => {
    const second = ruleBody('#howToPlayBtn,\n#zenBtn,\n#achievementsBtn,\n#leaderboardBtn {');
    expect(second).toMatch(/background:\s*transparent/);
    expect(second).toMatch(/border:\s*2px solid var\(--color-primary\)/);
  });

  test('restart is a quiet text-style button', () => {
    const restart = ruleBody('#restartGameBtn {');
    expect(restart).toMatch(/background:\s*transparent/);
    expect(restart).toMatch(/border:\s*none/);
    expect(restart).not.toMatch(/box-shadow/);
  });

  test('puts home actions in one centered card with only Play or Continue filled', () => {
    expect(css).toMatch(/max-width:\s*560px/);
    expect(css).toMatch(/#playBtn,[\s\S]*?#continueBtn\s*\{[\s\S]*?linear-gradient/);
    expect(html).toContain('id="playBtn"');
    expect(html).toContain('id="continueBtn"');

    const soft = ruleBody('.home-active.container:not(.game-active) .home-soft-button {');
    expect(soft).toMatch(/border:\s*2px solid var\(--color-primary-line\)/);
    expect(soft).not.toMatch(/linear-gradient/);
  });

  test('uses a shared soft-button class and square action grid', () => {
    for (const id of ['zenBtn', 'howToPlayBtn', 'achievementsBtn', 'leaderboardBtn']) {
      expect(html).toMatch(new RegExp('id="' + id + '" class="home-soft-button"'));
    }
    expect(css).toMatch(/\.home-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
    expect(css).toMatch(/\.home-actions \.home-soft-button\s*\{[^}]*aspect-ratio:\s*1/);
  });

  test('restart stays a button and the description moves into How to Play', () => {
    expect(html).toMatch(/<button id="restartGameBtn" class="hidden">Start a new game<\/button>/);
    const dialogIndex = html.indexOf('id="howToPlayModal"');
    expect(html.slice(dialogIndex)).toContain('class="home-description"');
    expect(html.slice(0, dialogIndex)).not.toContain('class="home-description"');
    const restart = ruleBody('.home-active.container:not(.game-active) #restartGameBtn {');
    expect(restart).toMatch(/background:\s*transparent/);
    expect(restart).toMatch(/text-decoration:\s*underline/);
  });

  test('keeps stat pills and a visible focus ring', () => {
    expect(css).toMatch(/border-radius:\s*999px/);
    expect(css).toMatch(/#highestLevelDisplay\s*\{[^}]*background:\s*var\(--color-primary-soft\)/);
    const focus = ruleBody('.home-active.container:not(.game-active) button:focus-visible {');
    expect(focus).toMatch(/outline:\s*3px solid var\(--color-primary-dark\)/);
    expect(focus).toMatch(/outline-offset:\s*3px/);
  });

  test('shared button chrome does not paint every button with a gradient', () => {
    const shared = ruleBody('#playBtn,\n#howToPlayBtn,\n#zenBtn,\n#leaderboardBtn,\n#continueBtn,\n#restartGameBtn,\n#achievementsBtn {');
    expect(shared).not.toMatch(/linear-gradient/);
    expect(shared).not.toMatch(/background:/);
  });

  test('preserves achievements and toast styling', () => {
    for (const selector of ['#achievementToasts {', '.achievement-toast {', '.achievement-badge {', '.achievement-unlocked .achievement-status {', '.achievement-locked {']) {
      expect(css).toContain(selector);
    }
  });

  test('keeps the shared keyboard focus outline and consistent menu icon size', () => {
    expect(baseCss).toMatch(/button:focus-visible[\s\S]*outline:\s*3px solid var\(--color-primary\)/);
    const icons = ruleBody('#playBtn .menu-icon,\n#howToPlayBtn .menu-icon,\n#zenBtn .menu-icon,\n#leaderboardBtn .menu-icon,\n#restartGameBtn .menu-icon,\n#achievementsBtn .menu-icon {');
    expect(icons).toMatch(/font-size:\s*1\.3em/);
  });
  test('positions Leaderboard below the action grid', () => {
    const grid = html.match(/<div class="home-actions">([\s\S]*?)<\/div>\s*<button id="leaderboardBtn"/);
    expect(grid).not.toBeNull();
    expect(grid[1]).toContain('id="howToPlayBtn"');
    expect(grid[1]).toContain('id="achievementsBtn"');
    expect(grid[1]).not.toContain('leaderboardBtn');
    expect(ruleBody('.home-active.container:not(.game-active) #leaderboardBtn,')).toMatch(/flex-direction:\s*row/);
    expect(ruleBody('.home-active.container:not(.game-active) .home-soft-button {')).toMatch(/width:\s*100%/);
    expect(css).not.toContain('.home-actions .home-soft-button:last-child:nth-child(odd)');
    expect(css).toContain('grid-area: actions;');
    expect(css).toContain('"actions actions"');
    expect(css).toContain('"leaderboard leaderboard"');
    expect(css).not.toMatch(/#(?:howToPlayBtn|achievementsBtn)\s*\{\s*grid-area:/);

  });
});
