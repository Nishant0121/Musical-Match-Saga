import fs from 'fs';
import path from 'path';

/**
 * Issue #687: the achievement styles live in modals.css only, and a locked
 * achievement's text is not faded, because opacity took its label below
 * 4.5:1. Issue #806: badge icons in circles, a clearer unlocked look, and
 * only the locked icon may be faded.
 */

const stylesDir = path.resolve(__dirname, '..', 'styles');
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const sheets = fs
  .readdirSync(stylesDir)
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, css: withoutComments(fs.readFileSync(path.join(stylesDir, name), 'utf8')) }));

describe('achievement styles', () => {
  test.each(['#achievementsList', '.achievement-badge', '.achievement-icon', '.achievement-header', '.achievement-details', '.achievement-tick', '.achievement-unlocked', '.achievement-locked', '#achievementToasts', '.achievement-toast'])(
    '%s is only styled in modals.css',
    (selector) => {
      const pattern = new RegExp(`${selector.replace('.', '\\.')}(?![\\w-])`);
      expect(sheets.filter(({ css }) => pattern.test(css)).map(({ name }) => name)).toEqual(['modals.css']);
    },
  );

  const modalsCss = () => sheets.find(({ name }) => name === 'modals.css').css;
  const ruleFor = (css, selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`(?:^|})\\s*${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : null;
  };

  test('a locked achievement fades only its icon, never its text', () => {
    const css = modalsCss();
    const rules = css.match(/[^{}]*\.achievement-locked[^{}]*\{[^}]*\}/g);
    expect(rules).not.toBeNull();
    rules.forEach((rule) => {
      const selector = rule.slice(0, rule.indexOf('{')).trim();
      if (selector === '.achievement-locked .achievement-icon') {
        expect(rule).toMatch(/opacity/);
      } else {
        expect(rule).not.toMatch(/opacity/);
      }
    });
    // Name and description keep the readable colour from #687.
    expect(ruleFor(css, '.achievement-locked,\n.achievement-locked .achievement-status')).toContain('var(--color-text-muted)');
    const baseCss = fs.readFileSync(path.resolve(stylesDir, 'base.css'), 'utf8');
    expect(baseCss).toMatch(/--color-text-muted:\s*#4b4b63/i);
  });

  test('the badge icon is a circle and unlocked rows look stronger', () => {
    const css = modalsCss();
    const icon = ruleFor(css, '.achievement-icon');
    expect(icon).toContain('border-radius: 50%');
    expect(icon).toMatch(/border: 2px solid/);
    // Filled circle plus a stronger row border when unlocked.
    expect(ruleFor(css, '.achievement-unlocked .achievement-icon')).toMatch(/background:/);
    expect(ruleFor(css, '.achievement-unlocked')).toContain('border-color: var(--color-primary-dark)');
    // Status can wrap under the name at large text sizes.
    expect(ruleFor(css, '.achievement-header')).toContain('flex-wrap: wrap');
  });

  test('rows and badge circles keep an edge in forced-colors mode', () => {
    const css = modalsCss();
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(forced).toMatch(/\.achievement-badge,[^{}]*\.achievement-icon[^{}]*\{[^}]*border-color: CanvasText/);
  });
});
