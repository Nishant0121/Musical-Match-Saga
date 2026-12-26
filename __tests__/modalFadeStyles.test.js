import fs from 'fs';
import path from 'path';

describe('dialog fade-in animation styles', () => {
  const rootDir = path.resolve(__dirname, '..');
  const modalsCss = fs.readFileSync(path.join(rootDir, 'styles', 'modals.css'), 'utf8');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  test('defines a 200ms modal fade duration custom property', () => {
    const rootRule = modalsCss.match(/:root\s*\{([^}]*)\}/);
    expect(rootRule).not.toBeNull();
    expect(rootRule[1]).toMatch(/--modal-fade-duration:\s*200ms/);
  });

  test('fades in .modal overlays and scales .modal-content using @keyframes', () => {
    expect(modalsCss).toMatch(/\.modal\s*\{[^}]*animation:\s*modalOverlayFadeIn var\(--modal-fade-duration\) ease-out backwards/);
    expect(modalsCss).toMatch(/\.modal \.modal-content\s*\{[^}]*animation:\s*modalDialogScaleIn var\(--modal-fade-duration\) ease-out backwards/);
    expect(modalsCss).toMatch(/@keyframes modalOverlayFadeIn\s*\{[\s\S]*opacity:\s*0[\s\S]*opacity:\s*1/);
    expect(modalsCss).toMatch(/@keyframes modalDialogScaleIn\s*\{[\s\S]*scale\(0\.95\)[\s\S]*scale\(1\)/);
  });

  test('fades in and scales the native Restart Game <dialog> and its backdrop', () => {
    expect(modalsCss).toMatch(/#confirmRestartGameDialog\[open\]\s*\{[^}]*animation:\s*modalDialogPopIn var\(--modal-fade-duration\) ease-out backwards/);
    expect(modalsCss).toMatch(/#confirmRestartGameDialog\[open\]::backdrop\s*\{[^}]*animation:\s*modalOverlayFadeIn var\(--modal-fade-duration\) ease-out backwards/);
    expect(modalsCss).toMatch(/@keyframes modalDialogPopIn\s*\{[\s\S]*opacity:\s*0[\s\S]*scale\(0\.95\)[\s\S]*opacity:\s*1[\s\S]*scale\(1\)/);
  });

  test('disables dialog and backdrop animations under prefers-reduced-motion: reduce', () => {
    const reducedMotionBlock = modalsCss.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\n\})/);
    expect(reducedMotionBlock).not.toBeNull();
    expect(reducedMotionBlock[1]).toMatch(/\.modal,\s*\.modal \.modal-content,\s*#confirmRestartGameDialog\[open\],\s*#confirmRestartGameDialog\[open\]::backdrop\s*\{[^}]*animation:\s*none !important/);
  });

  test('covers every dialog declared in index.html', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const dialogs = Array.from(doc.querySelectorAll('[role="dialog"], dialog'));
    expect(dialogs.length).toBeGreaterThanOrEqual(12);

    dialogs.forEach(dialog => {
      if (dialog.tagName === 'DIALOG') {
        expect(dialog.id).toBe('confirmRestartGameDialog');
      } else {
        expect(dialog.classList.contains('modal')).toBe(true);
        expect(dialog.querySelector('.modal-content')).not.toBeNull();
      }
    });
  });
});
