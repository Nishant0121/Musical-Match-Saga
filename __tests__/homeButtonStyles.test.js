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
  test('only Play or Continue has a gradient background', () => {
    const main = ruleBody('#playBtn,\n#continueBtn {');
    expect(main).toMatch(/background:\s*linear-gradient/);
    expect(main).toMatch(/color:\s*var\(--color-on-primary\)/);
    expect(main).toMatch(/border:\s*none/);

    expect(ruleBody('\n.home-menu-button {')).not.toMatch(/linear-gradient/);
    const restart = ruleBody('\n#restartGameBtn {');
    expect(restart).not.toMatch(/linear-gradient/);
  });

  test('the other six buttons share one solid purple look', () => {
    for (const id of ['zenBtn', 'howToPlayBtn', 'achievementsBtn', 'leaderboardBtn', 'levelMapBtn']) {
      expect(html).toContain(`id="${id}" class="home-menu-button"`);
    }
    expect(html).toContain('id="restartGameBtn" class="home-menu-button hidden"');
    const shared = ruleBody('\n.home-menu-button {');
    expect(shared).toMatch(/background:\s*var\(--color-primary\)/);
    expect(shared).toMatch(/color:\s*var\(--color-on-primary\)/);
    expect(shared).toMatch(/border:\s*none/);
    expect(shared).toMatch(/border-radius:\s*16px/);
    expect(shared).toMatch(/font-size:\s*1rem/);
    expect(shared).toMatch(/min-height:\s*3\.25rem/);
    expect(shared).toMatch(/box-shadow:\s*0 3px 10px rgba\(var\(--color-primary-dark-rgb\), 0\.25\)/);
    expect(ruleBody('\n  .home-menu-button:hover {')).toMatch(/background:\s*var\(--color-primary-hover\)/);
    // An id rule would beat the shared one and give a button its own look
    expect(css).not.toMatch(/#(?:zenBtn|howToPlayBtn|achievementsBtn|leaderboardBtn|levelMapBtn)\b[^{}]*\{[^}]*(?:background|color|padding|font-size|max-width):/);
    expect(css).not.toMatch(/#restartGameBtn\b[^{}]*\{[^}]*(?:background|color|border(?:-radius)?|box-shadow|font-size|max-width|text-decoration|width):/);
  });

  test('New Game is slightly shorter and set apart at the bottom of the menu', () => {
    const restart = ruleBody('\n#restartGameBtn {');
    expect(restart).toMatch(/min-height:\s*44px/);
    expect(restart).toMatch(/margin-top:\s*\d+px/);
    expect(restart).not.toMatch(/background:/);
    expect(restart).not.toMatch(/border:/);
    expect(restart).not.toMatch(/box-shadow/);
    expect(restart).not.toMatch(/text-decoration:/);
    const forcedColors = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(forcedColors).toMatch(/\.home-menu-button,[\s\S]*?border:\s*2px solid ButtonText/);
  });

  test('puts home actions in one centred column on the lilac, with no white card (#655)', () => {
    expect(css).not.toMatch(/max-width:\s*560px/);
    expect(css).not.toMatch(/0 8px 28px/);
    expect(css).toMatch(/#playBtn,[\s\S]*?#continueBtn\s*\{[\s\S]*?linear-gradient/);
    expect(html).toContain('id="playBtn"');
    expect(html).toContain('id="continueBtn"');

    const homeLayout = css.slice(css.indexOf('/* Home layout'));
    const column = homeLayout.match(/\.home-active\.container:not\(\.game-active\) \{([^}]*)\}/)[1];
    expect(column).toMatch(/max-width:\s*480px/);
    expect(column).toMatch(/margin:\s*0 auto/);
    expect(column).toMatch(/background:\s*transparent/);
    expect(column).toMatch(/border-radius:\s*0/);
    expect(column).toMatch(/box-shadow:\s*none/);
    expect(column).not.toMatch(/background:\s*#fff/);

    // The lilac gradient fills the window from body and cannot repeat
    // with a seam when the page scrolls (#583).
    expect(homeLayout).toMatch(/body:has\(\.home-active\.container:not\(\.game-active\)\) \{[^}]*background:\s*var\(--color-bg\)/);
    expect(homeLayout).toMatch(/background-repeat:\s*no-repeat/);
    expect(homeLayout).toMatch(/background-color:\s*var\(--color-line\)/);
    expect(homeLayout).toMatch(/html\.game-page:has\(\.home-active\.container:not\(\.game-active\)\) \{[^}]*height:\s*auto;[^}]*min-height:\s*100%/);
  });

  test('How to Play and Achievements share a full-width row that can wrap', () => {
    const actions = ruleBody('\n.home-actions {');
    expect(actions).toMatch(/display:\s*flex/);
    expect(actions).toMatch(/flex-wrap:\s*wrap/);
    expect(actions).toMatch(/gap:\s*10px/);
    expect(actions).toMatch(/width:\s*100%/);
    const button = ruleBody('.home-actions .home-menu-button {');
    expect(button).toMatch(/flex:\s*1 1 8\.5rem/);
    expect(button).toMatch(/min-width:\s*fit-content/);
  });

  test('New Game is the last button in the menu and the description sits under the tagline', () => {
    expect(html).toMatch(
      /<button id="restartGameBtn" class="home-menu-button hidden"><span class="menu-icon" aria-hidden="true"><img class="ui-icon" src="images\/icons\/sparkles\.svg" alt=""><\/span>New Game<\/button>/
    );
    const menu = html.match(/<div class="menu">([\s\S]*?)<\/div>\s*<div class="timer-setting">/);
    expect(menu).not.toBeNull();
    const menuButtons = Array.from(menu[1].matchAll(/<button id="([^"]+)"/g), (match) => match[1]);
    expect(menuButtons[menuButtons.length - 3]).toBe('leaderboardBtn');
    expect(menuButtons[menuButtons.length - 2]).toBe('levelMapBtn');
    expect(menuButtons[menuButtons.length - 1]).toBe('restartGameBtn');
    const dialogIndex = html.indexOf('id="howToPlayModal"');
    expect(html.slice(0, dialogIndex)).toContain('class="home-description"');
    expect(html.slice(dialogIndex)).not.toContain('class="home-description"');
    expect(css).not.toContain('.home-active.container:not(.game-active) #restartGameBtn');
  });

  test('styles the home title, tagline and description', () => {
    expect(html).toMatch(/<p class="subtitle">Start your musical match-three adventure!<\/p>/);
    expect(html).not.toMatch(/<em\b[^>]*class="subtitle"/);
    expect(html).toMatch(/<p class="subtitle">[\s\S]*?<\/p>\s*<p class="home-description">/);

    const h1 = ruleBody('h1 {');
    expect(h1).toMatch(/font-size:\s*min\(8vw,\s*2\.75rem\)/);
    expect(h1).toMatch(/color:\s*var\(--color-primary-dark\)/);
    expect(ruleBody('.title-text {')).toMatch(/white-space:\s*nowrap/);

    const subtitle = ruleBody('.subtitle {');
    expect(subtitle).toMatch(/font-size:\s*1rem/);
    expect(subtitle).toMatch(/font-weight:\s*600/);
    expect(subtitle).toMatch(/color:\s*var\(--color-primary-dark\)/);

    const description = ruleBody('.home-description {');
    expect(description).toMatch(/font-size:\s*0\.9rem/);
    expect(description).toMatch(/font-style:\s*italic/);
    expect(description).toMatch(/color:\s*var\(--color-text-muted\)/i);
  });

  test('keeps stat pills and a visible focus ring', () => {
    expect(css).toMatch(/border-radius:\s*999px/);
    expect(css).toMatch(/#highestLevelDisplay\s*\{[^}]*background:\s*var\(--color-primary-soft\)/);
    const focus = ruleBody('.home-active.container:not(.game-active) button:focus-visible {');
    expect(focus).toMatch(/outline:\s*3px solid var\(--color-primary-dark\)/);
    expect(focus).toMatch(/outline-offset:\s*3px/);
  });

  test('restart does not share the main Play/Continue rule', () => {
    expect(css).not.toMatch(/#playBtn,[^{]*#restartGameBtn/);
    expect(ruleBody('\n#restartGameBtn {')).not.toMatch(/background:|linear-gradient/);
  });

  test('keeps the shared keyboard focus outline and consistent menu icon size', () => {
    expect(baseCss).toMatch(/button:focus-visible[\s\S]*outline:\s*3px solid var\(--color-primary\)/);
    const icons = ruleBody('\n.menu-icon {');
    expect(icons).toMatch(/font-size:\s*1\.3em/);
  });
  test('positions Leaderboard below the How to play and Achievements row', () => {
    const row = html.match(/<div class="home-actions">([\s\S]*?)<\/div>\s*<button id="leaderboardBtn"/);
    expect(row).not.toBeNull();
    expect(row[1]).toContain('id="howToPlayBtn"');
    expect(row[1]).toContain('id="achievementsBtn"');
    expect(row[1]).not.toContain('leaderboardBtn');
    expect(ruleBody('\n.home-menu-button {')).toMatch(/width:\s*100%/);
  });

  test('lays the home menu out as one column, with no leftover grid rules', () => {
    const menu = ruleBody('\n.home-active.container:not(.game-active) .menu {');
    expect(menu).toMatch(/display:\s*flex/);
    expect(menu).toMatch(/flex-direction:\s*column/);
    expect(css).not.toMatch(/grid-area|grid-template-areas/);
  });

  test('styles the Level timer label and dropdown to match the home buttons', () => {
    const setting = ruleBody('\n.timer-setting {');
    expect(setting).toMatch(/display:\s*flex/);
    expect(setting).toMatch(/flex-wrap:\s*wrap/);
    expect(setting).toMatch(/align-items:\s*center/);
    expect(setting).toMatch(/justify-content:\s*center/);

    const label = ruleBody('.timer-setting label {');
    expect(label).toMatch(/color:\s*var\(--color-primary-dark\)/);
    expect(label).toMatch(/font-weight:\s*600/);
    expect(label).not.toMatch(/margin-right:/);

    const select = ruleBody('.timer-setting select {');
    expect(select).toMatch(/appearance:\s*none/);
    expect(select).toMatch(/background-color:\s*var\(--color-surface\)/);
    expect(select).toMatch(/border:\s*2px solid var\(--color-primary\)/);
    expect(select).toMatch(/border-radius:\s*12px/);
    expect(select).toMatch(/color:\s*var\(--color-primary-dark\)/);
    expect(select).toMatch(/font-weight:\s*600/);
    expect(select).toMatch(/min-height:\s*44px/);
    expect(select).toMatch(/max-width:\s*100%/);
    expect(select.indexOf('font-weight:')).toBeGreaterThan(select.indexOf('font:'));

    const primaryHex = baseCss.match(/--color-primary:\s*#([0-9a-fA-F]{6})/)[1];
    expect(select).toMatch(new RegExp(`background-image:\\s*url\\("data:image/svg\\+xml,[^"]*%23${primaryHex}[^"]*"\\)`));
    expect(select).toMatch(/background-repeat:\s*no-repeat/);
    const rightOffset = Number(select.match(/background-position:\s*right\s+(\d+)px\s+center/)[1]);
    const iconWidth = Number(select.match(/background-size:\s*(\d+)px/)[1]);
    const paddingRight = Number(select.match(/padding:\s*\d+px\s+(\d+)px\s+\d+px\s+\d+px/)[1]);
    expect(paddingRight).toBeGreaterThan(rightOffset + iconWidth);

    expect(css).toMatch(/\.home-active\.container:not\(\.game-active\) \.timer-setting select:focus-visible,\n\.home-active\.container:not\(\.game-active\) button:focus-visible \{/);
  });
});
