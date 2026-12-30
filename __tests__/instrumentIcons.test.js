import fs from 'fs';
import path from 'path';
import {
  SYMBOLS,
  SYMBOL_TO_CLASS,
  SYMBOL_TO_NAME,
  SYMBOL_TO_ICON,
  UI_EMOJI_TO_ICON
} from '../src/constants.js';
import { createTile, setTileData, getTileData } from '../src/board.js';
import { renderAchievementsScreen } from '../src/achievements.js';

describe('custom SVG instrument icons (#73)', () => {
  const rootDir = path.resolve(__dirname, '..');
  const gameCss = fs.readFileSync(path.join(rootDir, 'styles', 'game.css'), 'utf8');
  const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');

  test.each(SYMBOLS)('maps %s to a valid SVG file in images/instruments/', (symbol) => {
    const iconPath = SYMBOL_TO_ICON[symbol];
    expect(iconPath).toMatch(/^images\/instruments\/[a-z]+\.svg$/);

    const fullPath = path.join(rootDir, iconPath);
    expect(fs.existsSync(fullPath)).toBe(true);

    const svgText = fs.readFileSync(fullPath, 'utf8');
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();

    const svg = doc.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg.getAttribute('viewBox')).toBe('0 0 64 64');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  test('every symbol class uses its custom SVG icon and hides raw emoji text', () => {
    SYMBOLS.forEach(symbol => {
      const cls = SYMBOL_TO_CLASS[symbol];
      const iconPath = SYMBOL_TO_ICON[symbol];
      expect(gameCss).toMatch(
        new RegExp(`\\.${cls}\\s*\\{[^}]*--tile-icon:\\s*url\\('\\.\\./${iconPath}'\\)`)
      );
    });

    expect(gameCss).toMatch(/\.cell-violin,[\s\S]*\.cell-musicalnote\s*\{[^}]*font-size:\s*0/);
    expect(gameCss).toMatch(/\.cell-violin,[\s\S]*\.cell-musicalnote\s*\{[^}]*background-image:\s*var\(--tile-icon\)/);
  });

  test('layers the instrument icon on color-bomb tiles and keeps badge/tick font sizes independent of parent font-size: 0', () => {
    expect(gameCss).toMatch(/\.cell-special-color-bomb\s*\{[^}]*background-image:\s*var\(--tile-icon\),\s*radial-gradient/);
    const tickRule = gameCss.match(/\.cell\.selected::after\s*\{([^}]*)\}/);
    const badgeRule = gameCss.match(/\.cell-special::before\s*\{([^}]*)\}/);
    expect(tickRule[1]).not.toMatch(/font-size:\s*[\d.]+em/);
    expect(badgeRule[1]).not.toMatch(/font-size:\s*[\d.]+em/);
  });

  test('clears url() background images and restores readable glyphs in forced-colors mode', () => {
    const forcedColors = gameCss.match(/@media \(forced-colors: active\)\s*\{((?:[^{}]*\{[^}]*\})*[^{}]*)\}/);
    expect(forcedColors).not.toBeNull();
    expect(forcedColors[1]).toMatch(/\.cell-violin,[\s\S]*\.cell-musicalnote,[\s\S]*\.cell-special-color-bomb\s*\{[^}]*background-image:\s*none/);
    expect(forcedColors[1]).toMatch(/\.cell-violin,[\s\S]*\.cell-musicalnote,[\s\S]*\.cell-special-color-bomb\s*\{[^}]*color:\s*CanvasText/);
    expect(forcedColors[1]).toMatch(/\.cell-violin,[\s\S]*\.cell-musicalnote,[\s\S]*\.cell-special-color-bomb\s*\{[^}]*font-size:\s*clamp\(/);
  });

  test('keeps symbol IDs in tile data and accessible instrument names in aria-label', () => {
    const board = document.createElement('div');
    SYMBOLS.forEach((symbol, index) => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = '0';
      cell.dataset.col = String(index);
      board.appendChild(cell);
      setTileData(cell, createTile(symbol, null));

      expect(getTileData(cell)).toEqual({ symbol, special: null });
      expect(cell.classList.contains(SYMBOL_TO_CLASS[symbol])).toBe(true);
      expect(cell.getAttribute('aria-label')).toBe(
        `Game tile: ${SYMBOL_TO_NAME[symbol]}, row 1, column ${index + 1}`
      );
    });
  });

  test('maps every UI emoji to a valid SVG file in images/instruments/ or images/icons/', () => {
    Object.values(UI_EMOJI_TO_ICON).forEach(iconPath => {
      expect(iconPath).toMatch(/^images\/(instruments|icons)\/[a-z]+\.svg$/);
      const fullPath = path.join(rootDir, iconPath);
      expect(fs.existsSync(fullPath)).toBe(true);

      const svgText = fs.readFileSync(fullPath, 'utf8');
      const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(doc.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });
  });

  test('uses reduced 62% background size for board instrument SVGs', () => {
    expect(gameCss).toMatch(/background-size:\s*62% 62%/);
    expect(gameCss).toMatch(/\.cell-special-color-bomb\s*\{[^}]*background-size:\s*62% 62%,\s*100% 100%/);
  });

  test('replaces emoji in index.html with SVG img tags', () => {
    const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    // Allow typographic arrows, star, and copyright; flag any pictorial emoji.
    const emojiRe = /[\u{1F000}-\u{1FAFF}\u{231A}-\u{23FF}\u{25B6}\u{26A1}\u{2764}]/gu;
    const matches = html.match(emojiRe);
    expect(matches).toBeNull();
  });

  test('renders SVG icons inside the achievements list', () => {
    const list = document.createElement('ul');
    renderAchievementsScreen(list);
    const icons = list.querySelectorAll('.achievement-icon img.ui-icon');
    expect(icons.length).toBeGreaterThan(0);
    icons.forEach(img => {
      expect(img.getAttribute('src')).toMatch(/^images\/(instruments|icons)\/[a-z]+\.svg$/);
      expect(img.getAttribute('alt')).toBe('');
    });
  });

  test('credits the custom SVG instrument icons in README.md', () => {
    expect(readme).toMatch(/images\/instruments\//);
    expect(readme).toMatch(/images\/icons\//);
  });
});
