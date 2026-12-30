import fs from 'fs';
import path from 'path';

const rootDir = path.resolve(__dirname, '..');
const stylesDir = path.join(rootDir, 'styles');
const cssFiles = fs.readdirSync(stylesDir).filter(f => f.endsWith('.css')).sort();

function stripNonCode(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/url\("data:[^"]*"\)/g, 'url("DATA_URI")')
    .replace(/:root(?:\[[^\]]+\]|:not\([^)]+\))*\s*\{[^}]*\}/g, '');
}

describe('centralised CSS colour palette (#417)', () => {
  const baseCss = fs.readFileSync(path.join(stylesDir, 'base.css'), 'utf8');

  test('does not repeat #6c5ce7 or rgba(108, 92, 231) outside :root', () => {
    cssFiles.forEach(file => {
      const cleaned = stripNonCode(fs.readFileSync(path.join(stylesDir, file), 'utf8'));
      expect(cleaned).not.toMatch(/#6c5ce7\b/i);
      expect(cleaned).not.toMatch(/rgba\(\s*108\s*,\s*92\s*,\s*231/i);
    });
  });

  test('uses CSS variables instead of raw hex or numeric rgba() outside :root', () => {
    const violations = [];
    cssFiles.forEach(file => {
      const cleaned = stripNonCode(fs.readFileSync(path.join(stylesDir, file), 'utf8'));
      const hexMatches = cleaned.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
      const rgbaMatches = cleaned.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+/gi) || [];
      hexMatches.forEach(m => violations.push(`${file}: ${m}`));
      rgbaMatches.forEach(m => violations.push(`${file}: ${m}`));
    });
    expect(violations).toEqual([]);
  });

  test('shares base.css variables with privacy and accessibility pages without redefining :root', () => {
    const sharedCss = fs.readFileSync(path.join(stylesDir, 'accessibility-privacy.css'), 'utf8');
    expect(sharedCss).not.toMatch(/:root\s*\{/);

    ['privacy.html', 'accessibility.html'].forEach(page => {
      const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
      const baseIndex = html.indexOf('styles/base.css');
      const sharedIndex = html.indexOf('styles/accessibility-privacy.css');
      expect(baseIndex).toBeGreaterThan(-1);
      expect(sharedIndex).toBeGreaterThan(baseIndex);
    });
  });

  test('keeps theme-color meta tags matching --color-primary', () => {
    const primaryHex = baseCss.match(/--color-primary:\s*(#[0-9a-fA-F]{6})/i)?.[1].toLowerCase();
    expect(primaryHex).toBe('#6c5ce7');

    ['index.html', 'privacy.html', 'accessibility.html'].forEach(page => {
      const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const themeColor = doc.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')?.toLowerCase();
      expect(themeColor).toBe(primaryHex);
    });
  });
});
