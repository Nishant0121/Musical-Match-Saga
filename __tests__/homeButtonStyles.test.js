import fs from 'fs';
import path from 'path';

const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');

describe('home screen layout (#601)', () => {
  test('puts all menu actions in one card with only Play or Continue filled', () => {
    expect(css).toMatch(/max-width:\s*560px/);
    expect(css).toMatch(/#playBtn,[\s\S]*?#continueBtn\s*\{[\s\S]*?linear-gradient/);
    expect(html).toContain('id="playBtn"');
    expect(html).toContain('id="continueBtn"');
  });

  test('uses one shared soft-button class and a square action grid', () => {
    for (const id of ['zenBtn', 'howToPlayBtn', 'achievementsBtn', 'leaderboardBtn']) {
      expect(html).toMatch(new RegExp('id="' + id + '" class="home-soft-button"'));
    }
    expect(css).toMatch(/\.home-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
    expect(css).toMatch(/\.home-actions \.home-soft-button\s*\{[^}]*aspect-ratio:\s*1/);
    const soft = css.slice(css.lastIndexOf('.home-active.container:not(.game-active) .home-soft-button {'));
    expect(soft.split('}')[0]).not.toMatch(/linear-gradient/);
  });

  test('keeps restart confirmation trigger as a button and moves description into dialog', () => {
    expect(html).toMatch(/<button id="restartGameBtn" class="hidden">Start a new game<\/button>/);
    const dialogIndex = html.indexOf('id="howToPlayModal"');
    expect(html.slice(dialogIndex)).toContain('class="home-description"');
    expect(html.slice(0, dialogIndex)).not.toContain('class="home-description"');
  });

  test('adds stat pill and keyboard focus styles', () => {
    expect(css).toMatch(/border-radius:\s*999px/);
    expect(css).toMatch(/#highestLevelDisplay\s*\{[^}]*background:\s*var\(--color-primary-soft\)/);
    expect(css).toMatch(/button:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--color-primary-dark\)/);
  });
});
