/* Talks to the Google Apps Script backend, or to the in-browser demo when no API_URL is set.
 * Speed: lists already loaded are shown instantly from memory and refreshed in the background;
 * any save clears that memory so the next screen always shows fresh data. */
window.API = (function () {
  var cfg = window.RMA_CONFIG || {};
  var demo = !cfg.API_URL;
  var TOKEN_KEY = 'netfox-rma-token';
  var READ = (window.RMACore && RMACore.READ_ACTIONS) || [];
  var FRESH_MS = 5000;          // a list fetched in the last 5 s is not fetched again
  var token = null, memo = {}, inflight = {}, busy = 0, gen = 0;
  try { token = localStorage.getItem(TOKEN_KEY); } catch (e) {}

  function setToken(t) { token = t; memo = {}; gen++; try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} }
  function progress(d) {
    busy = Math.max(0, busy + d);
    var bar = document.getElementById('netbar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'netbar'; document.body.appendChild(bar); }
    bar.className = busy ? 'on' : '';
  }

  async function send(action, data) {
    var body = { action: action, token: token, data: data || {} };
    var res;
    progress(1);
    try {
      if (demo) {
        await new Promise(function (r) { setTimeout(r, 60); });
        res = DemoBackend.handle(body);
        if (res.demoMails && res.demoMails.length && window.onDemoMail) window.onDemoMail(res.demoMails);
      } else {
        var resp;
        try {
          // text/plain avoids a CORS pre-flight, which Apps Script does not answer.
          resp = await fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
        } catch (e) { throw new Error('Cannot reach the server. Check your internet connection.'); }
        try { res = await resp.json(); } catch (e) { throw new Error('Server error (' + resp.status + '). Please try again.'); }
      }
    } finally { progress(-1); }
    if (!res.ok) {
      if (/log in|expired|disabled/i.test(res.error || '') && action !== 'login') { setToken(null); if (window.onSessionEnd) window.onSessionEnd(res.error); }
      throw new Error(res.error || 'Something went wrong');
    }
    if (res.counts && window.onCounts) window.onCounts(res.counts);
    return res.data;
  }

  function fetchRead(key, action, data) {
    if (inflight[key]) return inflight[key];
    var g = gen;
    inflight[key] = send(action, data).then(function (d) {
      var txt = JSON.stringify(d), old = memo[key];
      if (g === gen) memo[key] = { txt: txt, at: Date.now() };   // ignore answers that started before a save
      delete inflight[key];
      return { txt: txt, changed: !old || old.txt !== txt, hadOld: !!old };
    }, function (e) { delete inflight[key]; throw e; });
    return inflight[key];
  }

  async function call(action, data, opts) {
    opts = opts || {};
    var isRead = READ.indexOf(action) >= 0;
    if (!isRead) {
      var out = await send(action, data);
      memo = {}; gen++;         // data changed: forget cached lists
      return out;
    }
    if (demo) return send(action, data);
    var key = action + '|' + JSON.stringify(data || {}), c = memo[key];
    if (c && !opts.fresh) {
      if (Date.now() - c.at > FRESH_MS) {
        fetchRead(key, action, data).then(function (r) {
          if (r.changed && window.onStaleData) window.onStaleData(action);
        }).catch(function () {});
      }
      return JSON.parse(c.txt);
    }
    var r = await fetchRead(key, action, data);
    return JSON.parse(r.txt);
  }

  // Loads lists in the background (3 at a time) so the first visit to each screen is instant.
  function prefetch(list) {
    if (demo) return;
    var i = 0;
    function next() {
      if (i >= list.length || !token) return;
      var it = list[i++], key = it[0] + '|' + JSON.stringify(it[1] || {});
      if (memo[key] || inflight[key]) return next();
      fetchRead(key, it[0], it[1]).catch(function () {}).then(next);
    }
    next(); next(); next();
  }

  return {
    demo: demo,
    call: call,
    prefetch: prefetch,
    login: async function (u, p) { var d = await send('login', { username: u, password: p }); setToken(d.token); return d; },
    logout: async function () { try { await send('logout'); } catch (e) {} setToken(null); },
    hasToken: function () { return !!token; }
  };
})();
