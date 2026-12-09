// Design vor dem ersten Zeichnen setzen (kein Aufblitzen).
// swipe-theme: light | dark (fehlt es, folgt die Seite dem System). swipe-palette: Farbthema, fehlt es "Klassisch".
(function () {
  var m = null, p = null;
  try { m = localStorage.getItem('swipe-theme'); p = localStorage.getItem('swipe-palette'); } catch (e) {}
  var dark = m === 'dark' || (m !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  var root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  if (p === 'nordic' || p === 'editorial' || p === 'ink') root.dataset.palette = p;
})();
