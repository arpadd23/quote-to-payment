// Applies the visitor's stored theme before the first paint, so a light-theme visitor does
// not see a dark flash. Only the theme choice is ever stored. Runs as a plain script
// because the page's Content-Security-Policy allows no inline script.
(function () {
  try {
    var stored = window.localStorage.getItem('theme');
    if (stored === 'light' || stored === 'dark') {
      document.documentElement.setAttribute('data-theme', stored);
    }
  } catch (error) {
    // Storage can be blocked; the default dark theme stays.
  }
})();
