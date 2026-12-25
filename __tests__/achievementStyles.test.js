import fs from 'fs';
import path from 'path';

/**
 * Issue #687: the achievement styles live in modals.css only, and a locked
 * achievement is not faded, because opacity took its label below 4.5:1.
 */

const stylesDir = path.resolve(__dirname, '..', 'styles');
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const sheets = fs
  .readdirSync(stylesDir)
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, css: withoutComments(fs.readFileSync(path.join(stylesDir, name), 'utf8')) }));

describe('achievement styles', () => {
  test.each(['#achievementsList', '.achievement-badge', '.achievement-unlocked', '.achievement-locked', '#achievementToasts', '.achievement-toast'])(
    '%s is only styled in modals.css',
    (selector) => {
      const pattern = new RegExp(`${selector.replace('.', '\\.')}(?![\\w-])`);
      expect(sheets.filter(({ css }) => pattern.test(css)).map(({ name }) => name)).toEqual(['modals.css']);
    },
  );

  test('a locked achievement is not faded', () => {
    const { css } = sheets.find(({ name }) => name === 'modals.css');
    const rules = css.match(/[^{}]*\.achievement-locked[^{}]*\{[^}]*\}/g);
    expect(rules).not.toBeNull();
    rules.forEach((rule) => expect(rule).not.toMatch(/opacity/));
  });
});
