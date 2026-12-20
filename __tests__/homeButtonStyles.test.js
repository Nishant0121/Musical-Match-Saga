import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
const baseCss = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'base.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

function lastRuleBody(selector, source = css) {
  const start = source.lastIndexOf(selector);
  if (start === -1) { throw new Error('Missing CSS selector: ' + selector); }
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  if (open === -1 || close === -1) { throw new Error('Unclosed CSS rule: ' + selector); }
  return source.slice(open + 1, close);
}

describe('home screen button styles (#325) and layout (#601)', () => {
  test('only Play or Continue is the filled primary action', () => {
    const main = lastRuleBody('#playBtn,\n#continueBtn {');
    expect(main).toMatch(/background:\s*linear-gradient/);
    expect(main).toMatch(/color:\s*#fff/);
    expect(main).not.toMatch(/border:/);
    expect(css).not.toMatch(/#zenBtn\b[^{}]*\{[^}]*linear-gradient/);
  });

  test('puts the home actions in one centered card and keeps soft buttons outlined', () => {
    expect(css).toMatch(/max-width:\s*560px/);
    expect(css).toMatch(/#playBtn,[\s\S]*?#continueBtn\s*\{[\s\S]*?linear-gradient/);
    expect(html).toContain('id="playBtn"');
    expect(html).toContain('id="continueBtn"');

    const soft = lastRuleBody('.home-active.container:not(.game-active) .home-soft-button {');
    expect(soft).toMatch(/border:\s*2px solid var\(--color-primary-line\)/);
    expect(soft).not.toMatch(/linear-gradient/);
  });

  test('uses one shared soft-button class and a square action grid', () => {
    for (const id of ['zenBtn', 'howToPlayBtn', 'achievementsBtn', 'leaderboardBtn']) {
      expect(html).toMatch(new RegExp('id="' + id + '" class="home-soft-button"'));
    }
    expect(css).toMatch(/\.home-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
    expect(css).toMatch(/\.home-actions \.home-soft-button\s*\{[^}]*aspect-ratio:\s*1/);
  });

  test('keeps restart as a button and moves its description into How to Play', () => {
    expect(html).toMatch(/<button id="restartGameBtn" class="hidden">Start a new game<\/button>/);
    const dialogIndex = html.indexOf('id="howToPlayModal"');
    expect(html.slice(dialogIndex)).toContain('class="home-description"');
    expect(html.slice(0, dialogIndex)).not.toContain('class="home-description"');
    const restart = lastRuleBody('.home-active.container:not(.game-active) #restartGameBtn {');
    expect(restart).toMatch(/background:\s*transparent/);
    expect(restart).toMatch(/text-decoration:\s*underline/);
  });

  test('uses stat pills and a visible focus ring', () => {
    expect(css).toMatch(/border-radius:\s*999px/);
    expect(css).toMatch(/#highestLevelDisplay\s*\{[^}]*background:\s*var\(--color-primary-soft\)/);
    const focus = lastRuleBody('.home-active.container:not(.game-active) button:focus-visible {');
    expect(focus).toMatch(/outline:\s*3px solid var\(--color-primary-dark\)/);
    expect(focus).toMatch(/outline-offset:\s*3px/);
  });

  test('the shared button chrome does not paint every button with a gradient', () => {
    const shared = lastRuleBody('#playBtn,\n#howToPlayBtn,\n#zenBtn,\n#leaderboardBtn,\n#continueBtn,\n#restartGameBtn,\n#achievementsBtn {');
    expect(shared).not.toMatch(/linear-gradient/);
    expect(shared).not.toMatch(/background:/);
  });

  test('keeps the shared global keyboard focus outline', () => {
    expect(baseCss).toMatch(/button:focus-visible[\s\S]*outline:\s*3px solid var\(--color-primary\)/);
  });

  test('keeps Zen and Achievements icons sized consistently', () => {
    const icons = lastRuleBody('#playBtn .menu-icon,\n#howToPlayBtn .menu-icon,\n#zenBtn .menu-icon,\n#leaderboardBtn .menu-icon,\n#restartGameBtn .menu-icon,\n#achievementsBtn .menu-icon {');
    expect(icons).toMatch(/font-size:\s*1\.3em/);
  });
});
