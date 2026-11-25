/* Talks to the Google Apps Script backend, or to the in-browser demo when no API_URL is set. */
window.API = (function () {
  var cfg = window.RMA_CONFIG || {};
  var demo = !cfg.API_URL;
  var TOKEN_KEY = 'netfox-rma-token';
  var token = null;
  try { token = localStorage.getItem(TOKEN_KEY); } catch (e) {}

  function setToken(t) { token = t; try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  async function call(action, data) {
    var body = { action: action, token: token, data: data || {} };
    var res;
    if (demo) {
      await new Promise(function (r) { setTimeout(r, 120); });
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
    if (!res.ok) {
      if (/log in|expired|disabled/i.test(res.error || '') && action !== 'login') { setToken(null); if (window.onSessionEnd) window.onSessionEnd(res.error); }
      throw new Error(res.error || 'Something went wrong');
    }
    return res.data;
  }

  return {
    demo: demo,
    call: call,
    login: async function (u, p) { var d = await call('login', { username: u, password: p }); setToken(d.token); return d; },
    logout: async function () { try { await call('logout'); } catch (e) {} setToken(null); },
    hasToken: function () { return !!token; }
  };
})();
