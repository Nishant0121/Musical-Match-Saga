import fs from 'fs';
import path from 'path';
import {
  TEXT_SIZE_KEY,
  isTextSize,
  getTextSize,
  saveTextSize,
  exportProgressSnapshot,
  importProgressSnapshot
} from '../src/storage.js';
import { encodeProgressCode, parseProgressCode } from '../src/progressCode.js';

const rootDir = path.resolve(__dirname, '..');
const baseCss = fs.readFileSync(path.join(rootDir, 'styles', 'base.css'), 'utf8').replace(/\r\n/g, '\n');
const homeCss = fs.readFileSync(path.join(rootDir, 'styles', 'home.css'), 'utf8').replace(/\r\n/g, '\n');
const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const privacyHtml = fs.readFileSync(path.join(rootDir, 'privacy.html'), 'utf8');

function runApplyThemeScript() {
  jest.isolateModules(() => {
    require('../src/applyTheme.js');
  });
}

describe('Large text setting (#629)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.classList.remove('text-large');
  });

  test('provides a Text size radio group with Normal, Large and a preview line inside Settings', () => {
    const doc = new DOMParser().parseFromString(indexHtml, 'text/html');
    const fieldset = doc.getElementById('textSizeFieldset');
    expect(fieldset).not.toBeNull();
    expect(fieldset.querySelector('legend')?.textContent.trim()).toBe('Text size');

    const options = Array.from(fieldset.querySelectorAll('input[type="radio"][name="textSize"]')).map((input) => ({
      value: input.value,
      label: input.closest('label')?.querySelector('.settings-option-label')?.textContent.trim()
    }));
    expect(options).toEqual([
      { value: 'normal', label: 'Normal' },
      { value: 'large', label: 'Large' }
    ]);

    const preview = fieldset.querySelector('#textSizePreview');
    expect(preview).not.toBeNull();
    expect(preview.textContent.trim().length).toBeGreaterThan(0);
  });

  test('validates, loads and saves text size safely', () => {
    expect(TEXT_SIZE_KEY).toBe('musicalMatchSaga.textSize');
    expect(isTextSize('normal')).toBe(true);
    expect(isTextSize('large')).toBe(true);
    expect(isTextSize('huge')).toBe(false);

    expect(getTextSize()).toBe('normal');
    expect(saveTextSize('large')).toBe(true);
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe('large');
    expect(getTextSize()).toBe('large');

    expect(saveTextSize('huge')).toBe(false);
    expect(getTextSize()).toBe('large');

    localStorage.setItem(TEXT_SIZE_KEY, 'unknown');
    expect(getTextSize()).toBe('normal');

    expect(saveTextSize('normal')).toBe(true);
    expect(getTextSize()).toBe('normal');
  });

  test('handles blocked storage without throwing', () => {
    const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    try {
      expect(getTextSize()).toBe('normal');
      expect(saveTextSize('large')).toBe(false);
      expect(() => runApplyThemeScript()).not.toThrow();
      expect(document.documentElement.classList.contains('text-large')).toBe(false);
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });

  test('applyTheme.js applies text-large before paint only when saved as large', () => {
    localStorage.setItem(TEXT_SIZE_KEY, 'large');
    runApplyThemeScript();
    expect(document.documentElement.classList.contains('text-large')).toBe(true);

    document.documentElement.classList.remove('text-large');
    localStorage.setItem(TEXT_SIZE_KEY, 'normal');
    runApplyThemeScript();
    expect(document.documentElement.classList.contains('text-large')).toBe(false);

    localStorage.setItem(TEXT_SIZE_KEY, 'unexpected');
    runApplyThemeScript();
    expect(document.documentElement.classList.contains('text-large')).toBe(false);
  });

  test('scales root font size and viewport-capped home header text, keeping px font sizes only on board tiles', () => {
    expect(baseCss).toMatch(/html\.text-large\s*\{\s*font-size:\s*120%;\s*\}/);
    expect(homeCss).toMatch(/html\.text-large\s+h1\s*\{[^}]*font-size:\s*min\(9\.6vw,\s*2\.75rem\);/);
    expect(homeCss).toMatch(/html\.text-large\s+\.home-active\.container:not\(\.game-active\)\s+#highScoreDisplay[\s\S]*font-size:\s*clamp\(0\.75rem,\s*3\.96vw,\s*1rem\);/);

    const isBoardTileSelector = (selector) => {
      const parts = selector
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      return parts.length > 0 && parts.every((part) => /^\.cell(?:\b|[.:])/.test(part));
    };

    const stylesDir = path.join(rootDir, 'styles');
    const nonTilePxFontSizes = [];
    for (const file of fs.readdirSync(stylesDir).filter((name) => name.endsWith('.css'))) {
      const css = fs.readFileSync(path.join(stylesDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const selectorStack = [];
      let buffer = '';
      for (const char of css) {
        if (char === '{') {
          const prelude = buffer.trim();
          selectorStack.push(prelude);
          buffer = '';
        } else if (char === '}') {
          const block = buffer;
          const selector = selectorStack.pop() || '';
          buffer = '';
          if (!/font-size\s*:[^;]*\bpx\b/i.test(block)) { continue; }
          const allowedTileRule = file === 'game.css' && isBoardTileSelector(selector);
          if (!allowedTileRule) {
            nonTilePxFontSizes.push(`${file}: ${selector}`);
          }
        } else if (char === ';') {
          const stmt = buffer.trim();
          if (stmt && /font-size\s*:[^;]*\bpx\b/i.test(stmt)) {
            const selector = selectorStack[selectorStack.length - 1] || '';
            const allowedTileRule = file === 'game.css' && isBoardTileSelector(selector);
            if (!allowedTileRule) {
              nonTilePxFontSizes.push(`${file}: ${selector} -> ${stmt}`);
            }
          }
          buffer = '';
        } else {
          buffer += char;
        }
      }
    }
    expect(nonTilePxFontSizes).toEqual([]);
  });

  test('is excluded from progress codes and preserved during import', () => {
    localStorage.setItem('musicalMatchSaga', JSON.stringify({ highScore: 500, highestLevel: 2 }));
    localStorage.setItem(TEXT_SIZE_KEY, 'normal');
    const code = encodeProgressCode(exportProgressSnapshot());

    localStorage.setItem(TEXT_SIZE_KEY, 'large');
    const parsed = parseProgressCode(code);
    expect(parsed.ok).toBe(true);
    expect(importProgressSnapshot(parsed.data).ok).toBe(true);
    expect(localStorage.getItem(TEXT_SIZE_KEY)).toBe('large');
  });

  test('privacy.html documents musicalMatchSaga.textSize', () => {
    expect(privacyHtml).toContain('musicalMatchSaga.textSize');
    expect(privacyHtml).toMatch(/up to thirteen\s*<code>localStorage<\/code>\s*keys/);
  });
});
