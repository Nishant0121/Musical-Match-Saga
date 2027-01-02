// Apply saved preferences before stylesheets load, without waiting for game modules.
// System, missing values and blocked storage leave the defaults in charge.
try {
  const theme = localStorage.getItem('musicalMatchSaga.theme');
  if (theme === 'light' || theme === 'dark' || theme === 'high-contrast') {
    document.documentElement.dataset.theme = theme;
  }
  const textSize = localStorage.getItem('musicalMatchSaga.textSize');
  if (textSize === 'large') {
    document.documentElement.classList.add('text-large');
  }
} catch {
  // Storage may be blocked by the browser; defaults and CSS media queries still work.
}
