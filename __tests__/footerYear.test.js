// footerYear.test.js - Tests for the footer year updating itself, src/footerYear.js (#849)

import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');
const pages = ['index.html', 'privacy.html', 'accessibility.html', '404.html'];

describe('footerYear.js', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  test.each([
    [2027, '© 2027 Musical Match Saga · MIT Licence'],
    [2028, '© 2028 Musical Match Saga · MIT Licence'],
  ])('%s shows "%s"', (year, expected) => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    document.body.innerHTML = html.match(/<footer[\s\S]*?<\/footer>/)[0];
    jest.useFakeTimers();
    jest.setSystemTime(new Date(`${year}-06-15T12:00:00Z`));
    jest.isolateModules(() => { require('../src/footerYear.js'); });
    expect(document.querySelector('.site-footer-credit').textContent).toBe(expected);
  });

  test('leaves the footer alone when there is no year span', () => {
    document.body.innerHTML = '<p class="site-footer-credit">© 2027 Musical Match Saga · MIT Licence</p>';
    jest.isolateModules(() => { require('../src/footerYear.js'); });
    expect(document.querySelector('.site-footer-credit').textContent).toBe('© 2027 Musical Match Saga · MIT Licence');
  });

  test.each(pages)('%s keeps the year in a span and loads footerYear.js', (page) => {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const span = doc.querySelector('.site-footer-credit span.footer-year');
    expect(span).not.toBeNull();
    expect(span.textContent).toMatch(/^\d{4}$/);
    expect(doc.querySelector('.site-footer-credit').textContent).toContain(`© ${span.textContent} Musical Match Saga`);
    const script = doc.querySelector('script[src*="footerYear.js"]');
    expect(script).not.toBeNull();
    expect(script.hasAttribute('defer')).toBe(true);
  });

  test('404.html loads footerYear.js with the site root path, like its other links', () => {
    const html = fs.readFileSync(path.join(root, '404.html'), 'utf8');
    expect(html).toContain('src="/Musical-Match-Saga/src/footerYear.js"');
  });
});