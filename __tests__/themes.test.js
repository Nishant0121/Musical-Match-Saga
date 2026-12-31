import fs from 'fs';
import path from 'path';

const rootDir = path.resolve(__dirname, '..');
const baseCss = fs.readFileSync(path.join(rootDir, 'styles', 'base.css'), 'utf8').replace(/\r\n/g, '\n');
const homeCss = fs.readFileSync(path.join(rootDir, 'styles', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
const gameCss = fs.readFileSync(path.join(rootDir, 'styles', 'game.css'), 'utf8').replace(/\r\n/g, '\n');
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const privacyHtml = fs.readFileSync(path.join(rootDir, 'privacy.html'), 'utf8');

function extractVars(block) {
  const vars = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[match[1]] = match[2].trim();
  }
  return vars;
}

function blockAfter(css, marker) {
  const start = css.indexOf(marker);
  if (start === -1) { throw new Error(`Missing CSS block: ${marker}`); }
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

function luminance(hex) {
  const [r, g, b] = hex
    .replace('#', '')
    .match(/../g)
    .map((pair) => parseInt(pair, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('dark and high-contrast themes (#85)', () => {
  const lightVars = extractVars(blockAfter(baseCss, ':root {'));
  const darkVars = extractVars(blockAfter(baseCss, ':root[data-theme="dark"] {'));
  const hcVars = extractVars(blockAfter(baseCss, ':root[data-theme="high-contrast"] {'));

  test('advertises support for both light and dark colour schemes', () => {
    ['index.html', 'privacy.html', 'accessibility.html'].forEach((page) => {
      const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      expect(doc.head.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('light dark');
    });
  });

  test('provides an accessible Theme selector with System, Light, Dark and High contrast options', () => {
    const doc = new DOMParser().parseFromString(indexHtml, 'text/html');
    const select = doc.getElementById('themeSelect');
    const label = doc.querySelector('label[for="themeSelect"]');
    expect(select).not.toBeNull();
    expect(label?.textContent.trim()).toBe('Theme');
    const options = Array.from(select.querySelectorAll('option')).map((opt) => ({
      value: opt.value,
      label: opt.textContent.trim()
    }));
    expect(options).toEqual([
      { value: 'system', label: 'System' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' },
      { value: 'high-contrast', label: 'High contrast' }
    ]);
  });

  test('keeps OS media-query theme blocks in step with explicit data-theme blocks', () => {
    const darkMediaMarker = ':root:not([data-theme="light"]):not([data-theme="high-contrast"]) {';
    const hcMediaMarker = ':root:not([data-theme="light"]):not([data-theme="dark"]) {';

    expect(baseCss).toMatch(/@media \(prefers-color-scheme: dark\)/);
    expect(baseCss).toMatch(/@media \(prefers-contrast: more\)/);
    expect(baseCss.indexOf('@media (prefers-contrast: more)')).toBeGreaterThan(
      baseCss.indexOf('@media (prefers-color-scheme: dark)')
    );

    const darkMediaBlock = blockAfter(baseCss, darkMediaMarker);
    const darkAttrBlock = blockAfter(baseCss, ':root[data-theme="dark"] {');
    expect(darkMediaBlock).toMatch(/color-scheme:\s*dark;/);
    expect(darkAttrBlock).toMatch(/color-scheme:\s*dark;/);
    expect(extractVars(darkMediaBlock)).toEqual(darkVars);

    const hcMediaBlock = blockAfter(baseCss, hcMediaMarker);
    const hcAttrBlock = blockAfter(baseCss, ':root[data-theme="high-contrast"] {');
    expect(hcMediaBlock).toMatch(/color-scheme:\s*dark;/);
    expect(hcAttrBlock).toMatch(/color-scheme:\s*dark;/);
    expect(extractVars(hcMediaBlock)).toEqual(hcVars);
  });

  test('meets WCAG AA contrast in light and dark themes and AAA in high-contrast', () => {
    const checkPairs = (vars, minRatio) => {
      const pairs = [
        [vars['--color-text'], vars['--color-bg-solid']],
        [vars['--color-text'], vars['--color-surface']],
        [vars['--color-text-muted'], vars['--color-bg-solid']],
        [vars['--color-text-muted'], vars['--color-surface']],
        [vars['--color-primary-dark'], vars['--color-bg-solid']],
        [vars['--color-primary-dark'], vars['--color-surface']],
        [vars['--color-on-primary'], vars['--color-primary']],
        [vars['--color-on-primary'], vars['--color-primary-hover']],
        [vars['--color-success'], vars['--color-success-bg']],
        [vars['--color-warning'], vars['--color-warning-bg']],
        [vars['--color-badge-success-text'], vars['--color-badge-success-bg']],
        [vars['--color-badge-warning-text'], vars['--color-badge-warning-bg']],
        [vars['--color-inverse-text'], vars['--color-inverse-bg']]
      ];
      pairs.forEach(([fg, bg]) => {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(minRatio);
      });
    };

    checkPairs(lightVars, 4.5);
    checkPairs(darkVars, 4.5);
    checkPairs(hcVars, 7.0);
  });

  test('strengthens borders in high-contrast mode and updates dropdown chevrons', () => {
    expect(gameCss).toMatch(/:root\[data-theme="high-contrast"\] \.cell\s*\{[^}]*border-width:\s*2\.5px/);
    expect(gameCss).toMatch(/:root\[data-theme="high-contrast"\] #gameBoard\s*\{[^}]*border-width:\s*3px/);
    expect(homeCss).toMatch(/:root\[data-theme="dark"\] \.timer-setting select\s*\{[^}]*%23b7a9ff/);
    expect(homeCss).toMatch(/:root\[data-theme="high-contrast"\] \.timer-setting select\s*\{[^}]*%23d8cfff/);
    expect(homeCss).toMatch(/:root\[data-theme="high-contrast"\] \.home-menu-button/);
  });

  test('documents musicalMatchSaga.theme in the privacy policy', () => {
    expect(privacyHtml).toContain('musicalMatchSaga.theme');
  });
});


describe('apply saved theme before the page is drawn (#840)', () => {
  function applySavedTheme() {
    jest.isolateModules(() => { require('../src/applyTheme.js'); });
  }

  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  test.each(['light', 'dark', 'high-contrast'])('applies the saved %s theme', (theme) => {
    localStorage.setItem('musicalMatchSaga.theme', theme);
    applySavedTheme();
    expect(document.documentElement.dataset.theme).toBe(theme);
  });

  test.each(['system', 'unknown', null])('does nothing for the saved value %s', (theme) => {
    if (theme !== null) {localStorage.setItem('musicalMatchSaga.theme', theme);}
    applySavedTheme();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  test('does nothing when local storage is blocked', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Access denied', 'SecurityError');
    });
    expect(applySavedTheme).not.toThrow();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  test.each(['index.html', 'privacy.html', 'accessibility.html', '404.html'])(
    '%s loads the plain script before stylesheets', (page) => {
      const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const src = page === '404.html' ? '/Musical-Match-Saga/src/applyTheme.js' : 'src/applyTheme.js';
      const script = doc.head.querySelector(`script[src="${src}"]`);
      expect(script).not.toBeNull();
      expect(script.hasAttribute('defer')).toBe(false);
      expect(script.hasAttribute('async')).toBe(false);
      expect(script.getAttribute('type')).not.toBe('module');
      const headElements = Array.from(doc.head.children);
      expect(headElements.indexOf(script)).toBeLessThan(
        headElements.indexOf(doc.head.querySelector('link[rel="stylesheet"]'))
      );
    }
  );
});
