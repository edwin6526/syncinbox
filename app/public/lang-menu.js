// Keyboard and screen-reader behaviour for the 文A language menu.
// Without this file the menu still works: it is a <details> element with plain links.
(function () {
  var box = document.getElementById('langSwitch');
  if (!box) return;
  var btn = document.getElementById('langBtn');
  var items = Array.prototype.slice.call(box.querySelectorAll('[role="menuitemradio"]'));
  function sync() { btn.setAttribute('aria-expanded', box.open ? 'true' : 'false'); }
  function focusAt(i) { items[(i + items.length) % items.length].focus(); }
  function current() { var i = items.findIndex(function (a) { return a.getAttribute('aria-checked') === 'true'; }); return i < 0 ? 0 : i; }
  function close(refocus) { box.open = false; sync(); if (refocus) btn.focus(); }
  sync();
  box.addEventListener('toggle', function () { sync(); if (box.open) focusAt(current()); });
  btn.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var last = e.key === 'ArrowUp';
      if (!box.open) { box.open = true; sync(); }
      setTimeout(function () { focusAt(last ? items.length - 1 : current()); }, 0);
    } else if (e.key === 'Escape' && box.open) { e.preventDefault(); close(true); }
  });
  items.forEach(function (a, i) {
    a.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
      else if (e.key === 'End') { e.preventDefault(); focusAt(items.length - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'Tab') { close(false); }
      else if (e.key === ' ') { e.preventDefault(); a.click(); }
    });
  });
  document.addEventListener('click', function (e) { if (box.open && !box.contains(e.target)) close(false); });
})();
