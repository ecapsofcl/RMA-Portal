/* Netfox RMA Portal – user interface */
(function () {
  'use strict';
  var cfg = window.RMA_CONFIG || {};
  var BOOT = null, S = RMACore.S, ACT = RMACore.ACT;
  var app = document.getElementById('app');

  /* ================= helpers ================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(v) { return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function fmtDate(v) {
    if (!v) return '';
    var s = String(v), t = Date.parse(s.length === 10 ? s + 'T00:00:00' : s);
    if (isNaN(t)) return esc(s);
    var d = new Date(t), m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return ('0' + d.getDate()).slice(-2) + '-' + m[d.getMonth()] + '-' + d.getFullYear();
  }
  function nameOf(u) {
    if (!u) return '';
    var all = (BOOT.engineers || []).concat(BOOT.coordinators || [], BOOT.heads || []);
    for (var i = 0; i < all.length; i++) if (all[i].username === u) return all[i].name;
    return u;
  }
  function stClass(s) {
    s = String(s || '');
    if (/Closed – Scrap|Rejected|Scrap/.test(s)) return 'bad';
    if (/Closed|Working|Approved|Cleared/.test(s)) return 'ok';
    if (/Waiting|Pending –|At vendor|Outward Requested|Requested|Draft/.test(s)) return 'warn';
    if (/Pending$/.test(s)) return 'warn';
    return '';
  }
  function badge(s) { return '<span class="st ' + stClass(s) + '">' + esc(s) + '</span>'; }
  function age(n) { return '<span class="' + (Number(n) > RMACore.PENDING_ALERT_DAYS ? 'age-hot' : '') + '">' + esc(n) + ' d</span>'; }
  function rmaLink(no) { return no ? '<button type="button" class="link" data-view-rma="' + esc(no) + '">' + esc(no) + '</button>' : ''; }
  function M(type) { return (BOOT.masters && BOOT.masters[type]) || RMACore.DEFAULT_MASTERS[type] || []; }
  // Issue list: the category's issues (Masters type Issue, parent = category) plus any issues for this model only
  // (type Issue, parent = model no, e.g. SMPS issue for NF-MC-14CHASSIS). Capitals ignored.
  function issueFor(parent) {
    var want = 'issue:' + String(parent || '').toLowerCase(), pools = [BOOT.masters || {}, RMACore.DEFAULT_MASTERS];
    for (var i = 0; i < pools.length; i++) for (var k in pools[i]) if (k.toLowerCase() === want && pools[i][k].length) return pools[i][k];
    return [];
  }
  function issueList(cat, model) {
    var out = issueFor(cat).slice();
    issueFor(model).forEach(function (v) { if (out.indexOf(v) < 0) out.push(v); });
    return out;
  }
  function models(cat) { return M('Model:' + cat); }
  function allModels() {
    var out = [];
    M('Category').forEach(function (c) { out = out.concat(models(c)); });
    return out;
  }
  var uid = 0;
  function nid(p) { uid += 1; return (p || 'f') + uid; }
  function opts(list, val, ph) {
    return (ph === false ? '' : '<option value="">' + esc(ph || 'Select') + '</option>') +
      list.map(function (v) { return '<option' + (String(v) === String(val) ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('');
  }
  function field(label, control, o) {
    o = o || {};
    return '<div class="field' + (o.full ? ' full' : '') + '"' + (o.wrap ? ' data-wrap="' + o.wrap + '"' : '') + (o.hidden ? ' hidden' : '') + '>' +
      '<label for="' + (o.id || '') + '">' + esc(label) + (o.req ? ' <span class="req">*</span>' : '') + (o.auto ? '<span class="tag-auto">AUTO</span>' : '') + '</label>' +
      control + (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') + '</div>';
  }
  function inp(name, val, o) {
    o = o || {}; var id = o.id || nid(name);
    return { id: id, html: '<input id="' + id + '" name="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(val) + '"' +
      (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.ro ? ' readonly' : '') + (o.dis ? ' disabled' : '') +
      (o.min !== undefined ? ' min="' + o.min + '"' : '') + (o.max !== undefined ? ' max="' + o.max + '"' : '') + '>' };
  }
  function sel(name, list, val, o) {
    o = o || {}; var id = o.id || nid(name);
    return { id: id, html: '<select id="' + id + '" name="' + name + '"' + (o.dis ? ' disabled' : '') + '>' + opts(list, val, o.ph) + '</select>' };
  }
  function ta(name, val, o) {
    o = o || {}; var id = o.id || nid(name);
    return { id: id, html: '<textarea id="' + id + '" name="' + name + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.dis ? ' disabled' : '') + '>' + esc(val) + '</textarea>' };
  }
  function F(label, c, o) { o = o || {}; o.id = c.id; return field(label, c.html, o); }
  function chips(name, list, selected) {
    var s = String(selected || '').split(',').map(function (x) { return x.trim(); });
    return '<div class="chips" role="group">' + list.map(function (v) {
      return '<label class="chip"><input type="checkbox" name="' + name + '" value="' + esc(v) + '"' + (s.indexOf(v) >= 0 ? ' checked' : '') + '> ' + esc(v) + '</label>';
    }).join('') + '</div>';
  }
  function readForm(root) {
    var o = {};
    $$('input[name], select[name], textarea[name]', root).forEach(function (el) {
      if (el.type === 'checkbox') {
        if (!(el.name in o)) o[el.name] = [];
        if (el.checked) o[el.name].push(el.value);
      } else o[el.name] = el.value;
    });
    Object.keys(o).forEach(function (k) { if (Array.isArray(o[k])) o[k] = o[k].join(', '); });
    return o;
  }
  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return '<div class="table-wrap"><div class="empty">' + esc(o.empty || 'Nothing here right now.') + '</div></div>';
    return '<div class="table-wrap"><table><thead><tr>' + cols.map(function (c) { return '<th class="' + (c.cls || '') + '">' + c.label + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r, i) {
        return '<tr>' + cols.map(function (c) { return '<td class="' + (c.cls || '') + '">' + (c.render ? c.render(r, i) : esc(r[c.key])) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function toast(msg, kind) {
    var t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'bad' ? 6000 : 4000);
  }
  function modal(o) {
    var root = $('#modal-root');
    root.innerHTML = '<div class="modal-bg"><div class="modal ' + (o.wide ? 'wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="mh">' +
      '<div class="modal-head"><h2 id="mh">' + esc(o.title) + '</h2><button type="button" class="x" aria-label="Close">×</button></div>' +
      '<div class="modal-body">' + o.body + '</div>' +
      '<div class="modal-foot">' + (o.leftText ? '<button type="button" class="btn ghost" data-left>' + esc(o.leftText) + '</button><span style="flex:1"></span>' : '') +
      '<button type="button" class="btn ghost" data-cancel>' + esc(o.cancelText || 'Cancel') + '</button>' +
      (o.okText ? '<button type="button" class="btn ' + (o.okClass || '') + '" data-ok>' + esc(o.okText) + '</button>' : '') + '</div></div></div>';
    var body = $('.modal-body', root);
    function close() { root.innerHTML = ''; document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    $('.x', root).onclick = close;
    $('[data-cancel]', root).onclick = close;
    var left = $('[data-left]', root);
    if (left) left.onclick = async function () {
      left.disabled = true;
      try { await o.onLeft(body, close); } catch (e) { toast(e.message, 'bad'); }
      left.disabled = false;
    };
    var ok = $('[data-ok]', root);
    if (ok) ok.onclick = async function () {
      ok.disabled = true;
      try { await o.onOk(body, close); } catch (e) { toast(e.message, 'bad'); }
      ok.disabled = false;
    };
    if (o.onOpen) o.onOpen(body);
    var first = $('input:not([readonly]):not([disabled]), select:not([disabled]), textarea', body);
    if (first) first.focus();
    return { close: close, body: body };
  }
  function askReason(title, cb) {
    var c = ta('reason', '', { ph: 'Why is it rejected? This is shown to the other person.' });
    modal({ title: title, body: F('Reason', c, { req: true, full: true }), okText: 'Reject', okClass: 'bad',
      onOk: async function (b, close) {
        var r = $('textarea', b).value.trim();
        if (!r) throw new Error('Reason is required');
        await cb(r); close();
      } });
  }
  async function run(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { toast(e.message, 'bad'); }
    if (btn) btn.disabled = false;
  }
  function exportCsv(name, cols, rows) {
    var lines = [cols.map(function (c) { return '"' + c.label.replace(/"/g, '""') + '"'; }).join(',')].concat(rows.map(function (r) {
      return cols.map(function (c) { return '"' + String(c.csv ? c.csv(r) : (r[c.key] === undefined ? '' : r[c.key])).replace(/"/g, '""') + '"'; }).join(',');
    }));
    var blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name + '-' + today() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
  /* photos: reduced in the browser to <= 100 KB each before upload */
  function dataBytes(d) { return Math.floor((d.length - d.indexOf(',') - 1) * 3 / 4); }
  function compressImage(file, maxBytes) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error(file.name + ' is not a picture'));
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight, scale = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement('canvas');
        for (var t = 0; t < 12; t++) {
          c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
          var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
          var qs = [0.82, 0.7, 0.58, 0.46];
          for (var i = 0; i < qs.length; i++) {
            var d = c.toDataURL('image/jpeg', qs[i]);
            if (dataBytes(d) <= maxBytes) { URL.revokeObjectURL(url); return resolve(d); }
          }
          scale *= 0.75;
        }
        URL.revokeObjectURL(url); reject(new Error('Could not reduce ' + file.name + ' to 100 KB'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(file.name + ' could not be read as a picture')); };
      img.src = url;
    });
  }
  function photoSrc(u) {
    if (/^data:/.test(u)) return u;
    var m = /\/d\/([^/]+)/.exec(u);
    return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w400' : u;
  }
  function photoLinks(list) {
    list = String(list || '').split('\n').filter(Boolean);
    if (!list.length) return '';
    return '<div class="photos">' + list.map(function (u, i) {
      return '<a class="ph" href="' + esc(/^data:/.test(u) ? '#' : u) + '" target="_blank" rel="noopener" title="Photo ' + (i + 1) + '"><img src="' + esc(photoSrc(u)) + '" alt="Physical examination photo ' + (i + 1) + '"></a>';
    }).join('') + '</div>';
  }
  function logoHtml(dark) {
    var name = esc(cfg.COMPANY_NAME || 'Company');
    return '<span class="logo-box"><img src="' + esc(cfg.LOGO || 'assets/logo.png') + '" alt="' + name + ' logo" ' +
      'onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'logo-text\',textContent:\'' + name + '\'}))"></span>';
  }
  var role = function () { return BOOT && BOOT.user.role; };
  var isSA = function () { return role() === 'superadmin'; };
  function can(r) { return isSA() || role() === r; }

  window.onSessionEnd = function (msg) { BOOT = null; toast(msg, 'bad'); renderLogin(); };

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-view-rma]');
    if (b) { e.preventDefault(); viewCase(b.getAttribute('data-view-rma')); }
  });

  /* ================= login ================= */
  function renderLogin() {
    document.title = (cfg.PORTAL_NAME || 'RMA Portal') + ' – Login';
    app.innerHTML =
      '<div class="login-wrap"><section class="login-brand"><div>' + logoHtml() +
      '<h1>' + esc(cfg.PORTAL_NAME || 'Netfox RMA Portal') + '</h1>' +
      '<p>Receive, repair, service and dispatch every faulty product in one place — with approvals at every hand-over and a live dashboard.</p></div>' +
      '<p class="small" style="position:relative;z-index:1">' + esc(cfg.COMPANY_NAME || '') + ' · RMA / Service team</p></section>' +
      '<section class="login-form"><form class="login-card" id="loginForm" autocomplete="on">' +
      '<h2>Sign in</h2><p class="muted" style="margin:0 0 20px">Use the username given by your administrator.</p>' +
      F('Username', inp('username', '', { id: 'lu' }), { req: true }) + '<div style="height:12px"></div>' +
      F('Password', inp('password', '', { id: 'lp', type: 'password' }), { req: true }) +
      '<div class="actions" style="justify-content:stretch"><button class="btn" style="width:100%;justify-content:center" type="submit">Sign in</button></div>' +
      (API.connected ? '' : '<div class="note bad" style="margin-top:20px">The portal is not connected to the Google Sheet. Set API_URL in config.js.</div>') +
      '</form></section></div>';
    $('#lu').setAttribute('autocomplete', 'username');
    $('#lp').setAttribute('autocomplete', 'current-password');
    $('#loginForm').onsubmit = function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', e.target);
      run(btn, async function () {
        var d = await API.login($('#lu').value.trim(), $('#lp').value);
        await boot(d.boot);
      });
    };
  }

  /* ================= shell & routing ================= */
  var NAV = [
    { grp: 'Overview' },
    { id: 'dashboard', label: 'Dashboard', roles: 'all' },
    { grp: 'RMA case' },
    { id: 'inward', label: 'Product Inward', roles: ['coordinator'], badge: 'inward' },
    { id: 'rmain', label: 'RMA In', roles: ['engineer'], badge: 'rmain' },
    { id: 'diagnosis', label: 'Diagnosis', roles: ['engineer'], badge: 'diagnosis' },
    { id: 'resolution', label: 'Resolution', roles: ['engineer'], badge: 'resolution' },
    { id: 'rmaout', label: 'RMA Out', roles: ['engineer'], badge: 'rmaout' },
    { id: 'dispatch', label: 'Product Dispatch', roles: ['coordinator'], badge: 'dispatch' },
    { grp: 'Parts' },
    { id: 'service', label: 'Service Entry', roles: ['coordinator', 'rmahead'], badge: 'service' },
    { id: 'stock', label: 'Stock Entry', roles: ['engineer', 'rmahead'] },
    { id: 'scrap', label: 'Scrap Register', roles: ['engineer', 'rmahead'], badge: 'scrap' },
    { grp: 'Reports' },
    { id: 'reports', label: 'Reports', roles: 'all' },
    { grp: 'Administration' },
    { id: 'users', label: 'Users & settings', roles: [] }
  ];
  function allowed(item) { return isSA() || item.roles === 'all' || (item.roles || []).indexOf(role()) >= 0; }
  function visibleNav() {
    var out = [], pendingGrp = null;
    NAV.forEach(function (n) {
      if (n.grp) { pendingGrp = n; return; }
      if (!allowed(n)) return;
      if (pendingGrp) { out.push(pendingGrp); pendingGrp = null; }
      out.push(n);
    });
    return out;
  }
  async function boot(pre) {
    try {
      // Start loading the first screen at the same time as the start-up data.
      var first = (location.hash || '#dashboard').slice(1).split('/')[0] || 'dashboard';
      if (PREFETCH[first]) API.prefetch([PREFETCH[first]]);
      BOOT = pre || await API.call('bootstrap');
      S = BOOT.constants.S; ACT = BOOT.constants.ACT;
      renderShell();
      route();
      setTimeout(function () { scrapReminder().catch(function () {}); }, 600);
      setTimeout(function () {
        API.prefetch(visibleNav().filter(function (n) { return n.id && PREFETCH[n.id]; }).map(function (n) { return PREFETCH[n.id]; }));
      }, 300);
    } catch (e) { toast(e.message, 'bad'); renderLogin(); }
  }
  function renderShell() {
    var u = BOOT.user;
    document.title = cfg.PORTAL_NAME || 'RMA Portal';
    app.innerHTML =
      '<div class="shell"><aside class="sidebar" id="sidebar"><div class="side-head">' + logoHtml() +
      '<div class="portal-name">' + esc(cfg.PORTAL_NAME || 'Netfox RMA Portal') + '</div></div>' +
      '<nav class="nav" id="nav" aria-label="Main"></nav>' +
      '<div class="side-foot">' + esc(cfg.COMPANY_NAME || '') + ' · Firewall excluded</div></aside>' +
      '<div class="main">' + '' +
      '<header class="topbar"><button type="button" class="btn ghost sm menu-btn" id="menuBtn" aria-label="Menu">☰</button>' +
      '<div class="title"><div class="crumb" id="crumb"></div><h1 id="pageTitle"></h1></div>' +
      '<div class="userchip"><div class="avatar" aria-hidden="true">' + esc((u.name || u.username).slice(0, 1).toUpperCase()) + '</div>' +
      '<div class="who"><b>' + esc(u.name) + '</b><span>' + esc(u.roleName) + '</span></div>' +
      '<button type="button" class="btn ghost sm" id="pwBtn">Password</button><button type="button" class="btn ghost sm" id="logoutBtn">Sign out</button></div></header>' +
      '<main class="content" id="view"></main></div></div>';
    renderNav();
    $('#logoutBtn').onclick = async function () { await API.logout(); BOOT = null; location.hash = ''; renderLogin(); };
    $('#pwBtn').onclick = changePassword;
    $('#menuBtn').onclick = function () { $('#sidebar').classList.toggle('open'); };
    ['input', 'change'].forEach(function (ev) { $('#view').addEventListener(ev, function (e) { if (e.target.matches('input, select, textarea')) viewDirty = true; }); });
  }
  function renderNav() {
    var cur = (location.hash || '#dashboard').slice(1).split('/')[0];
    var c = BOOT.counts || {};
    $('#nav').innerHTML = visibleNav().map(function (n) {
      if (n.grp) return '<div class="grp">' + esc(n.grp) + '</div>';
      var b = n.badge && c[n.badge] ? '<span class="badge">' + c[n.badge] + '</span>' : '';
      return '<a href="#' + n.id + '" class="' + (n.id === cur ? 'on' : '') + '"' + (n.id === cur ? ' aria-current="page"' : '') + '><span>' + esc(n.label) + '</span>' + b + '</a>';
    }).join('');
  }
  // Menu counts now come back with every save, so no extra call is needed.
  function refreshCounts() { if (BOOT) renderNav(); }
  window.onCounts = function (c) { if (BOOT) { BOOT.counts = c; renderNav(); } };
  var viewDirty = false, curView = null;
  // A list shown from memory changed on the server: redraw it, unless the user is typing or a form is open.
  window.onStaleData = function () {
    if (!BOOT || !curView || viewDirty || $('#modal-root').children.length) return;
    Promise.resolve(VIEWS[curView]($('#view'))).catch(function () {});
  };
  var PREFETCH = { dashboard: ['dashboard'], inward: ['inward.requestList'], rmain: ['rmain.list'], diagnosis: ['diag.list'], resolution: ['res.list'],
    rmaout: ['out.list'], dispatch: ['disp.lists'], service: ['svc.list'], stock: ['stock.report'], scrap: ['scrap.list', { all: false }],
    reports: ['report.cases', { scope: 'open', q: '' }] };
  var VIEWS = {};
  function route() {
    if (!BOOT) return;
    var id = (location.hash || '#dashboard').slice(1).split('/')[0] || 'dashboard';
    var item = NAV.filter(function (n) { return n.id === id; })[0];
    if (!item || !allowed(item)) { id = 'dashboard'; item = NAV[1]; }
    $('#sidebar') && $('#sidebar').classList.remove('open');
    $('#pageTitle').textContent = item.label;
    $('#crumb').textContent = esc(cfg.PORTAL_NAME || 'RMA Portal');
    renderNav();
    var view = $('#view');
    curView = id; viewDirty = false;
    view.innerHTML = '<div class="loading">Loading…</div>';
    Promise.resolve(VIEWS[id](view)).catch(function (e) { view.innerHTML = '<div class="note bad">' + esc(e.message) + '</div>'; });
  }
  window.addEventListener('hashchange', route);

  /* ================= Dashboard ================= */
  VIEWS.dashboard = async function (el) {
    var d = await API.call('dashboard');
    BOOT.counts = d.counts; renderNav();
    var k = d.kpi;
    function bars(obj) {
      var keys = Object.keys(obj), max = Math.max.apply(null, keys.map(function (x) { return obj[x]; }).concat([1]));
      if (!keys.length) return '<div class="empty">No open cases.</div>';
      return '<div class="bars">' + keys.map(function (x) {
        return '<div class="row"><span>' + esc(x) + '</span><div class="track"><div class="fill" style="width:' + Math.round(obj[x] / max * 100) + '%"></div></div><span class="num">' + obj[x] + '</span></div>';
      }).join('') + '</div>';
    }
    var work = [];
    var c = d.counts || {};
    [['inward', 'In your Request screen', 'inward'], ['rmain', 'Waiting for RMA In approval', 'rmain'], ['diagnosis', 'Waiting for diagnosis', 'diagnosis'],
     ['resolution', 'Waiting for resolution', 'resolution'], ['rmaout', 'Ready for RMA Out', 'rmaout'], ['dispatch', 'Outward / dispatch pending', 'dispatch'],
     ['service', 'Service items open', 'service'], ['scrap', 'Scrap to clear', 'scrap']].forEach(function (w) {
      if (c[w[0]]) work.push('<a class="btn ghost" href="#' + w[2] + '">' + c[w[0]] + ' · ' + esc(w[1]) + ' →</a>');
    });
    el.innerHTML =
      (work.length ? '<div class="card"><h2>Your work now</h2><div class="toolbar" style="margin:0">' + work.join('') + '</div></div>' : '') +
      '<div class="kpis">' +
      '<div class="kpi"><div class="l">Open RMA cases</div><div class="n">' + k.open + '</div></div>' +
      '<div class="kpi ' + (k.over6 ? 'alert' : '') + '"><div class="l">Pending more than ' + RMACore.PENDING_ALERT_DAYS + ' days</div><div class="n">' + k.over6 + '</div></div>' +
      '<div class="kpi"><div class="l">Waiting for spare / part</div><div class="n">' + k.waitingSpare + '</div></div>' +
      '<div class="kpi"><div class="l">Parts at vendor</div><div class="n">' + k.atVendor + '</div></div>' +
      '<div class="kpi"><div class="l">Scrap to clear</div><div class="n">' + k.scrapPending + '</div></div>' +
      '<div class="kpi"><div class="l">Closed this month</div><div class="n">' + k.closedThisMonth + '</div></div></div>' +
      '<div class="grid2"><div class="card"><h2>Open cases by status</h2>' + bars(d.byStatus) + '</div>' +
      '<div class="card"><h2>Open cases by age</h2>' + bars(d.ageing) + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Cases pending more than ' + RMACore.PENDING_ALERT_DAYS + ' days</h2>' +
      '<span class="hint">The RMA Head receives this list by email every day.</span></div>' +
      table([{ label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Age', render: function (r) { return age(r.ageDays); } },
        { label: 'Status', render: function (r) { return badge(r.status); } }, { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' },
        { label: 'Branch', key: 'branch' }, { label: 'Customer', key: 'customer' }], d.over6, { empty: 'No case is older than ' + RMACore.PENDING_ALERT_DAYS + ' days.' }) + '</div>' +
      '<div class="card"><h2>Standby stock</h2>' + table([{ label: 'Part model', key: 'partModel' }, { label: 'Type', key: 'partType' },
        { label: 'New', key: 'New', cls: 'num' }, { label: 'Serviced', key: 'Serviced', cls: 'num' }, { label: 'Issued', key: 'Issued', cls: 'num' },
        { label: 'Balance', cls: 'num', render: function (r) { return '<b>' + r.balance + '</b>'; } }], d.stock, { empty: 'No stock entered yet.' }) + '</div>';
  };

  /* ================= Product Inward ================= */
  var inwardTab = 'new';
  VIEWS.inward = async function (el) {
    var list = await API.call('inward.requestList');
    BOOT.counts.inward = list.length; renderNav();
    el.innerHTML = '<div class="tabs" role="tablist">' +
      '<button type="button" class="tab ' + (inwardTab === 'new' ? 'on' : '') + '" data-t="new">New inward</button>' +
      '<button type="button" class="tab ' + (inwardTab === 'req' ? 'on' : '') + '" data-t="req">Request screen' + (list.length ? '<span class="badge">' + list.length + '</span>' : '') + '</button></div><div id="tabBody"></div>';
    $$('.tab', el).forEach(function (t) { t.onclick = function () { inwardTab = t.dataset.t; VIEWS.inward(el); }; });
    if (inwardTab === 'new') inwardForm($('#tabBody', el)); else requestScreen($('#tabBody', el), list);
  };

  function productCard(i, p) {
    p = p || {};
    var cat = sel('category', M('Category'), p.category);
    var mdl = p.category && !models(p.category).length ? inp('model', p.model, { ph: 'Type the model no' }) :
      sel('model', p.category ? models(p.category) : [], p.model, { ph: p.category ? 'Select model' : 'Select Category first', dis: !p.category });
    return '<div class="product-card" data-product>' +
      '<h3>Product ' + (i + 1) + '</h3><div class="form-grid">' +
      F('RMA No', inp('rmaNo', 'Created on save', { ro: true }), { auto: true }) +
      F('Customer name', inp('customer', p.customer, { ph: 'Customer name' }), { req: true }) +
      field('Document type', chips('docType', M('DocType'), p.docType), { req: true }) +
      F('Document no', inp('docNo', p.docNo, { ph: 'DC / Invoice no' }), { req: true }) +
      F('Category', cat, { req: true }) +
      F('Model no', mdl, { req: true }) +
      F('Serial no', inp('serial', p.serial, { ph: 'Enter manually' }), { req: true }) +
      '<div class="field full" data-wrap="snwarn" hidden></div>' +
      F('Warranty status', sel('warranty', ['Under warranty', 'Out of warranty'], p.warranty), { req: true }) +
      F('Accessories received', sel('accReceived', ['Yes', 'No'], p.accReceived || 'No', { ph: false }), { req: true }) +
      field('Accessories (select all received)', chips('accessories', M('Accessories'), p.accessories), { full: true, wrap: 'acc' }) +
      F('Customer complaint', ta('complaint', p.complaint, { ph: 'What the customer reported' }), { req: true, full: true }) +
      '</div></div>';
  }
  function wireProduct(card) {
    var cat = $('[name=category]', card), mdl = $('[name=model]', card), acc = $('[name=accReceived]', card);
    var sn = $('[name=serial]', card), warn = $('[data-wrap=snwarn]', card), lastSn = null;
    async function checkSerial() {
      var v = sn.value.trim();
      if (v === lastSn) return; lastSn = v;
      if (!v) { warn.hidden = true; return; }
      try {
        var res = await API.call('inward.checkSerial', { serial: v });
        if (sn.value.trim() !== v) return;
        var html = res.replaced.map(function (x) {
          return '<div class="note warn"><b>⚠ Replaced device.</b> Serial <b>' + esc(x.unitSerial) + '</b> (' + esc(x.unitModel) + ') was given as a unit replacement against <b>' + esc(x.rmaNo) + '</b>' +
            ' (old device ' + esc(x.oldModel) + ' · ' + esc(x.oldSerial) + ', customer ' + esc(x.customer) + ').<br>' +
            esc(x.unitDocType) + ' no: <b>' + esc(x.unitInvoice) + '</b> · Date: <b>' + fmtDate(x.unitDate) + '</b>' + (x.approvedBy ? ' · Approved by ' + esc(x.approvedBy) : '') + '</div>';
        }).join('') + (res.previous.length ? '<div class="note info">This serial has come for RMA before: ' + res.previous.map(function (x) {
          return rmaLink(x.rmaNo) + ' (' + fmtDate(x.receivedDate) + ', ' + esc(x.status) + (x.action ? ' – ' + esc(x.action) : '') + ')';
        }).join(', ') + '</div>' : '');
        warn.innerHTML = html; warn.hidden = !html;
      } catch (e) {
        lastSn = null;
        warn.innerHTML = '<div class="note bad">Could not check this serial no against earlier replacements: ' + esc(e.message) + '</div>'; warn.hidden = false;
      }
    }
    sn.addEventListener('change', checkSerial);
    sn.addEventListener('blur', checkSerial);
    if (sn.value.trim()) checkSerial();
    cat.onchange = function () {
      var list = models(cat.value), free = cat.value && !list.length, el;
      if (free) {   // no model list for this category: type the model
        el = document.createElement('input'); el.type = 'text'; el.placeholder = 'Type the model no';
      } else {
        el = document.createElement('select');
        el.innerHTML = opts(list, '', cat.value ? 'Select model' : 'Select Category first');
        el.disabled = !cat.value;
      }
      el.name = 'model'; el.id = mdl.id; mdl.replaceWith(el); mdl = el;
    };
    function accState() {
      var on = acc.value === 'Yes', w = $('[data-wrap=acc]', card);
      w.classList.toggle('off', !on);
      $$('input[name=accessories]', w).forEach(function (c) { c.disabled = !on; if (!on) c.checked = false; });
    }
    acc.onchange = accState; accState();
  }
  function inwardForm(el) {
    var n = 1;
    el.innerHTML = '<div class="card"><h2>Batch details</h2><div class="form-grid" id="batch">' +
      F('Received date', inp('receivedDate', today(), { type: 'date', max: today() }), { req: true }) +
      F('Received from', sel('receivedFrom', M('ReceivedFrom'), ''), { req: true }) +
      F('Branch', sel('branch', M('Branch'), ''), { req: true }) +
      F('No. of products', inp('count', 1, { type: 'number', min: 1, max: 25, id: 'pcount' }), { req: true, hint: 'One RMA No is created for each product' }) +
      '</div></div><div id="products"></div>' +
      '<div class="actions"><button type="button" class="btn ghost" id="clearBtn">Clear form</button><button type="button" class="btn" id="saveInward">Request Inward</button></div>';
    var box = $('#products', el);
    function draw(keep) {
      var cur = keep ? $$('[data-product]', box).map(function (c) { return readForm(c); }) : [];
      box.innerHTML = '';
      for (var i = 0; i < n; i++) box.insertAdjacentHTML('beforeend', productCard(i, cur[i]));
      $$('[data-product]', box).forEach(wireProduct);
    }
    draw(false);
    $('#pcount').oninput = function () {
      var v = Math.max(1, Math.min(25, parseInt(this.value, 10) || 1));
      if (v !== n) { n = v; draw(true); }
    };
    $('#clearBtn').onclick = function () { inwardForm(el); };
    $('#saveInward').onclick = function () {
      var btn = this;
      run(btn, async function () {
        var batch = readForm($('#batch', el));
        var products = $$('[data-product]', box).map(function (c) { return readForm(c); });
        var res = await API.call('inward.saveDraft', { batch: batch, products: products });
        toast(res.created.length + ' product(s) added to the Request screen: ' + res.created.join(', '), 'ok');
        refreshCounts();
        inwardForm(el);
      });
    };
  }
  function requestScreen(el, list) {
    el.innerHTML = '<div class="card"><div class="card-head"><h2>Request screen</h2>' +
      '<button type="button" class="btn" id="sendBtn">Send to Service Engineer</button></div>' +
      '<p class="hint" style="margin-top:-6px">Verify the products, tick the ones to send and click Send. Drafts go out as one new Request No; rejected RMAs are resubmitted on their own Request No.</p>' +
      table([
        { label: '<input type="checkbox" id="allChk" aria-label="Select all">', render: function (r) { return '<input type="checkbox" class="rowChk" value="' + esc(r.rmaNo) + '" aria-label="Select ' + esc(r.rmaNo) + '" checked>'; } },
        { label: 'RMA No', key: 'rmaNo' },
        { label: 'Status', render: function (r) { return badge(r.status) + (r.rmaInReason ? '<div class="small" style="color:var(--bad);margin-top:4px">Reason: ' + esc(r.rmaInReason) + ' (' + esc(nameOf(r.rmaInBy)) + ')</div>' : ''); } },
        { label: 'Received', render: function (r) { return fmtDate(r.receivedDate); } }, { label: 'Branch', key: 'branch' }, { label: 'Customer', key: 'customer' },
        { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' }, { label: 'Warranty', key: 'warranty' },
        { label: '', render: function (r) { return '<button type="button" class="btn ghost sm" data-edit="' + esc(r.rmaNo) + '">Edit</button>' + (r.status === S.DRAFT ? '<button type="button" class="btn bad sm" data-del="' + esc(r.rmaNo) + '">Delete</button>' : ''); } }
      ], list, { empty: 'Nothing waiting. Add products in New inward.' }) + '</div>';
    var all = $('#allChk', el); if (all) { all.checked = true; all.onchange = function () { $$('.rowChk', el).forEach(function (c) { c.checked = all.checked; }); }; }
    $('#sendBtn', el).onclick = function () {
      var nos = $$('.rowChk:checked', el).map(function (c) { return c.value; });
      run(this, async function () {
        var r = await API.call('inward.send', { rmaNos: nos });
        toast((r.requestNo ? 'Request ' + r.requestNo : 'Resubmitted') + ' sent to engineers (' + r.count + ' RMA).', 'ok');
        refreshCounts(); VIEWS.inward($('#view'));
      });
    };
    $$('[data-del]', el).forEach(function (b) { b.onclick = function () {
      if (!confirm('Delete draft ' + b.dataset.del + '?')) return;
      run(b, async function () { await API.call('inward.delete', { rmaNo: b.dataset.del }); VIEWS.inward($('#view')); });
    }; });
    $$('[data-edit]', el).forEach(function (b) { b.onclick = function () {
      var r = list.filter(function (x) { return x.rmaNo === b.dataset.edit; })[0];
      modal({ title: 'Edit ' + r.rmaNo, wide: true, body: (r.rmaInReason ? '<div class="note bad">Rejected by ' + esc(nameOf(r.rmaInBy)) + ': ' + esc(r.rmaInReason) + '</div>' : '') +
        '<div class="form-grid">' + F('Received date', inp('receivedDate', r.receivedDate, { type: 'date' }), { req: true }) +
        F('Received from', sel('receivedFrom', M('ReceivedFrom'), r.receivedFrom), { req: true }) + F('Branch', sel('branch', M('Branch'), r.branch), { req: true }) + '</div><div style="height:12px"></div>' +
        productCard(0, r).replace('<h3>Product 1</h3>', ''),
        okText: 'Save changes', onOpen: function (b2) { wireProduct($('[data-product]', b2)); },
        onOk: async function (b2, close) {
          await API.call('inward.update', { rmaNo: r.rmaNo, fields: readForm(b2) });
          toast('Saved ' + r.rmaNo, 'ok'); close(); VIEWS.inward($('#view'));
        } });
    }; });
  }

  /* ================= RMA In ================= */
  VIEWS.rmain = async function (el) {
    var groups = await API.call('rmain.list');
    if (!groups.length) { el.innerHTML = '<div class="card"><div class="empty">No requests waiting for RMA In.</div></div>'; return; }
    el.innerHTML = '<p class="hint">Check each product physically received against the Request, then approve or reject it. Approved RMAs move to Diagnosis.</p>' +
      groups.map(function (g) {
        var q = g.request;
        return '<div class="card"><div class="card-head"><div><h2>Request ' + esc(q.requestNo) + '</h2><div class="hint">From ' + esc(q.receivedFrom || '') + ' · ' + esc(q.branch || '') +
          ' · received ' + fmtDate(q.receivedDate) + ' · sent by ' + esc(nameOf(q.createdBy)) + ' · ' + g.items.length + ' product(s)</div></div>' +
          '<button type="button" class="btn ok" data-allreq="' + esc(q.requestNo) + '">Approve all</button></div>' +
          table([{ label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Customer', key: 'customer' }, { label: 'Category', key: 'category' },
            { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' }, { label: 'Warranty', key: 'warranty' }, { label: 'Complaint', key: 'complaint' },
            { label: 'Accessories', render: function (r) { return r.accReceived === 'Yes' ? esc(r.accessories) : 'None'; } },
            { label: '', render: function (r) { return '<button type="button" class="btn ok sm" data-ap="' + esc(r.rmaNo) + '">Approve</button><button type="button" class="btn bad sm" data-rj="' + esc(r.rmaNo) + '">Reject</button>'; } }
          ], g.items) + '</div>';
      }).join('');
    function after() { refreshCounts(); VIEWS.rmain(el); }
    $$('[data-ap]', el).forEach(function (b) { b.onclick = function () { run(b, async function () { await API.call('rmain.decide', { rmaNo: b.dataset.ap, approve: true }); toast(b.dataset.ap + ' approved → Diagnosis', 'ok'); after(); }); }; });
    $$('[data-rj]', el).forEach(function (b) { b.onclick = function () { askReason('Reject ' + b.dataset.rj, async function (reason) { await API.call('rmain.decide', { rmaNo: b.dataset.rj, approve: false, reason: reason }); toast(b.dataset.rj + ' rejected – sent back to coordinator'); after(); }); }; });
    $$('[data-allreq]', el).forEach(function (b) { b.onclick = function () {
      var g = groups.filter(function (x) { return x.request.requestNo === b.dataset.allreq; })[0];
      run(b, async function () { var r = await API.call('rmain.approveMany', { rmaNos: g.items.map(function (x) { return x.rmaNo; }) }); toast(r.count + ' RMA approved', 'ok'); after(); });
    }; });
  };

  /* ================= Diagnosis ================= */
  VIEWS.diagnosis = async function (el) {
    var list = await API.call('diag.list');
    el.innerHTML = '<div class="card"><h2>Pending RMA list</h2>' + table([
      { label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Age', render: function (r) { return age(r.ageDays); } },
      { label: 'Status', render: function (r) { return badge(r.status); } }, { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' },
      { label: 'Warranty', key: 'warranty' }, { label: 'Complaint', key: 'complaint' },
      { label: '', render: function (r) { return '<button type="button" class="btn sm" data-ed="' + esc(r.rmaNo) + '">Edit</button>'; } }
    ], list, { empty: 'No RMA waiting for diagnosis.' }) + '</div>';
    $$('[data-ed]', el).forEach(function (b) { b.onclick = function () { diagForm(list.filter(function (r) { return r.rmaNo === b.dataset.ed; })[0], el); }; });
  };
  var RULE_TEXT = {};
  function ruleText(d) {
    var special = ' Unit replacement only as a special case, with Sales Person / RMA Head / Director approval and remarks.';
    if (d.fullDeviceBurnt === 'Yes') return d.warranty === 'Under warranty' ?
      'Full Device Burnt (under warranty): Return as-is or Scrap – straight to RMA Out.' + special :
      'Full Device Burnt (out of warranty): Return as-is or Scrap only – straight to RMA Out.';
    var issue = d.mbStatus === 'Issue' || d.smpsStatus === 'Issue' || (d.otherFault && d.otherFault !== 'None');
    if (d.fullDeviceBurnt === 'No' && d.mbStatus && d.smpsStatus && d.otherFault && !issue) return 'No fault found: Return as-is, straight to RMA Out.';
    if (!issue || !d.spareAvailable) return 'Answer the questions above to see the allowed actions.';
    if (d.spareAvailable === 'No') return d.warranty === 'Under warranty' ?
      'Under warranty + no spare: Unit replacement → Resolution, wait for spare / part from service (stays in Diagnosis), or Return as-is / Scrap → RMA Out.' :
      'Out of warranty + no spare: Return as-is or Scrap – straight to RMA Out.';
    return d.warranty === 'Under warranty' ? 'Under warranty + spare available: repair with a part from stock → Resolution.' : 'Out of warranty + spare available: chargeable repair, if the customer agrees → Resolution.';
  }
  function diagForm(r, listEl) {
    var spares = RMACore.issueCategory(r.category);
    function issueSection() {
      return field('Issues found (' + r.category + ')', chips('issues', issueList(r.category, r.model), r.issues), { req: true, full: true }) +
        (spares.length === 1 ? F('Spare available', inp('spareAvailable', spares[0], { ro: true }), { auto: true, hint: 'Always No for ' + r.category }) :
          F('Spare available', sel('spareAvailable', spares, r.spareAvailable), { req: true })) +
        F('Action', inp('actionShow', '', { ro: true }), { auto: true });
    }
    var body = '<div class="note info"><b>' + esc(r.rmaNo) + '</b> · ' + esc(r.category) + ' · ' + esc(r.model) + ' · ' + esc(r.serial) + ' · <b>' + esc(r.warranty) + '</b> (from Inward)<br>Complaint: ' + esc(r.complaint) + '</div>' +
      '<h3 class="sec">1 · Physical examination <span class="hint">(before diagnosis)</span></h3><div class="form-grid">' +
      field('Check points – tick “No issues”, or every issue found', chips('physicalCheck', [RMACore.NO_ISSUES].concat(M('PhysicalCheck')), r.physicalCheck), { req: true, full: true, wrap: 'pc' }) +
      F('Physical examination remarks', ta('physicalRemarks', r.physicalRemarks, { ph: 'Describe the issues found (dent location, tampered sticker, etc.)' }), { full: true, wrap: 'prem', hint: 'Required when an issue is ticked' }) +
      field('Photos', '<div class="photos" id="phList"></div><label class="btn ghost sm upl"><input type="file" id="phInput" accept="image/*" multiple hidden> + Add photos</label>',
        { req: true, full: true, hint: '1 or more photos (max ' + RMACore.PHOTO_MAX_COUNT + '). Each photo is reduced to 100 KB automatically.' }) +
      '</div><h3 class="sec">2 · Diagnosis</h3>' +
      '<div class="form-grid">' +
      F('Checked date', inp('checkedDate', r.checkedDate || today(), { type: 'date', max: today() }), { req: true }) +
      F('Checked by', inp('cb', BOOT.user.name, { ro: true }), { auto: true }) +
      (spares ? issueSection() :
      F('Full Device Burnt', sel('fullDeviceBurnt', ['No', 'Yes'], r.fullDeviceBurnt), { req: true }) +
      F('Motherboard status', sel('mbStatus', ['Working', 'Issue'], r.mbStatus), { req: true, wrap: 'fault' }) +
      F('SMPS status', sel('smpsStatus', ['Working', 'Issue'], r.smpsStatus), { req: true, wrap: 'fault' }) +
      F('Other fault', sel('otherFault', M('OtherFault'), r.otherFault), { req: true, wrap: 'fault' }) +
      F('Spare available', sel('spareAvailable', ['Yes', 'No'], r.spareAvailable), { req: true, wrap: 'spare', hint: 'Shown only when there is an issue' }) +
      F('Action', sel('action', [], ''), { req: true, full: true, wrap: 'action' }) +
      F('Scrap reason', sel('scrapReason', M('ScrapReason'), r.scrapReason), { req: true, full: true, wrap: 'scrap', hint: 'Copied automatically to the Scrap Register' }) +
      F('Unit replacement approved by', sel('unitApprovedBy', RMACore.UNIT_APPROVERS, r.unitApprovedBy), { req: true, wrap: 'unit' }) +
      F('Approver name', inp('unitApproverName', r.unitApproverName, { ph: 'Name of the person who approved' }), { req: true, wrap: 'unit' }) +
      F('Approval remarks', ta('unitRemarks', r.unitRemarks, { ph: 'Why this special unit replacement is approved' }), { req: true, full: true, wrap: 'unit' })) +
      '</div><div class="note warn" id="ruleNote"></div>';
    var kept = String(r.physicalPhotos || '').split('\n').filter(Boolean), added = [];
    modal({ title: 'Diagnosis · ' + r.rmaNo, wide: true, body: body, okText: 'Save diagnosis',
      onOpen: function (b) {
        var NO = RMACore.NO_ISSUES;
        function pcState() {
          var boxes = $$('input[name=physicalCheck]', b), none = boxes.filter(function (x) { return x.value === NO; })[0];
          var anyIssue = boxes.some(function (x) { return x !== none && x.checked; });
          none.disabled = anyIssue;
          boxes.forEach(function (x) { if (x !== none) { x.disabled = none.checked; if (none.checked) x.checked = false; } });
          var lab = $('[data-wrap=prem] label', b);
          lab.innerHTML = 'Physical examination remarks' + (anyIssue ? ' <span class="req">*</span>' : '');
        }
        $$('input[name=physicalCheck]', b).forEach(function (x) { x.addEventListener('change', pcState); });
        pcState();
        function drawPhotos() {
          var all = kept.map(function (u) { return { u: u, k: 1 }; }).concat(added.map(function (u) { return { u: u, k: 0 }; }));
          $('#phList', b).innerHTML = all.map(function (p, i) {
            return '<div class="ph"><img src="' + esc(photoSrc(p.u)) + '" alt="Photo ' + (i + 1) + '"><button type="button" aria-label="Remove photo ' + (i + 1) + '" data-rm="' + i + '">×</button>' +
              (p.k ? '' : '<span>' + Math.round(dataBytes(p.u) / 1024) + ' KB</span>') + '</div>';
          }).join('') || '<span class="hint">No photo yet</span>';
          $$('[data-rm]', b).forEach(function (x) { x.onclick = function () {
            var i = +x.dataset.rm; if (i < kept.length) kept.splice(i, 1); else added.splice(i - kept.length, 1); drawPhotos();
          }; });
        }
        drawPhotos();
        $('#phInput', b).onchange = async function () {
          var files = Array.prototype.slice.call(this.files); this.value = '';
          for (var i = 0; i < files.length; i++) {
            if (kept.length + added.length >= RMACore.PHOTO_MAX_COUNT) { toast('Maximum ' + RMACore.PHOTO_MAX_COUNT + ' photos', 'bad'); break; }
            try { added.push(await compressImage(files[i], RMACore.PHOTO_MAX_BYTES)); } catch (e) { toast(e.message, 'bad'); }
          }
          drawPhotos();
        };
        function upd() {
          var d = readForm(b); d.warranty = r.warranty; d.category = r.category;
          if (spares) {
            var a = RMACore.allowedActions(d)[0] || '';
            $('[name=actionShow]', b).value = a || 'Choose Spare available';
            $('#ruleNote', b).textContent = r.category + ': tick every issue found. ' +
              (spares.length === 1 ? 'Spare is never available – the case goes to Resolution as a Unit replacement.' :
                'Spare available Yes → Repair, No → Unit replacement. Both go to Resolution.');
            return;
          }
          var burnt = d.fullDeviceBurnt === 'Yes';
          $$('[data-wrap=fault]', b).forEach(function (w) { w.hidden = burnt || !d.fullDeviceBurnt; });
          var issue = d.mbStatus === 'Issue' || d.smpsStatus === 'Issue' || (d.otherFault && d.otherFault !== 'None');
          var faultsDone = burnt || (d.mbStatus && d.smpsStatus && d.otherFault);
          $('[data-wrap=spare]', b).hidden = burnt || !faultsDone || !issue;
          var ready = d.fullDeviceBurnt && (burnt || (faultsDone && (!issue || d.spareAvailable)));
          if (!issue) d.spareAvailable = '';
          var acts = ready ? RMACore.allowedActions(d) : [];
          var actSel = $('[name=action]', b), cur = actSel.value || r.action;
          actSel.innerHTML = opts(acts, acts.indexOf(cur) >= 0 ? cur : (acts.length === 1 ? acts[0] : ''), acts.length ? 'Select action' : 'Complete the questions first');
          actSel.disabled = !acts.length;
          $('[data-wrap=scrap]', b).hidden = actSel.value !== ACT.SCRAP;
          var needAppr = actSel.value === ACT.UNIT && RMACore.unitNeedsApproval(d);
          $$('[data-wrap=unit]', b).forEach(function (w) { w.hidden = !needAppr; });
          $('#ruleNote', b).textContent = ruleText(d);
        }
        $$('select, input', b).forEach(function (x) { x.addEventListener('change', upd); });
        upd();
      },
      onOk: async function (b, close) {
        var f = readForm(b);
        f.photos = added; f.keepPhotos = kept.join('\n');
        if (added.length) toast('Uploading ' + added.length + ' photo(s)…');
        var res = await API.call('diag.save', { rmaNo: r.rmaNo, fields: f });
        toast(r.rmaNo + ' → ' + res.status, 'ok'); close(); refreshCounts(); VIEWS.diagnosis($('#view'));
      } });
  }

  /* ================= Resolution ================= */
  VIEWS.resolution = async function (el) {
    var list = await API.call('res.list');
    el.innerHTML = '<div class="card"><h2>Cases to resolve</h2>' + table([
      { label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Age', render: function (r) { return age(r.ageDays); } },
      { label: 'Action', key: 'action' }, { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' },
      { label: 'Diagnosis', render: function (r) { return r.issues ? esc(r.issues) : 'MB ' + esc(r.mbStatus) + ' · SMPS ' + esc(r.smpsStatus) + ' · ' + esc(r.otherFault); } },
      { label: '', render: function (r) { return '<button type="button" class="btn sm" data-ed="' + esc(r.rmaNo) + '">Edit</button>'; } }
    ], list, { empty: 'No case waiting for resolution.' }) + '</div>';
    $$('[data-ed]', el).forEach(function (b) { b.onclick = function () { resForm(list.filter(function (r) { return r.rmaNo === b.dataset.ed; })[0]); }; });
  };
  async function resForm(r) {
    var unit = r.action === ACT.UNIT, stock = [];
    if (!unit) { try { stock = (await API.call('stock.report')).summary.filter(function (s) { return s.balance > 0; }); } catch (e) {} }
    var body = '<div class="note info"><b>' + esc(r.rmaNo) + '</b> · ' + esc(r.model) + ' · ' + esc(r.serial) + '<br>Action: <b>' + esc(r.action) + '</b>' +
      (r.issues ? '<br>Issues: <b>' + esc(r.issues) + '</b>' : '') +
      (unit && r.unitApprovedBy ? '<br>Special approval: <b>' + esc(r.unitApprovedBy) + ' – ' + esc(r.unitApproverName) + '</b> · ' + esc(r.unitRemarks) : '') + '</div>';
    if (unit) {
      body += '<div class="form-grid">' + F('Unit replacement model', models(r.category).length ? sel('unitModel', models(r.category), r.unitModel || r.model) : inp('unitModel', r.unitModel || r.model, { ph: 'Type the model no' }), { req: true }) +
        F('New device serial no', inp('x1', 'Entered by coordinator', { dis: true })) + F('Invoice / DC no', inp('x2', 'Entered by coordinator', { dis: true })) +
        F('Invoice / DC date', inp('x3', 'Entered by coordinator', { dis: true })) +
        F('Fault description', ta('diagFault', r.diagFault, { ph: 'Describe the fault found in the device' }), { req: true, full: true,
          hint: 'Shown at Dispatch; used as the scrap reason if the old device is scrapped' }) + '</div>' +
        '<div class="note warn">Select the replacement model and complete the case. The coordinator enters the new device serial no, Invoice/DC no and date, and the old device status (Return as-is or Scrap) at Product Dispatch.</div>';
    } else {
      var need = RMACore.partsNeeded(r);
      if (!need.length) need = [{ key: 'part', part: '', fixed: false, from: 'Part' }];
      body += '<div class="note">Diagnosis: ' + (r.issues ? 'Issues <b>' + esc(r.issues) + '</b>. ' :
        'Motherboard <b>' + esc(r.mbStatus) + '</b> · SMPS <b>' + esc(r.smpsStatus) + '</b> · Other fault <b>' + esc(r.otherFault) + '</b>. ') +
        'One entry per faulty part (' + need.length + ').</div>';
      body += need.map(function (n, i) {
        var partCtl = n.fixed ? F('Part replaced', inp('partReplaced', n.part, { ro: true }), { auto: true, req: true }) :
          n.free ? F('Part replaced', inp('partReplaced', n.part, { ph: 'Type the part, e.g. Fuse' }), { req: true, hint: 'Suggested from the issue – change it if needed' }) :
          F('Part replaced', sel('partReplaced', RMACore.PART_TYPES.concat(n.key === 'other' ? [RMACore.NO_PART] : []), n.part), { req: true });
        return '<div class="product-card" data-part="' + i + '"><h3>Part ' + (i + 1) + ' · ' + esc(n.from) + '</h3><div class="form-grid">' + partCtl +
          F('Part source', sel('partSource', ['New', 'Standby'], ''), { req: true, wrap: 'pd' }) +
          F('Take from standby stock', sel('stockPartModel', [], ''), { req: true, wrap: 'stock', hint: 'Stock reduces by 1 automatically' }) +
          F('New part model + serial', inp('partModelSerial', '', { ph: 'e.g. Hi-Powered120W-52V-L · SN' }), { req: true, wrap: 'pd' }) +
          F('Faulty part goes to', sel('faultyGoesTo', ['Service', 'Scrap'], ''), { req: true, wrap: 'pd' }) +
          F('Faulty part model + serial / PCB no', inp('faultyPartSerial', ''), { req: true, wrap: 'pd' }) +
          F('Fault description', ta('faultDescription', '', { ph: 'Carried to the Service Request or Scrap Register' }), { req: true, full: true, wrap: 'pd' }) +
          '</div><div class="note info" data-go></div></div>';
      }).join('');
    }
    modal({ title: 'Resolution · ' + r.rmaNo, wide: true, body: body, okText: 'Complete & close the case',
      leftText: '← Back to Diagnosis',
      onLeft: async function (b, close) {
        if (!confirm('Send ' + r.rmaNo + ' back to Diagnosis to edit the details?')) return;
        await API.call('res.back', { rmaNo: r.rmaNo });
        toast(r.rmaNo + ' moved back to Diagnosis', 'ok'); close(); refreshCounts(); location.hash = '#diagnosis';
      },
      onOpen: function (b) {
        if (unit) return;
        $$('[data-part]', b).forEach(function (card) {
          var stockSel = $('[name=stockPartModel]', card), lastType = null;
          function upd() {
            var f = readForm(card), none = f.partReplaced === RMACore.NO_PART;
            $$('[data-wrap=pd]', card).forEach(function (w) { w.hidden = none; });
            $('[data-wrap=stock]', card).hidden = none || f.partSource !== 'Standby';
            if (f.partReplaced !== lastType) {           // standby stock list for this part type only
              lastType = f.partReplaced;
              var list = stock.filter(function (x) { return !f.partReplaced || x.partType === f.partReplaced; });
              if (!list.length) list = stock;            // part type not recorded on the stock entry: show all
              stockSel.innerHTML = opts(list.map(function (x) { return x.partModel; }), '', list.length ? 'Select stock item' : 'No ' + (f.partReplaced || '') + ' standby stock');
            }
            $('[data-go]', card).textContent = none ? 'No part replaced for this fault.' :
              f.faultyGoesTo === 'Service' ? 'On save a Service Request is created for the coordinator with this fault description.' :
              f.faultyGoesTo === 'Scrap' ? 'On save the faulty part is added to the Scrap Register with this fault description as the reason.' : 'Choose where the faulty part goes.';
          }
          stockSel.onchange = function () { var m = $('[name=partModelSerial]', card); if (this.value && !m.value) m.value = this.value; };
          $$('select', card).forEach(function (x) { x.addEventListener('change', upd); }); upd();
        });
      },
      onOk: async function (b, close) {
        var fields = unit ? readForm(b) : { parts: $$('[data-part]', b).map(function (c) { return readForm(c); }) };
        await API.call('res.save', { rmaNo: r.rmaNo, fields: fields });
        toast(r.rmaNo + ' completed → RMA Out', 'ok'); close(); refreshCounts(); VIEWS.resolution($('#view'));
      } });
  }

  /* ================= RMA Out ================= */
  VIEWS.rmaout = async function (el) {
    var list = await API.call('out.list');
    el.innerHTML = '<div class="card"><div class="card-head"><h2>Finished cases</h2><button type="button" class="btn" id="outBtn">Request Outward</button></div>' +
      '<p class="hint" style="margin-top:-6px">Tick the cases handed back to the coordinator, check the status and send the Outward Request (email to the coordinator).</p>' +
      table([
        { label: '<input type="checkbox" id="allChk" aria-label="Select all" checked>', render: function (r) { return '<input type="checkbox" class="rowChk" value="' + esc(r.rmaNo) + '" checked aria-label="Select ' + esc(r.rmaNo) + '">'; } },
        { label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Request', key: 'requestNo' }, { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' },
        { label: 'Action', key: 'action' },
        { label: 'Status', render: function (r) { return '<select class="outSt" data-r="' + esc(r.rmaNo) + '" aria-label="Status for ' + esc(r.rmaNo) + '">' + opts(['Ready to dispatch', 'Unit replacement', 'Scrap', 'Service'], r.outStatus, false) + '</select>'; } },
        { label: 'Coordinator remark', render: function (r) { return r.status === S.OUT_REJ ? '<span style="color:var(--bad)">Rejected: ' + esc(r.outReason) + '</span>' : ''; } }
      ], list, { empty: 'No finished case waiting for RMA Out.' }) + '</div>';
    var all = $('#allChk', el); if (all) all.onchange = function () { $$('.rowChk', el).forEach(function (c) { c.checked = all.checked; }); };
    $('#outBtn', el).onclick = function () {
      var items = $$('.rowChk:checked', el).map(function (c) { return { rmaNo: c.value, outStatus: $('.outSt[data-r="' + c.value + '"]', el).value }; });
      run(this, async function () { var r = await API.call('out.request', { items: items }); toast(r.count + ' case(s) sent as Outward Request', 'ok'); refreshCounts(); VIEWS.rmaout(el); });
    };
  };

  /* ================= Product Dispatch ================= */
  var dispTab = 'out';
  VIEWS.dispatch = async function (el) {
    var d = await API.call('disp.lists');
    el.innerHTML = '<div class="tabs"><button type="button" class="tab ' + (dispTab === 'out' ? 'on' : '') + '" data-t="out">Outward requests' + (d.outward.length ? '<span class="badge">' + d.outward.length + '</span>' : '') + '</button>' +
      '<button type="button" class="tab ' + (dispTab === 'pend' ? 'on' : '') + '" data-t="pend">Dispatch pending' + (d.pending.length ? '<span class="badge">' + d.pending.length + '</span>' : '') + '</button></div><div id="tb"></div>';
    $$('.tab', el).forEach(function (t) { t.onclick = function () { dispTab = t.dataset.t; VIEWS.dispatch(el); }; });
    var tb = $('#tb', el);
    if (dispTab === 'out') {
      tb.innerHTML = '<div class="card"><p class="hint" style="margin-top:0">Check the material received from the engineer against each request. Approve to move it to Dispatch pending; reject with a reason to send it back.</p>' + table([
        { label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'From', render: function (r) { return esc(nameOf(r.outRequestedBy)); } },
        { label: 'Status', render: function (r) { return badge(r.outStatus); } }, { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' }, { label: 'Customer', key: 'customer' },
        { label: '', render: function (r) { return '<button type="button" class="btn ok sm" data-ap="' + esc(r.rmaNo) + '">Approve</button><button type="button" class="btn bad sm" data-rj="' + esc(r.rmaNo) + '">Reject</button>'; } }
      ], d.outward, { empty: 'No outward request waiting.' }) + '</div>';
      $$('[data-ap]', tb).forEach(function (b) { b.onclick = function () { run(b, async function () { await API.call('disp.decide', { rmaNo: b.dataset.ap, approve: true }); toast(b.dataset.ap + ' approved → Dispatch pending', 'ok'); refreshCounts(); VIEWS.dispatch(el); }); }; });
      $$('[data-rj]', tb).forEach(function (b) { b.onclick = function () { askReason('Reject outward ' + b.dataset.rj, async function (reason) { await API.call('disp.decide', { rmaNo: b.dataset.rj, approve: false, reason: reason }); toast(b.dataset.rj + ' sent back to engineer'); refreshCounts(); VIEWS.dispatch(el); }); }; });
    } else {
      tb.innerHTML = '<div class="card">' + table([
        { label: 'RMA No', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Status', render: function (r) { return badge(r.outStatus); } },
        { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' }, { label: 'Customer', key: 'customer' },
        { label: 'Return to', render: function (r) { return esc(r.receivedFrom + ' · ' + r.branch); } },
        { label: '', render: function (r) { return '<button type="button" class="btn sm" data-ed="' + esc(r.rmaNo) + '">Edit</button>'; } }
      ], d.pending, { empty: 'Nothing waiting for dispatch.' }) + '</div>';
      $$('[data-ed]', tb).forEach(function (b) { b.onclick = function () { dispForm(d.pending.filter(function (r) { return r.rmaNo === b.dataset.ed; })[0], el); }; });
    }
  };
  function dispForm(r, el) {
    var unit = r.outStatus === 'Unit replacement' || r.action === ACT.UNIT, scrap = r.outStatus === 'Scrap';
    var body = '<div class="note info"><b>' + esc(r.rmaNo) + '</b> · ' + esc(r.model) + ' · ' + esc(r.serial) + ' · ' + esc(r.customer) + ' · status <b>' + esc(r.outStatus) + '</b>' + (r.diagFault ? '<br>Fault: ' + esc(r.diagFault) : '') + '</div>' +
      (scrap ? '<div class="note warn">This product was scrapped. No return is needed – save to close the case. Return date and DC no are optional.</div>' : '') +
      '<div class="form-grid">' + F('Return date', inp('returnDate', today(), { type: 'date' }), { req: !scrap }) +
      F('Return to', inp('returnTo', scrap ? 'Scrapped – not returned' : r.receivedFrom + ' · ' + r.branch, { ro: scrap }), { auto: true }) +
      (unit ? '' : F('DC no', inp('dcNo', '', { ph: 'Enter manually' }), { req: !scrap })) + '</div>' +
      (unit ? '<h2 style="margin-top:18px">Unit replacement (special case)</h2>' +
        (r.unitApprovedBy ? '<div class="note info">Approved by ' + esc(r.unitApprovedBy) + ' – ' + esc(r.unitApproverName) + ' · ' + esc(r.unitRemarks) + '</div>' : '') +
        '<div class="form-grid">' + F('Replaced model no', inp('um', r.unitModel, { ro: true }), { auto: true }) +
        F('New device serial no', inp('unitSerial', ''), { req: true }) +
        F('Invoice / DC', sel('unitDocType', ['Invoice', 'DC'], ''), { req: true }) +
        F('Invoice / DC no', inp('unitInvoice', ''), { req: true }) +
        F('Invoice / DC date', inp('unitDate', today(), { type: 'date' }), { req: true }) +
        F('Old device status', sel('oldDeviceStatus', [ACT.RETURN, ACT.SCRAP], ''), { req: true, hint: 'Scrap adds the old device to the Scrap Register automatically' }) + '</div>' : '') +
      '<div class="note info">Saving closes your half of the case. It is fully closed because the engineer’s half closed when you approved the Outward Request.</div>';
    modal({ title: 'Dispatch · ' + r.rmaNo, wide: true, body: body, okText: 'Dispatch & close',
      onOk: async function (b, close) {
        var res = await API.call('disp.save', { rmaNo: r.rmaNo, fields: readForm(b) });
        toast(r.rmaNo + ' → ' + res.status, 'ok'); close(); refreshCounts(); VIEWS.dispatch(el);
      } });
  }

  /* ================= Service Entry ================= */
  var svcTab = 'req';
  VIEWS.service = async function (el) {
    var all = await API.call('svc.list'), edit = can('coordinator');
    var req = all.filter(function (s) { return s.status === 'Requested'; }), app2 = all.filter(function (s) { return s.status === 'Approved'; }),
      atv = all.filter(function (s) { return s.status === 'At vendor'; });
    function tab(id, label, n) { return '<button type="button" class="tab ' + (svcTab === id ? 'on' : '') + '" data-t="' + id + '">' + label + (n ? '<span class="badge">' + n + '</span>' : '') + '</button>'; }
    el.innerHTML = '<div class="tabs">' + tab('req', 'Service Request', req.length) + tab('send', 'Service Send', app2.length) + tab('ret', 'Service Return', atv.length) + tab('all', 'History', 0) + '</div><div id="tb"></div>';
    $$('.tab', el).forEach(function (t) { t.onclick = function () { svcTab = t.dataset.t; VIEWS.service(el); }; });
    var tb = $('#tb', el), reload = function () { refreshCounts(); VIEWS.service(el); };
    var base = [{ label: 'Service ID', key: 'serviceId' }, { label: 'RMA No', render: function (s) { return rmaLink(s.rmaNo); } },
      { label: 'Product', key: 'productModelSerial' }, { label: 'Part', render: function (s) { return esc(s.partType + ' · ' + s.partModelSerial); } }, { label: 'Fault', key: 'faultDescription' }];
    if (svcTab === 'req') {
      tb.innerHTML = '<div class="card"><p class="hint" style="margin-top:0">Raised automatically when Resolution sends a faulty part to Service. Approve to move it to Service Send.</p>' +
        table(base.concat([{ label: 'Raised by', render: function (s) { return esc(nameOf(s.createdBy)); } },
          { label: '', render: function (s) { return edit ? '<button type="button" class="btn ok sm" data-ap="' + esc(s.serviceId) + '">Approve</button><button type="button" class="btn bad sm" data-rj="' + esc(s.serviceId) + '">Reject</button>' : ''; } }]), req, { empty: 'No service request waiting.' }) + '</div>';
      $$('[data-ap]', tb).forEach(function (b) { b.onclick = function () { run(b, async function () { await API.call('svc.decide', { serviceId: b.dataset.ap, approve: true }); toast(b.dataset.ap + ' approved', 'ok'); reload(); }); }; });
      $$('[data-rj]', tb).forEach(function (b) { b.onclick = function () { askReason('Reject ' + b.dataset.rj, async function (reason) { await API.call('svc.decide', { serviceId: b.dataset.rj, approve: false, reason: reason }); reload(); }); }; });
    } else if (svcTab === 'send') {
      tb.innerHTML = '<div class="card"><div class="card-head"><h2>Ready to send</h2>' + (edit ? '<button type="button" class="btn ghost" id="newOut">+ New out request</button>' : '') + '</div>' +
        table([{ label: '<input type="checkbox" id="allChk" aria-label="Select all">', render: function (s) { return '<input type="checkbox" class="rowChk" value="' + esc(s.serviceId) + '" aria-label="Select ' + esc(s.serviceId) + '">'; } }].concat(base), app2, { empty: 'Nothing approved for sending.' }) +
        (edit && app2.length ? '<div class="form-grid" id="sendForm" style="margin-top:16px">' + F('Vendor', sel('vendor', M('Vendor'), M('Vendor')[0]), { req: true }) +
          F('Send date', inp('sendDate', today(), { type: 'date' }), { req: true }) + F('DC no', inp('dcNo', ''), { req: true }) + '</div>' +
          '<div class="actions"><button type="button" class="btn" id="sendBtn">Send to vendor</button></div>' : '') + '</div>';
      var allc = $('#allChk', tb); if (allc) allc.onchange = function () { $$('.rowChk', tb).forEach(function (c) { c.checked = allc.checked; }); };
      var sb = $('#sendBtn', tb);
      if (sb) sb.onclick = function () {
        var f = readForm($('#sendForm', tb)); f.ids = $$('.rowChk:checked', tb).map(function (c) { return c.value; });
        run(sb, async function () { var r = await API.call('svc.send', f); toast(r.count + ' part(s) sent to ' + f.vendor, 'ok'); reload(); });
      };
      var no = $('#newOut', tb);
      if (no) no.onclick = function () {
        modal({ title: 'New out request', body: '<div class="form-grid">' + F('Switch model + serial', inp('productModelSerial', '')) +
          F('Part type', sel('partType', M('PartType'), ''), { req: true }) + F('Part model + serial / PCB no', inp('partModelSerial', ''), { req: true }) +
          F('Fault description', ta('faultDescription', ''), { req: true, full: true }) + '</div>', okText: 'Add',
          onOk: async function (b, close) { var r = await API.call('svc.newOut', { fields: readForm(b) }); toast(r.serviceId + ' added', 'ok'); close(); reload(); } });
      };
    } else if (svcTab === 'ret') {
      tb.innerHTML = '<div class="card">' + table([{ label: 'Service ID', key: 'serviceId' }, { label: 'Part', render: function (s) { return esc(s.partType + ' · ' + s.partModelSerial); } },
        { label: 'Vendor', key: 'vendor' }, { label: 'Sent', render: function (s) { return fmtDate(s.sendDate); } }, { label: 'DC no', key: 'sendDc' },
        { label: 'Days at vendor', render: function (s) { return age(s.daysAtVendor || 0); } },
        { label: '', render: function (s) { return edit ? '<button type="button" class="btn sm" data-res="' + esc(s.serviceId) + '">Result</button>' : ''; } }], atv, { empty: 'Nothing at the vendor.' }) + '</div>';
      $$('[data-res]', tb).forEach(function (b) { b.onclick = function () { svcResult(atv.filter(function (s) { return s.serviceId === b.dataset.res; })[0], reload); }; });
    } else {
      var cols = [{ label: 'Service ID', key: 'serviceId' }, { label: 'RMA No', key: 'rmaNo' }, { label: 'Status', key: 'status' }, { label: 'Part', key: 'partModelSerial' },
        { label: 'Vendor', key: 'vendor' }, { label: 'Sent', key: 'sendDate' }, { label: 'Returned', key: 'returnDate' }, { label: 'Charge', key: 'serviceCharge' }, { label: 'Remarks', key: 'remarks' }];
      tb.innerHTML = '<div class="card"><div class="card-head"><h2>All service records</h2><button type="button" class="btn ghost" id="csv">Export CSV</button></div>' +
        table(cols.map(function (c) { return c.key === 'status' ? { label: c.label, render: function (s) { return badge(s.status); } } : c; }), all.slice().reverse()) + '</div>';
      $('#csv', tb).onclick = function () { exportCsv('service', cols, all); };
    }
  };
  function svcResult(s, reload) {
    var body = '<div class="note info"><b>' + esc(s.serviceId) + '</b> · ' + esc(s.partType) + ' · ' + esc(s.partModelSerial) + ' · at ' + esc(s.vendor) + ' since ' + fmtDate(s.sendDate) + '</div><div class="form-grid">' +
      F('Result', sel('result', ['Working', 'Scrap', 'Still at vendor'], ''), { req: true, full: true }) +
      F('Return date', inp('returnDate', today(), { type: 'date' }), { req: true }) + F('Vendor Inv / DC no', inp('vendorInvDc', ''), { req: true }) +
      F('Service charge (₹)', inp('serviceCharge', '', { type: 'number', min: 0 })) + F('Remarks', ta('remarks', ''), { full: true }) + '</div><div class="note" id="rn"></div>';
    modal({ title: 'Service Return · ' + s.serviceId, body: body, okText: 'Save result',
      onOpen: function (b) {
        function upd() {
          var r = $('[name=result]', b).value, still = r === 'Still at vendor';
          ['returnDate', 'vendorInvDc', 'serviceCharge', 'remarks'].forEach(function (n) { $('[name=' + n + ']', b).disabled = !r || still || (n === 'serviceCharge' && r === 'Scrap'); });
          var note = $('#rn', b);
          note.className = 'note ' + (r === 'Working' ? 'ok' : r === 'Scrap' ? 'bad' : 'info');
          note.textContent = r === 'Working' ? 'Working: the part is added to standby stock as Serviced automatically.' :
            r === 'Scrap' ? 'Scrap: service charge is disabled; the Remarks are the scrap reason and go to the Scrap Register (required).' :
            still ? 'Still at vendor: nothing to enter; the part stays in the ageing list.' : 'Choose the result.';
        }
        $('[name=result]', b).onchange = upd; upd();
      },
      onOk: async function (b, close) {
        var f = readForm(b); f.serviceId = s.serviceId;
        if (f.result === 'Still at vendor') { close(); return; }
        var r = await API.call('svc.return', f); toast(s.serviceId + ' → ' + r.status, 'ok'); close(); reload();
      } });
  }

  /* ================= Stock ================= */
  var stockTab = 'add';
  VIEWS.stock = async function (el) {
    var edit = can('engineer');
    if (!edit) stockTab = 'rep';
    el.innerHTML = '<div class="tabs">' + (edit ? '<button type="button" class="tab ' + (stockTab === 'add' ? 'on' : '') + '" data-t="add">Add New Stock</button>' : '') +
      '<button type="button" class="tab ' + (stockTab === 'rep' ? 'on' : '') + '" data-t="rep">Stock Report</button></div><div id="tb"></div>';
    $$('.tab', el).forEach(function (t) { t.onclick = function () { stockTab = t.dataset.t; VIEWS.stock(el); }; });
    var tb = $('#tb', el);
    if (stockTab === 'add') {
      tb.innerHTML = '<div class="card"><h2>Add new stock (monthly purchase)</h2><div class="form-grid" id="sf">' +
        F('Stock In ID', inp('id', 'Created on save', { ro: true }), { auto: true }) + F('Received date', inp('receivedDate', today(), { type: 'date' }), { req: true }) +
        F('Received Inv / DC no', inp('invDc', ''), { req: true }) + F('Part type', sel('partType', M('PartType'), ''), { req: true }) +
        F('Part model / PCB version', inp('partModel', '', { ph: 'e.g. PCB-S22-24GP2G2S-V1.0' }), { req: true }) +
        F('Compatible switch', sel('compatibleSwitch', allModels(), ''), { req: true }) + F('Qty', inp('qty', 1, { type: 'number', min: 1 }), { req: true }) + '</div>' +
        '<div class="note info">Serviced parts are added automatically when Service Return says Working. Parts used in Resolution (Standby) are deducted automatically.</div>' +
        '<div class="actions"><button type="button" class="btn" id="saveStock">Save</button></div></div>';
      $('#saveStock', tb).onclick = function () { run(this, async function () { var r = await API.call('stock.add', { fields: readForm($('#sf', tb)) }); toast(r.stockInId + ' saved', 'ok'); VIEWS.stock(el); }); };
    } else {
      var d = await API.call('stock.report');
      var cols = [{ label: 'Part model', key: 'partModel' }, { label: 'Part type', key: 'partType' }, { label: 'Compatible switch', key: 'compatibleSwitch' },
        { label: 'New in', key: 'New', cls: 'num' }, { label: 'Serviced in', key: 'Serviced', cls: 'num' }, { label: 'Issued', key: 'Issued', cls: 'num' }, { label: 'Balance', key: 'balance', cls: 'num' }];
      tb.innerHTML = '<div class="card"><div class="card-head"><h2>Balance by part (New vs Serviced)</h2><button type="button" class="btn ghost" id="csv">Export CSV</button></div>' + table(cols, d.summary, { empty: 'No stock yet.' }) + '</div>' +
        '<div class="card"><h2>Recent stock movements</h2>' + table([{ label: 'ID', key: 'stockInId' }, { label: 'Type', render: function (s) { return badge(s.type); } }, { label: 'Date', render: function (s) { return fmtDate(s.receivedDate); } },
          { label: 'Part model', key: 'partModel' }, { label: 'Qty', key: 'qty', cls: 'num' }, { label: 'Inv / DC / Ref', render: function (s) { return esc(s.invDc || s.refNo); } }, { label: 'By', render: function (s) { return esc(nameOf(s.createdBy)); } }], d.entries) + '</div>';
      $('#csv', tb).onclick = function () { exportCsv('stock', cols, d.summary); };
    }
  };

  /* ================= Scrap ================= */
  var scrapAll = false;
  VIEWS.scrap = async function (el) {
    var list = await API.call('scrap.list', { all: scrapAll }), SC = RMACore.SCR, DAYS = RMACore.SCRAP_DISPOSAL_DAYS;
    var eng = can('engineer'), head = can('rmahead');
    function canTick(s) {
      return (eng && ((s.status === SC.PENDING && s.daysInScrap >= DAYS) || s.status === SC.APPROVED)) || (head && s.status === SC.REQ);
    }
    function days(s) {
      if (s.status === SC.CLEARED) return '<span class="muted">' + s.daysInScrap + ' d</span>';
      var left = DAYS - s.daysInScrap;
      return s.daysInScrap >= DAYS ? '<b class="age-hot">' + s.daysInScrap + ' d</b><div class="small" style="color:var(--bad)">Due for disposal</div>' :
        '<b>' + s.daysInScrap + ' d</b><div class="small muted">' + left + ' d to go</div>';
    }
    function stat(s) {
      var cls = s.status === SC.APPROVED ? 'ok' : s.status === SC.REQ ? 'warn' : s.status === SC.CLEARED ? 'grey' : (s.daysInScrap >= DAYS ? 'bad' : 'warn');
      var out = '<span class="st ' + cls + '">' + esc(s.status) + '</span>';
      if (s.status === SC.REQ) out += '<div class="small muted">' + esc(s.disposalReqNo) + ' · by ' + esc(nameOf(s.disposalReqBy)) + '</div>';
      if (s.status === SC.APPROVED) out += '<div class="small muted">by ' + esc(nameOf(s.disposalBy)) + ' · ' + fmtDate(s.disposalAt) + '</div>';
      if (s.status === SC.PENDING && s.disposalRemark) out += '<div class="small" style="color:var(--bad)">Rejected by ' + esc(nameOf(s.disposalBy)) + ': ' + esc(s.disposalRemark) + '</div>';
      return out;
    }
    var due = list.filter(function (s) { return s.status === SC.PENDING && s.daysInScrap >= DAYS; }).length;
    var reqd = list.filter(function (s) { return s.status === SC.REQ; }).length;
    var appr = list.filter(function (s) { return s.status === SC.APPROVED; }).length;
    var btns = '<button type="button" class="btn ghost" id="toggle">' + (scrapAll ? 'Hide cleared' : 'Show cleared too') + '</button>' +
      (eng ? '<button type="button" class="btn" id="reqBtn">Send disposal request to RMA Head</button><button type="button" class="btn ok" id="clearBtn">Clear scrap (approved)</button>' : '') +
      (head ? '<button type="button" class="btn ok" id="apBtn">Approve selected</button><button type="button" class="btn bad" id="rjBtn">Reject selected</button>' : '');
    var notes = (eng && due ? '<div class="note warn">' + due + ' item(s) are ' + DAYS + '+ days in scrap. Tick them and click <b>Send disposal request to RMA Head</b>.</div>' : '') +
      (eng && appr ? '<div class="note ok">' + appr + ' item(s) approved for disposal. Dispose of them, tick and click <b>Clear scrap</b>.</div>' : '') +
      (head && reqd ? '<div class="note info">' + reqd + ' item(s) waiting for your approval. Tick them and click <b>Approve selected</b> or <b>Reject selected</b>.</div>' : '');
    el.innerHTML = '<div class="card"><div class="card-head"><h2>' + (scrapAll ? 'All scrap records' : 'Scrap register') + '</h2><div class="toolbar" style="margin:0">' + btns + '</div></div>' +
      '<p class="hint" style="margin-top:-6px">Entries arrive automatically from Diagnosis, Resolution and Service Return. After ' + DAYS + ' days in scrap the engineer sends them to the RMA Head; approved items are then disposed of and cleared.</p>' + notes +
      table([
        { label: '<input type="checkbox" id="allChk" aria-label="Select all">', render: function (s) { return canTick(s) ? '<input type="checkbox" class="rowChk" value="' + esc(s.scrapId) + '" data-st="' + esc(s.status) + '" aria-label="Select ' + esc(s.scrapId) + '">' : ''; } },
        { label: 'Scrap ID', key: 'scrapId' }, { label: 'Source', key: 'source' }, { label: 'Record no', render: function (s) { return s.source === 'RMA' ? rmaLink(s.sourceNo) : esc(s.sourceNo); } },
        { label: 'Item', key: 'itemType' }, { label: 'Model + serial', key: 'modelSerial' }, { label: 'Scrap reason', key: 'reason' },
        { label: 'Received', render: function (s) { return fmtDate(s.receivedDate); } }, { label: 'Days in scrap', render: days }, { label: 'Status', render: stat },
        { label: '', render: function (s) { return eng && s.status === SC.PENDING ? '<button type="button" class="btn ghost sm" data-ed="' + esc(s.scrapId) + '">Edit</button>' : ''; } }
      ], list.slice().sort(function (a, b) { return b.daysInScrap - a.daysInScrap; }), { empty: 'No scrap waiting.' }) + '</div>';
    function picked(st) { return $$('.rowChk:checked', el).filter(function (c) { return !st || c.dataset.st === st; }).map(function (c) { return c.value; }); }
    function reload() { refreshCounts(); VIEWS.scrap(el); }
    $('#toggle', el).onclick = function () { scrapAll = !scrapAll; VIEWS.scrap(el); };
    var allc = $('#allChk', el); if (allc) allc.onchange = function () { $$('.rowChk', el).forEach(function (c) { c.checked = allc.checked; }); };
    var rb = $('#reqBtn', el);
    if (rb) rb.onclick = function () {
      var ids = picked(SC.PENDING);
      if (!ids.length) { toast('Tick the items that are ' + DAYS + '+ days in scrap', 'bad'); return; }
      run(rb, async function () { var r = await API.call('scrap.requestDisposal', { ids: ids }); toast(r.requestNo + ': ' + r.count + ' item(s) sent to RMA Head', 'ok'); reload(); });
    };
    var cb = $('#clearBtn', el);
    if (cb) cb.onclick = function () {
      var ids = picked(SC.APPROVED);
      if (!ids.length) { toast('Tick items approved for disposal', 'bad'); return; }
      if (!confirm('Clear ' + ids.length + ' disposed item(s)? They leave this list but stay in reports.')) return;
      run(cb, async function () { var r = await API.call('scrap.clear', { ids: ids }); toast(r.count + ' item(s) cleared', 'ok'); reload(); });
    };
    var ab = $('#apBtn', el);
    if (ab) ab.onclick = function () {
      var ids = picked(SC.REQ);
      if (!ids.length) { toast('Tick the requests to approve', 'bad'); return; }
      run(ab, async function () { var r = await API.call('scrap.decideDisposal', { ids: ids, approve: true }); toast(r.count + ' item(s) approved for disposal', 'ok'); reload(); });
    };
    var jb = $('#rjBtn', el);
    if (jb) jb.onclick = function () {
      var ids = picked(SC.REQ);
      if (!ids.length) { toast('Tick the requests to reject', 'bad'); return; }
      askReason('Reject ' + ids.length + ' disposal request(s)', async function (reason) {
        var r = await API.call('scrap.decideDisposal', { ids: ids, approve: false, reason: reason }); toast(r.count + ' item(s) rejected – sent back to engineer'); reload();
      });
    };
    $$('[data-ed]', el).forEach(function (b) { b.onclick = function () {
      var s = list.filter(function (x) { return x.scrapId === b.dataset.ed; })[0];
      modal({ title: 'Edit ' + s.scrapId, body: '<div class="form-grid">' + F('Item type', sel('itemType', ['Device', 'Board', 'SMPS', 'SFP', 'Other'], s.itemType), { req: true }) +
        F('Scrap reason', ta('reason', s.reason), { req: true, full: true, hint: 'Filled from the RMA / Service entry; can be edited but not left blank' }) + '</div>', okText: 'Save',
        onOk: async function (b2, close) { var f = readForm(b2); f.scrapId = s.scrapId; await API.call('scrap.update', f); close(); VIEWS.scrap(el); } });
    }; });
  };

  // On opening the portal, an engineer is reminded of scrap that is 60+ days old (once per sign-in).
  async function scrapReminder() {
    if (!BOOT || !BOOT.scrapDue || role() !== 'engineer') return;
    var key = 'netfox-scrap-reminder-' + BOOT.user.username;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
    var SC = RMACore.SCR, DAYS = RMACore.SCRAP_DISPOSAL_DAYS;
    var due = (await API.call('scrap.list', { all: false })).filter(function (s) { return s.status === SC.PENDING && s.daysInScrap >= DAYS; });
    if (!due.length || $('#modal-root').children.length) return;
    modal({ title: due.length + ' scrap item(s) are ' + DAYS + '+ days old', wide: true, okText: 'Send request to RMA Head', cancelText: 'Later',
      body: '<div class="note warn">These items have been in scrap for ' + DAYS + ' days or more. Send them to the RMA Head for disposal approval.</div>' +
        table([{ label: '<input type="checkbox" id="remAll" checked aria-label="Select all">', render: function (s) { return '<input type="checkbox" class="remChk" value="' + esc(s.scrapId) + '" checked aria-label="Select ' + esc(s.scrapId) + '">'; } },
          { label: 'Scrap ID', key: 'scrapId' }, { label: 'Item', key: 'itemType' }, { label: 'Model + serial', key: 'modelSerial' }, { label: 'Reason', key: 'reason' },
          { label: 'Days in scrap', render: function (s) { return '<b class="age-hot">' + s.daysInScrap + ' d</b>'; } }], due),
      onOpen: function (b) { $('#remAll', b).onchange = function () { var on = this.checked; $$('.remChk', b).forEach(function (c) { c.checked = on; }); }; },
      onOk: async function (b, close) {
        var ids = $$('.remChk:checked', b).map(function (c) { return c.value; });
        if (!ids.length) throw new Error('Tick at least one item');
        var r = await API.call('scrap.requestDisposal', { ids: ids });
        toast(r.requestNo + ': ' + r.count + ' item(s) sent to RMA Head', 'ok'); close(); refreshCounts();
        if ((location.hash || '').indexOf('#scrap') === 0) VIEWS.scrap($('#view'));
      } });
  }

  /* ================= Reports ================= */
  var repTab = 'rma', repScope = 'open', repQ = '';
  VIEWS.reports = async function (el) {
    var showParts = ['rmahead', 'superadmin', 'coordinator'].indexOf(role()) >= 0 || role() === 'engineer';
    el.innerHTML = '<div class="tabs"><button type="button" class="tab ' + (repTab === 'rma' ? 'on' : '') + '" data-t="rma">RMA cases</button>' +
      (showParts ? '<button type="button" class="tab ' + (repTab === 'svc' ? 'on' : '') + '" data-t="svc">Pending service</button><button type="button" class="tab ' + (repTab === 'scr' ? 'on' : '') + '" data-t="scr">Pending scrap</button>' : '') +
      '</div><div id="tb"></div>';
    $$('.tab', el).forEach(function (t) { t.onclick = function () { repTab = t.dataset.t; VIEWS.reports(el); }; });
    var tb = $('#tb', el);
    if (repTab === 'rma') {
      var rows = await API.call('report.cases', { scope: repScope, q: repQ });
      var cols = [{ label: 'RMA No', key: 'rmaNo', render: function (r) { return rmaLink(r.rmaNo); } }, { label: 'Request', key: 'requestNo' },
        { label: 'Age (days)', key: 'ageDays', render: function (r) { return age(r.ageDays); } }, { label: 'Status', key: 'status', render: function (r) { return badge(r.status); } },
        { label: 'Received', key: 'receivedDate', render: function (r) { return fmtDate(r.receivedDate); } }, { label: 'Branch', key: 'branch' }, { label: 'Customer', key: 'customer' },
        { label: 'Model', key: 'model' }, { label: 'Serial no', key: 'serial' }, { label: 'Warranty', key: 'warranty' }, { label: 'Action', key: 'action' },
        { label: 'RMA In by', key: 'rmaInBy', render: function (r) { return esc(nameOf(r.rmaInBy)); }, csv: function (r) { return nameOf(r.rmaInBy); } },
        { label: 'Engineer', key: 'checkedBy', render: function (r) { return esc(nameOf(r.checkedBy)); }, csv: function (r) { return nameOf(r.checkedBy); } },
        { label: 'Coordinator', key: 'createdBy', render: function (r) { return esc(nameOf(r.createdBy)); }, csv: function (r) { return nameOf(r.createdBy); } }];
      tb.innerHTML = '<div class="card"><div class="toolbar"><select id="scope" aria-label="Which cases">' +
        opts([['open', 'Open cases'], ['over6', 'Pending more than 6 days'], ['closed', 'Closed cases'], ['all', 'All cases']].map(function (x) { return x[1]; }), { open: 'Open cases', over6: 'Pending more than 6 days', closed: 'Closed cases', all: 'All cases' }[repScope], false) +
        '</select><input id="q" type="search" placeholder="Search RMA, serial, model, customer…" value="' + esc(repQ) + '" aria-label="Search">' +
        '<button type="button" class="btn ghost" id="go">Search</button><span style="flex:1"></span><span class="hint">' + rows.length + ' case(s)' + (['rmahead', 'superadmin'].indexOf(role()) < 0 ? ' · your own data' : '') + '</span>' +
        '<button type="button" class="btn ghost" id="csv">Export CSV</button><button type="button" class="btn ghost" onclick="window.print()">Print</button></div>' + table(cols, rows, { empty: 'No cases match.' }) + '</div>';
      var map = { 'Open cases': 'open', 'Pending more than 6 days': 'over6', 'Closed cases': 'closed', 'All cases': 'all' };
      $('#scope', tb).onchange = function () { repScope = map[this.value]; VIEWS.reports(el); };
      $('#go', tb).onclick = function () { repQ = $('#q', tb).value; VIEWS.reports(el); };
      $('#q', tb).onkeydown = function (e) { if (e.key === 'Enter') { repQ = this.value; VIEWS.reports(el); } };
      $('#csv', tb).onclick = function () { exportCsv('rma-cases-' + repScope, cols, rows); };
    } else if (repTab === 'svc') {
      var sv = (await API.call('svc.list')).filter(function (s) { return ['Requested', 'Approved', 'At vendor'].indexOf(s.status) >= 0; });
      var c2 = [{ label: 'Service ID', key: 'serviceId' }, { label: 'RMA No', key: 'rmaNo' }, { label: 'Status', key: 'status' }, { label: 'Part', key: 'partModelSerial' },
        { label: 'Vendor', key: 'vendor' }, { label: 'Sent', key: 'sendDate' }, { label: 'Days at vendor', key: 'daysAtVendor' }, { label: 'Fault', key: 'faultDescription' }];
      tb.innerHTML = '<div class="card"><div class="card-head"><h2>' + sv.length + ' open service item(s)</h2><button type="button" class="btn ghost" id="csv">Export CSV</button></div>' + table(c2, sv, { empty: 'No open service items.' }) + '</div>';
      $('#csv', tb).onclick = function () { exportCsv('pending-service', c2, sv); };
    } else {
      var sc = await API.call('scrap.list', {});
      var c3 = [{ label: 'Scrap ID', key: 'scrapId' }, { label: 'Source', key: 'source' }, { label: 'Record no', key: 'sourceNo' }, { label: 'Item', key: 'itemType' },
        { label: 'Model + serial', key: 'modelSerial' }, { label: 'Reason', key: 'reason' }, { label: 'Received', key: 'receivedDate' }];
      tb.innerHTML = '<div class="card"><div class="card-head"><h2>' + sc.length + ' scrap item(s) waiting for disposal</h2><button type="button" class="btn ghost" id="csv">Export CSV</button></div>' + table(c3, sc, { empty: 'No pending scrap.' }) + '</div>';
      $('#csv', tb).onclick = function () { exportCsv('pending-scrap', c3, sc); };
    }
  };

  /* ================= Users & settings ================= */
  VIEWS.users = async function (el) {
    var users = await API.call('users.list');
    el.innerHTML = '<div class="card"><div class="card-head"><h2>Users</h2><button type="button" class="btn" id="addU">+ Add user</button></div>' +
      table([{ label: 'Username', key: 'username' }, { label: 'Name', key: 'name' }, { label: 'Role', key: 'roleName' }, { label: 'Email', key: 'email' },
        { label: 'Active', render: function (u) { return u.active ? badge('Active') : badge('Disabled'); } },
        { label: '', render: function (u) { return '<button type="button" class="btn ghost sm" data-ed="' + esc(u.username) + '">Edit</button><button type="button" class="btn ghost sm" data-pw="' + esc(u.username) + '">Reset password</button>' +
          (u.username === BOOT.user.username ? '' : '<button type="button" class="btn bad sm" data-del="' + esc(u.username) + '">Delete</button>'); } }], users) +
      '<p class="hint">The RMA Head must have an email address to receive the daily list of cases pending more than ' + RMACore.PENDING_ALERT_DAYS + ' days. Engineers and coordinators need one for request and rejection emails.</p></div>' +
      '<div class="card"><div class="card-head"><h2>Daily pending alert</h2><button type="button" class="btn ghost" id="alertNow">Send now</button></div><p class="hint" style="margin:0">Sent automatically every day to all RMA Head users. Use “Send now” to test it.</p></div>' +
      '<div class="card"><h2>Dropdown lists (masters)</h2><p class="hint" style="margin:0">Categories, models, branches, vendors, accessories and reasons are kept in the <b>Masters</b> tab of the Google Sheet (columns: type, value, parent). Add a row there and it appears in the portal after the next sign-in.</p></div>' +
      '';
    function userForm(u) {
      var isNew = !u; u = u || { active: true };
      modal({ title: isNew ? 'Add user' : 'Edit ' + u.username, body: '<div class="form-grid">' +
        F('Username', inp('username', u.username, { ro: !isNew, ph: 'e.g. gayathri' }), { req: true }) + F('Full name', inp('name', u.name), { req: true }) +
        F('Role', sel('role', Object.keys(RMACore.ROLES), u.role), { req: true, hint: 'superadmin · rmahead · coordinator · engineer' }) + F('Email', inp('email', u.email, { type: 'email' })) +
        (isNew ? F('Password', inp('password', '', { type: 'password' }), { req: true }) : '') +
        F('Status', sel('active', ['Active', 'Disabled'], u.active ? 'Active' : 'Disabled', { ph: false })) + '</div>', okText: 'Save',
        onOk: async function (b, close) { var f = readForm(b); f.active = f.active !== 'Disabled'; await API.call('users.save', { fields: f }); toast('User saved', 'ok'); close(); VIEWS.users(el); } });
    }
    $('#addU', el).onclick = function () { userForm(null); };
    $$('[data-ed]', el).forEach(function (b) { b.onclick = function () { userForm(users.filter(function (u) { return u.username === b.dataset.ed; })[0]); }; });
    $$('[data-del]', el).forEach(function (b) { b.onclick = function () {
      var x = users.filter(function (u) { return u.username === b.dataset.del; })[0];
      modal({ title: 'Delete user ' + x.username, okText: 'Delete user', okClass: 'bad',
        body: '<div class="note bad">Delete <b>' + esc(x.name) + '</b> (' + esc(x.username) + ', ' + esc(x.roleName) + ')? They are signed out and can no longer log in. ' +
          'Cases they handled keep their username in the history. This cannot be undone.</div>' +
          '<p class="hint">To block someone only for a while, use <b>Edit → Status: Disabled</b> instead.</p>',
        onOk: async function (b2, close) { await API.call('users.delete', { username: x.username }); toast('User ' + x.username + ' deleted', 'ok'); close(); VIEWS.users(el); } });
    }; });
    $$('[data-pw]', el).forEach(function (b) { b.onclick = function () {
      modal({ title: 'Reset password · ' + b.dataset.pw, body: F('New password', inp('password', '', { type: 'password' }), { req: true, hint: 'At least 6 characters' }), okText: 'Reset',
        onOk: async function (b2, close) { await API.call('users.resetPassword', { username: b.dataset.pw, password: $('input', b2).value }); toast('Password reset', 'ok'); close(); } });
    }; });
    $('#alertNow', el).onclick = function () { run(this, async function () { var r = await API.call('alert.runNow'); toast(r.sent ? 'Alert sent: ' + r.count + ' case(s)' : 'Not sent – ' + (r.count ? 'no RMA Head email set' : 'no case older than 6 days')); }); };
  };

  /* ================= case detail & password ================= */
  async function viewCase(no) {
    try {
      var d = await API.call('rma.get', { rmaNo: no }), r = d.rma;
      function kv(pairs) { return '<div class="kv">' + pairs.filter(function (p) { return p[1]; }).map(function (p) { return '<div><b>' + esc(p[0]) + '</b>' + esc(p[1]) + '</div>'; }).join('') + '</div>'; }
      var body = '<div class="toolbar">' + badge(r.status) + '<span class="hint">Age ' + r.ageDays + ' days · Request ' + esc(r.requestNo || '—') + '</span></div>' +
        '<h2>Inward</h2>' + kv([['Received', fmtDate(r.receivedDate)], ['From', r.receivedFrom], ['Branch', r.branch], ['Customer', r.customer], ['Document', r.docType + ' ' + r.docNo],
          ['Category', r.category], ['Model', r.model], ['Serial no', r.serial], ['Warranty', r.warranty], ['Accessories', r.accReceived === 'Yes' ? r.accessories : 'None'], ['Complaint', r.complaint], ['Coordinator', nameOf(r.createdBy)]]) +
        (r.rmaInBy ? '<h2 style="margin-top:16px">RMA In</h2>' + kv([['By', nameOf(r.rmaInBy)], ['At', fmtDate(r.rmaInAt)], ['Reject reason', r.rmaInReason]]) : '') +
        (r.physicalCheck ? '<h2 style="margin-top:16px">Physical examination</h2>' + kv([['Check points', r.physicalCheck], ['Remarks', r.physicalRemarks]]) + photoLinks(r.physicalPhotos) : '') +
        (r.checkedBy ? '<h2 style="margin-top:16px">Diagnosis</h2>' + kv([['Checked', fmtDate(r.checkedDate)], ['By', nameOf(r.checkedBy)], ['Issues', r.issues], ['Full Device Burnt', r.fullDeviceBurnt], ['Motherboard', r.mbStatus],
          ['SMPS', r.smpsStatus], ['Other fault', r.otherFault], ['Spare available', r.spareAvailable], ['Action', r.action], ['Scrap reason', r.scrapReason],
          ['Unit approved by', r.unitApprovedBy ? r.unitApprovedBy + ' – ' + r.unitApproverName : ''], ['Approval remarks', r.unitRemarks]]) : '') +
        (r.resolvedBy && r.partsJson ? '<h2 style="margin-top:16px">Resolution</h2>' + kv([['By', nameOf(r.resolvedBy)], ['At', fmtDate(r.resolvedAt)]]) +
          table([{ label: 'For', key: 'from' }, { label: 'Part replaced', key: 'partReplaced' }, { label: 'Source', key: 'partSource' }, { label: 'New part', key: 'partModelSerial' },
            { label: 'Faulty part', key: 'faultyPartSerial' }, { label: 'Goes to', key: 'faultyGoesTo' }, { label: 'Fault description', key: 'faultDescription' }], JSON.parse(r.partsJson)) : '') +
        (r.resolvedBy && !r.partsJson ? '<h2 style="margin-top:16px">Resolution</h2>' + kv([['By', nameOf(r.resolvedBy)], ['Part replaced', r.partReplaced], ['Part model + serial', r.partModelSerial], ['Part source', r.partSource],
          ['Faulty part goes to', r.faultyGoesTo], ['Fault description', r.faultDescription], ['Faulty part', r.faultyPartSerial], ['Unit model', r.unitModel], ['Fault description', r.diagFault]]) : '') +
        (r.outRequestedBy ? '<h2 style="margin-top:16px">Outward & dispatch</h2>' + kv([['Outward by', nameOf(r.outRequestedBy)], ['Out status', r.outStatus], ['Approved by', nameOf(r.outApprovedBy)], ['Reject reason', r.outReason],
          ['Return date', fmtDate(r.returnDate)], ['Return to', r.returnTo], ['DC no', r.dcNo], ['New device serial', r.unitSerial], ['Invoice / DC', (r.unitDocType ? r.unitDocType + ' ' : '') + (r.unitInvoice || '')], ['Invoice / DC date', fmtDate(r.unitDate)],
          ['Old device status', r.oldDeviceStatus], ['Closed', fmtDate(r.closedAt)]]) : '') +
        (d.service.length ? '<h2 style="margin-top:16px">Service</h2>' + table([{ label: 'Service ID', key: 'serviceId' }, { label: 'Status', render: function (s) { return badge(s.status); } }, { label: 'Part', key: 'partModelSerial' }, { label: 'Vendor', key: 'vendor' }], d.service) : '') +
        (d.log.length ? '<h2 style="margin-top:16px">History</h2><ul class="timeline">' + d.log.map(function (l) { return '<li><b>' + esc(String(l.at).replace('T', ' ').slice(0, 16)) + '</b> · ' + esc(nameOf(l.user) || 'System') + ' · ' + esc(l.action) + (l.detail ? ' · ' + esc(l.detail) : '') + '</li>'; }).join('') + '</ul>' : '');
      modal({ title: r.rmaNo + ' · ' + r.model, wide: true, body: body, cancelText: 'Close' });
    } catch (e) { toast(e.message, 'bad'); }
  }
  function changePassword() {
    modal({ title: 'Change password', body: '<div class="form-grid">' + F('Current password', inp('oldPassword', '', { type: 'password' }), { req: true }) +
      F('New password', inp('newPassword', '', { type: 'password' }), { req: true, hint: 'At least 6 characters' }) + '</div>', okText: 'Change',
      onOk: async function (b, close) { await API.call('me.changePassword', readForm(b)); toast('Password changed', 'ok'); close(); } });
  }

  /* ================= start ================= */
  if (API.hasToken()) boot(); else renderLogin();
})();
