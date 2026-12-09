// Design vor dem ersten Zeichnen setzen (kein Aufblitzen). Gespeichert: system | light | dark
(function () {
  var m = 'system';
  try { m = localStorage.getItem('swipe-theme') || 'system'; } catch (e) {}
  var dark = m === 'dark' || (m !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
