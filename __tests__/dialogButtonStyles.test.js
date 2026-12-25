import fs from 'fs';
import path from 'path';

/**
 * Issue #688: every dialog button gets its size, border and corners from one
 * shared rule. A button missing from it falls back to the browser's default look.
 */

const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'modals.css'), 'utf8');

const sharedRule = css.match(/([^{}]+)\{\s*box-sizing: border-box;\s*min-width: 120px;[^}]*\}/);

describe('shared dialog button rule', () => {
  test('sets the size, border, corners and text', () => {
    expect(sharedRule).not.toBeNull();
    ['min-height', 'padding', 'border', 'border-radius', 'font-size', 'font-weight'].forEach((property) => {
      expect(sharedRule[0]).toMatch(new RegExp(`\\n\\s*${property}:`));
    });
  });

  test.each([
    'keepGoingKeepBtn',
    'keepGoingEndBtn',
    'zenSummaryContinueBtn',
    'zenSummaryHomeBtn',
  ])('includes #%s', (id) => {
    const selectors = sharedRule[1].split(',').map((selector) => selector.trim());
    expect(selectors).toContain(`#${id}`);
  });
});
