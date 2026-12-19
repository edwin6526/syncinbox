// Inside the Shopify admin the app runs in an iframe, where cookies cannot be relied on.
// Every request to our own server therefore carries a fresh ID token from App Bridge:
// links and forms get ?id_token=… added just before they go out.
(function () {
  var inFrame = window.top !== window.self;
  var KEEP = ['host', 'shop', 'embedded'];

  function current() { return new URLSearchParams(location.search); }
  function withToken(href, token) {
    var u = new URL(href, location.href), q = current();
    KEEP.forEach(function (k) { if (q.get(k) && !u.searchParams.has(k)) u.searchParams.set(k, q.get(k)); });
    u.searchParams.delete('id_token');
    u.searchParams.delete('bounced');
    u.searchParams.set('id_token', token);
    return u;
  }
  function idToken() {
    if (window.shopify && typeof window.shopify.idToken === 'function') return window.shopify.idToken();
    return Promise.reject(new Error('App Bridge is not loaded'));
  }

  // A page that only fetches a token and reloads itself with it.
  var bounce = document.querySelector('[data-bounce]');
  if (bounce) {
    if (!inFrame) {
      var admin = bounce.getAttribute('data-admin');
      if (admin) location.replace(admin);
      return;
    }
    idToken().then(function (t) {
      var u = withToken(location.href, t);
      u.searchParams.set('bounced', '1');
      location.replace(u.toString());
    });
    return;
  }

  // A page that sends the whole browser tab somewhere else (Shopify's charge approval, QuickBooks sign-in).
  var go = document.querySelector('[data-top-go]');
  if (go) window.open(go.getAttribute('href'), '_top');

  if (!inFrame) return;

  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.hasAttribute('data-top-go')) { e.preventDefault(); window.open(a.getAttribute('href'), '_top'); return; }
    var u = new URL(a.getAttribute('href'), location.href);
    if (u.origin !== location.origin || (a.target && a.target !== '_self')) return;
    if (u.hash && u.pathname === location.pathname && u.search === location.search) return;
    e.preventDefault();
    idToken().then(function (t) {
      var dest = withToken(u, t).toString();
      if (a.hasAttribute('data-top')) window.open(dest, '_top'); else location.assign(dest);
    });
  });

  document.addEventListener('submit', function (e) {
    var f = e.target;
    var u = new URL(f.getAttribute('action') || location.href, location.href);
    if (u.origin !== location.origin || e.defaultPrevented) return;
    e.preventDefault();
    var buttons = f.querySelectorAll('button[type="submit"],button:not([type])');
    Array.prototype.forEach.call(buttons, function (b) { b.disabled = true; });
    idToken().then(function (t) {
      if ((f.getAttribute('method') || 'get').toLowerCase() === 'get') {
        new FormData(f).forEach(function (v, k) { u.searchParams.set(k, v); });
        location.assign(withToken(u, t).toString());
      } else {
        f.setAttribute('action', withToken(u, t).toString());
        HTMLFormElement.prototype.submit.call(f);
      }
    }, function () { Array.prototype.forEach.call(buttons, function (b) { b.disabled = false; }); });
  });
})();
