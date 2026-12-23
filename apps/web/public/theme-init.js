// Aplica o tema antes da primeira pintura (evita piscar). Regra igual à de src/shared/lib/theme.ts.
// Fica num arquivo próprio para a Content-Security-Policy não precisar liberar scripts inline.
/* global localStorage, window, document */
(function () {
  var pref = null;
  try {
    pref = localStorage.getItem('benchcheck:theme');
  } catch {
    // sem armazenamento: segue o tema do sistema
  }
  var dark =
    pref === 'dark' ||
    (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (dark) document.querySelector('meta[name="theme-color"]').content = '#172124';
})();
