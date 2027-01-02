import fs from 'fs';
import path from 'path';

describe('index.html modulepreload links', () => {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  // These plain scripts do not use modulepreload links.
  const modules = fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js') && !['loadCheck.js', 'applyTheme.js', 'footerYear.js'].includes(f));

  test.each(modules)('src/%s has a modulepreload link', (file) => {
    expect(html).toContain(`<link rel="modulepreload" href="src/${file}">`);
  });
});
