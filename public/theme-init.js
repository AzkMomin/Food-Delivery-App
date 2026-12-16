// Runs before the page is drawn, so the saved light or dark mode shows without a flash.
// Kept as a separate file because the site's security rules block inline scripts.
(function () {
  var dark = false;
  try {
    var saved = localStorage.getItem('wahhzaika-theme');
    dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch (error) {
    // Storage can be blocked; fall back to light.
  }
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
