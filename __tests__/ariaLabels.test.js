import fs from 'fs';
import path from 'path';

describe('index.html aria-labels', () => {
  beforeAll(() => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    document.documentElement.innerHTML = html;
  });

  test('buttons with visible text do not repeat it in an aria-label', () => {
    const buttons = [...document.querySelectorAll('button[aria-label]')];
    const repeating = buttons.filter((button) => button.textContent.trim() !== '' && !button.classList.contains('close'));
    expect(repeating.map((button) => button.id)).toEqual([]);
  });

  test('the x close buttons keep their "Close" label', () => {
    const closeButtons = [...document.querySelectorAll('button.close')];
    expect(closeButtons.length).toBeGreaterThan(0);
    closeButtons.forEach((button) => {
      expect(button.getAttribute('aria-label')).toBe('Close');
    });
  });

  test.each([
    ['restartLevelModal', 'Level failed'],
    ['nextLevelModal', 'Level Complete!']
  ])('#%s is a modal dialog named by its heading', (id, title) => {
    const modal = document.getElementById(id);
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.getAttribute('aria-modal')).toBe('true');

    const heading = modal.querySelector('h2');
    expect(heading.textContent).toBe(title);
    expect(modal.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(document.getElementById(heading.id)).toBe(heading);
  });

  test.each([
    'highScoreDisplay',
    'highestLevelDisplay',
    'levelDisplay',
    'livesDisplay',
    'movesDisplay',
    'scoreDisplay',
    'timerDisplay',
    'totalScoreDisplay'
  ])('#%s has no aria-label', (id) => {
    expect(document.getElementById(id).hasAttribute('aria-label')).toBe(false);
  });

  test('the other-tab dialog keeps its heading, message and button wording', () => {
    expect(document.getElementById('otherTabTitle').textContent).toBe("You're also playing in another tab");
    expect(document.getElementById('otherTabMessage').textContent).toBe(
      'Your game was saved in another tab. Which game do you want to keep?'
    );
    expect(document.getElementById('otherTabUseThisBtn').textContent).toBe('Keep this game');
    expect(document.getElementById('otherTabGoHomeBtn').textContent).toBe("Keep the other tab's game");
  });
});

describe('home screen menu landmark', () => {
  beforeAll(() => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    document.documentElement.innerHTML = html;
  });

  test('the home screen menu is not a navigation landmark', () => {
    const menu = document.querySelector('.menu');
    expect(menu).not.toBeNull();
    expect(menu.getAttribute('role')).not.toBe('navigation');
    expect(menu.hasAttribute('aria-label')).toBe(false);
  });
});
