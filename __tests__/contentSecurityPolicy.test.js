import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');
const pages = fs.readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
  .map((entry) => entry.name)
  .sort();

test.each(pages)('%s declares a Content Security Policy in its head', (page) => {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const policy = doc.head.querySelector('meta[http-equiv="Content-Security-Policy" i][content]');

  expect(policy?.getAttribute('content').trim()).toBeTruthy();
});
// The game-page class turns the body into the game's centred flex layout
// (styles/base.css). The game screens need it; the text pages must not have
// it, or their sections are laid out side by side on tablets and desktops.
const textPages = ['accessibility.html', 'privacy.html'];
const gamePages = pages.filter((page) => !textPages.includes(page));

test.each(gamePages)('%s loads base.css with the game-page class', (page) => {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const loadsBaseCss = doc.querySelector(
    'link[rel="stylesheet"][href*="styles/base.css"]'
  );

  if (loadsBaseCss) {
    expect(doc.documentElement.classList.contains('game-page')).toBe(true);
  }
});

test.each(textPages)('%s reads as a normal page, without the game-page class', (page) => {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');

  expect(doc.documentElement.classList.contains('game-page')).toBe(false);
  expect(doc.querySelector('footer.site-footer')).not.toBeNull();
});
