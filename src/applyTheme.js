// Apply the saved preference before stylesheets load, without waiting for game modules.
// System, missing values and blocked storage leave the device's preference in charge.
try {
  const theme = localStorage.getItem('musicalMatchSaga.theme');
  if (theme === 'light' || theme === 'dark' || theme === 'high-contrast') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // Storage may be blocked by the browser; the CSS media queries still work.
}
