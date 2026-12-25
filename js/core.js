/*
 * Netfox RMA Portal – business logic (shared).
 * The SAME file runs in two places:
 *   1. Google Apps Script backend (copied as Core.gs) – data lives in Google Sheets.
 *   2. Browser demo mode – data lives in localStorage.
 * It talks to storage only through the `db` adapter:
 *   db.all(table) -> [rowObj]       db.insert(table, obj)
 *   db.update(table, keyField, keyValue, patch)
 *   db.remove(table, keyField, keyValue)
 *   db.mail(to, subject, body)      db.uuid()
 *   db.saveFile(name, mime, base64) -> url   (optional; demo keeps the data URL)
 *   db.cache = { get(key), put(key, value, seconds), remove(key) }   (optional; speeds up log-in checks)
 */
var RMACore = (function () {
  'use strict';

  var SCHEMA = {
    Users: ['username', 'name', 'role', 'email', 'passwordHash', 'active', 'createdAt'],
    Sessions: ['token', 'username', 'expires'],
    Requests: ['requestNo', 'createdAt', 'createdBy', 'receivedDate', 'receivedFrom', 'branch', 'noOfProducts', 'sentAt', 'acceptedBy'],
    RMA: ['rmaNo', 'requestNo', 'status', 'createdAt', 'createdBy', 'receivedDate', 'receivedFrom', 'branch', 'customer',
      'docType', 'docNo', 'category', 'model', 'serial', 'warranty', 'complaint', 'accReceived', 'accessories',
      'rmaInBy', 'rmaInAt', 'rmaInReason',
      'checkedDate', 'checkedBy', 'fullDeviceBurnt', 'mbStatus', 'smpsStatus', 'otherFault', 'spareAvailable', 'action', 'scrapReason',
      'partReplaced', 'partModelSerial', 'partSource', 'faultyGoesTo', 'faultDescription', 'faultyPartSerial', 'partsJson', 'issues', 'diagFault',
      'unitModel', 'unitSerial', 'unitInvoice', 'unitDate', 'resolvedBy', 'resolvedAt',
      'outStatus', 'outRequestedBy', 'outRequestedAt', 'outApprovedBy', 'outApprovedAt', 'outReason',
      'returnDate', 'returnTo', 'dcNo', 'dispatchedBy', 'dispatchedAt',
      'engineerClosed', 'coordinatorClosed', 'closedAt', 'updatedAt',
      'unitApprovedBy', 'unitApproverName', 'unitRemarks', 'unitDocType', 'oldDeviceStatus',
      'physicalCheck', 'physicalRemarks', 'physicalPhotos'],
    Service: ['serviceId', 'rmaNo', 'status', 'createdAt', 'createdBy', 'productModelSerial', 'partType', 'partModelSerial',
      'faultDescription', 'decidedBy', 'decidedAt', 'rejectReason', 'vendor', 'sendDate', 'sendDc',
      'returnDate', 'vendorInvDc', 'serviceCharge', 'remarks', 'result', 'returnedBy'],
    Stock: ['stockInId', 'type', 'receivedDate', 'invDc', 'partType', 'partModel', 'compatibleSwitch', 'qty', 'refNo', 'createdBy', 'createdAt'],
    Scrap: ['scrapId', 'source', 'sourceNo', 'itemType', 'modelSerial', 'reason', 'receivedDate', 'status', 'createdBy', 'clearedBy', 'clearedAt',
      'disposalReqNo', 'disposalReqBy', 'disposalReqAt', 'disposalBy', 'disposalAt', 'disposalRemark'],
    Masters: ['type', 'value', 'parent'],
    Log: ['at', 'user', 'action', 'ref', 'detail']
  };

  var ROLES = { superadmin: 'Superadmin', rmahead: 'RMA Head', coordinator: 'Coordinator', engineer: 'Service Engineer' };

  var S = {
    DRAFT: 'Draft',
    RMAIN: 'Pending RMA In',
    RMAIN_REJ: 'RMA In Rejected',
    DIAG: 'Pending Diagnosis',
    WAIT_SPARE: 'Pending – Waiting for spare',
    WAIT_SERVICE: 'Pending – Waiting part from service',
    RES: 'Pending Resolution',
    OUT: 'RMA Out',
    OUT_REQ: 'Outward Requested',
    OUT_REJ: 'Outward Rejected',
    DISPATCH: 'Dispatch Pending',
    CLOSED: 'Closed'
  };

  var ACT = {
    RETURN: 'Return as-is',
    SCRAP: 'Scrap',
    REPAIR_STOCK: 'Repair – replace part from stock',
    UNIT: 'Unit replacement',
    WAIT_SPARE: 'Wait for spare (New)',
    WAIT_SERVICE: 'Wait for part return from service',
    REPAIR_CHARGE: 'Repair – chargeable',
    REPAIR: 'Repair'
  };

  var PENDING_ALERT_DAYS = 6;

  var DEFAULT_MASTERS = {
    Category: ['POE', 'SFP', 'MC', 'AP', 'PDU', 'PATCH PANEL', 'TOOLS', 'TESTERS'],
    'Model:POE': ['NFPOE-0604F-02F', 'NFPOE-0604G-02G', 'NFPOE-1008F-02G', 'NFPOE-1208G-02G02S', 'NFPOE-1816G-02S-WM', 'NFPOE-2824G-4COMBO-M', 'NFPOE-1008G-02S', 'NFPOE-1008G-02G', 'NFPOE-1008G-02G02S', 'NF-POE-2824G-02G02S-WM', 'NFPOE-2016G-02G02S-WM'],
    'Model:SFP': ['NF-SFP-LX-3.3V', 'NF-SFP-LX-3.3V-HP', 'NF-DAC-10G-3M', 'NF-DAC-10G-3M-HP', 'NF-SFP-MM-SX-1GB', 'NF-SFP-10GB-LR', 'NF-SFP-MM-10GB-SR', 'NF-1310 LC-SFP', 'NF-1550 LC-SFP', 'NF-CU-1GB-MSA-RJ45 TX', 'NF-CU-10GB-MSA-RJ45 TX'],
    'Model:MC': ['NF-MC-FE-SM-EXT', 'NF-MC-GE-SM-EXT', 'NF-MC-FE-MM-EXT', 'NF-MC-GE-MM-EXT', 'NF-MC-GE-SFP-EXT', 'NF-MC-FE-MM-ST-EXT', 'NF-MC-GE-SM-40-EXT', 'NF-MC-GE-SM-60-EXT', 'NF-MC-FE-SM-40-EXT', 'NF-MC-FE-SM-60-EXT', 'NF-MC-14CHASSIS', 'NF-MC-FE-1550SC', 'NF-MC-FE-1310SC', 'NF-MC-GE-1550SC', 'NF-MC-GE-1310SC'],
    'Model:AP': ['NF-APWAC2100-V2'],
    'Model:PDU': ['NF-PS-3S-5A', 'NF-PS-6S-5A', 'NF-PS-6S-5/15A-MCB', 'NF-PS-10S-5A', 'NF-PS-10S-5-15A-MCB', 'NF-PS-12S-5A', 'NF-PS-12S-5-15A-MCB'],
    // Issues to tick in Diagnosis for categories that do not use the switch check (Full Device Burnt / Motherboard / SMPS).
    'Issue:MC': ['Power adaptor issue', 'Power pin issue', 'Not powering ON', 'Data not transferring', 'SFP port issue', 'LAN port issue', 'TX not working', 'RX not working', 'Hanging issue'],
    'Issue:NF-MC-14CHASSIS': ['SMPS issue'],   // extra issue for this model only (parent = model no), added to the MC list
    'Issue:SFP': ['Hanging', 'Not working', 'Latency issue'],
    'Issue:PDU': ['Fuse burnt', 'Resistor issue', 'Power switch issue', '3 pin broken', 'Cable burnt', 'Socket issue', 'MCB issue'],
    'Issue:PATCH PANEL': ['Port pin issue'],
    'Issue:TESTERS': ['Continuous tracking sound', 'LAN testing issue'],   // Wire Tracker & LAN Tester
    'Issue:TOOLS': ['Broken'],                                            // Punch Down Tool
    Branch: ['CBE', 'BLR', 'HYD', 'Cochin', 'Chennai'],
    ReceivedFrom: ['Branch via stores', 'Customer direct', 'Sales team', 'Courier'],
    DocType: ['DC', 'Invoice'],
    Accessories: ['Adapter', 'Power cable', 'SFP module', 'Rack ears', 'Other'],
    PartType: ['Board', 'SMPS', 'SFP', 'Other'],
    OtherFault: ['None', 'SFP', 'Port', 'Fan', 'Hanging'],
    Vendor: ['Kanini'],
    PhysicalCheck: ['Dent', 'Sticker tampering', 'Part sound inside the box', 'Paint scratching', 'Broken / cracked body', 'Port damage', 'Missing screws', 'Other'],
    ScrapReason: ['Full device burnt', 'Board dead', 'SMPS burnt', 'Spare not available', 'Not repairable (vendor)', 'Other']
  };

  /* ---------------- helpers ---------------- */
  function nowIso() { return new Date().toISOString(); }
  function today() { return nowIso().slice(0, 10); }
  function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function req(v, label) { if (!str(v)) throw new Error(label + ' is required'); return str(v); }
  function oneOf(v, list, label) { if (list.indexOf(v) < 0) throw new Error(label + ': choose one of ' + list.join(' / ')); return v; }
  function daysSince(d) {
    if (!d) return 0;
    var t = Date.parse(String(d).length === 10 ? d + 'T00:00:00' : d);
    if (isNaN(t)) return 0;
    return Math.max(0, Math.floor((Date.now() - t) / 86400000));
  }
  function find(db, table, field, value) {
    var rows = db.all(table);
    for (var i = 0; i < rows.length; i++) if (str(rows[i][field]) === str(value)) return rows[i];
    return null;
  }
  function nextId(db, table, field, prefix) {
    var year = new Date().getFullYear();
    var p = prefix + '-' + year + '-';
    var max = 0;
    db.all(table).forEach(function (r) {
      var v = str(r[field]);
      if (v.indexOf(p) === 0) { var n = parseInt(v.slice(p.length), 10); if (n > max) max = n; }
    });
    return p + ('0000' + (max + 1)).slice(-4);
  }
  function log(db, user, action, ref, detail) {
    db.insert('Log', { at: nowIso(), user: user ? user.username : '', action: action, ref: ref || '', detail: detail || '' });
  }
  function usersByRole(db, role) {
    return db.all('Users').filter(function (u) { return u.role === role && str(u.active) !== 'false'; });
  }
  function emailsOf(list) { return list.map(function (u) { return str(u.email); }).filter(Boolean).join(','); }
  function userEmail(db, username) { var u = find(db, 'Users', 'username', username); return u ? str(u.email) : ''; }
  function mail(db, to, subject, body) {
    if (!to) return;
    try { db.mail(to, '[RMA Portal] ' + subject, body); } catch (e) { /* mail failure must not block work */ }
  }
  function patchRma(db, rmaNo, patch) {
    patch.updatedAt = nowIso();
    db.update('RMA', 'rmaNo', rmaNo, patch);
  }
  function getRma(db, rmaNo) {
    var r = find(db, 'RMA', 'rmaNo', rmaNo);
    if (!r) throw new Error('RMA ' + rmaNo + ' not found');
    return r;
  }
  function mustStatus(r, list) {
    if (list.indexOf(r.status) < 0) throw new Error(r.rmaNo + ' is "' + r.status + '" – this step is not allowed now');
  }
  function bool(v) { return v === true || str(v).toLowerCase() === 'true'; }
  function addStock(db, user, type, partType, partModel, qty, refNo, extra) {
    var row = {
      stockInId: nextId(db, 'Stock', 'stockInId', 'STK'), type: type, receivedDate: today(), invDc: '',
      partType: partType || '', partModel: partModel, compatibleSwitch: '', qty: qty, refNo: refNo || '',
      createdBy: user ? user.username : 'system', createdAt: nowIso()
    };
    for (var k in (extra || {})) row[k] = extra[k];
    db.insert('Stock', row);
    return row;
  }
  // Scrap disposal: items older than SCRAP_DISPOSAL_DAYS are sent to the RMA Head for approval before clearing.
  var SCRAP_DISPOSAL_DAYS = 60;
  var SCR = { PENDING: 'Pending', REQ: 'Disposal requested', APPROVED: 'Approved for disposal', CLEARED: 'Cleared' };
  function scrapAge(sc) { var o = {}; for (var k in sc) o[k] = sc[k]; o.daysInScrap = daysSince(sc.receivedDate); return o; }
  function scrapDue(db) { return db.all('Scrap').filter(function (sc) { return sc.status === SCR.PENDING && daysSince(sc.receivedDate) >= SCRAP_DISPOSAL_DAYS; }); }

  function addScrap(db, user, source, sourceNo, itemType, modelSerial, reason) {
    var row = {
      scrapId: nextId(db, 'Scrap', 'scrapId', 'SCR'), source: source, sourceNo: sourceNo, itemType: itemType,
      modelSerial: modelSerial, reason: req(reason, 'Scrap reason'), receivedDate: today(), status: 'Pending',
      createdBy: user.username, clearedBy: '', clearedAt: ''
    };
    db.insert('Scrap', row);
    return row;
  }
  function addService(db, user, r, partType, partModelSerial, fault) {
    var row = {
      serviceId: nextId(db, 'Service', 'serviceId', 'SRV'), rmaNo: r ? r.rmaNo : '', status: 'Requested', createdAt: nowIso(),
      createdBy: user.username, productModelSerial: r ? (r.model + ' · ' + r.serial) : '', partType: partType || '',
      partModelSerial: partModelSerial || '', faultDescription: req(fault, 'Fault description'), decidedBy: '', decidedAt: '',
      rejectReason: '', vendor: '', sendDate: '', sendDc: '', returnDate: '', vendorInvDc: '', serviceCharge: '', remarks: '',
      result: '', returnedBy: ''
    };
    db.insert('Service', row);
    return row;
  }

  /* ---- SHA-256 (sync, pure JS) for password hashing in both environments ---- */
  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mp = Math.pow, mw = mp(2, 32), result = '', words = [], i, j;
    var asciiBitLength = ascii.length * 8, hash = [], k = [], primeCounter = 0, isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mp(candidate, 0.5) * mw) | 0;
        k[primeCounter++] = (mp(candidate, 1 / 3) * mw) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii = unescape(encodeURIComponent(ascii)); asciiBitLength = ascii.length * 8;
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = ((asciiBitLength / mw) | 0);
    words[words.length] = (asciiBitLength);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.length = 8;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  function hashPw(username, pw) { return sha256('netfox-rma:' + str(username).toLowerCase() + ':' + pw); }

  /* ---------------- auth ---------------- */
  function login(db, d) {
    var u = find(db, 'Users', 'username', str(d.username).toLowerCase());
    if (!u || str(u.active) === 'false' || u.passwordHash !== hashPw(d.username, str(d.password))) throw new Error('Wrong username or password');
    var token = db.uuid();
    var exp = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    db.insert('Sessions', { token: token, username: u.username, expires: exp });
    log(db, u, 'login', '', '');
    // The start-up data comes back with the log-in, saving one round trip.
    return { token: token, user: publicUser(u), boot: A.bootstrap.run(db, u) };
  }
  // Read-only actions: no lock needed on the server, and the browser may show a cached copy first.
  var READ_ACTIONS = ['bootstrap', 'dashboard', 'inward.requestList', 'inward.checkSerial', 'rmain.list', 'diag.list', 'res.list',
    'out.list', 'disp.lists', 'svc.list', 'stock.report', 'scrap.list', 'rma.get', 'report.cases', 'users.list'];
  function cacheGet(db, k) { try { var v = db.cache && db.cache.get(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function cachePut(db, k, v, sec) { try { if (db.cache) db.cache.put(k, JSON.stringify(v), Math.max(1, Math.min(21600, Math.floor(sec)))); } catch (e) {} }
  function cacheDel(db, k) { try { if (db.cache) db.cache.remove(k); } catch (e) {} }
  function auth(db, token) {
    if (!token) throw new Error('Please log in');
    var s = cacheGet(db, 's:' + token);
    if (!s) {
      s = find(db, 'Sessions', 'token', token);
      if (s) cachePut(db, 's:' + token, { username: s.username, expires: s.expires }, (Date.parse(s.expires) - Date.now()) / 1000);
    }
    if (!s || Date.parse(s.expires) < Date.now()) throw new Error('Session expired – please log in again');
    var u = cacheGet(db, 'u:' + s.username);
    if (!u) {
      u = find(db, 'Users', 'username', s.username);
      if (u) cachePut(db, 'u:' + s.username, u, 600);
    }
    if (!u || str(u.active) === 'false') throw new Error('User disabled');
    return u;
  }
  function publicUser(u) { return { username: u.username, name: u.name, role: u.role, roleName: ROLES[u.role] || u.role, email: u.email }; }

  /* ---------------- visibility ---------------- */
  function seesAll(u) { return u.role === 'superadmin' || u.role === 'rmahead'; }
  function ownRma(u, r) {
    if (seesAll(u)) return true;
    if (u.role === 'coordinator') return r.createdBy === u.username || r.dispatchedBy === u.username || r.outApprovedBy === u.username;
    if (u.role === 'engineer') return [r.rmaInBy, r.checkedBy, r.resolvedBy, r.outRequestedBy].indexOf(u.username) >= 0;
    return false;
  }
  function withAge(r) {
    var o = {}; for (var k in r) o[k] = r[k];
    o.ageDays = daysSince(r.receivedDate || r.createdAt);
    return o;
  }
  function isOpen(r) { return r.status !== S.CLOSED && r.status !== S.DRAFT; }

  /* ---------------- physical examination ---------------- */
  var NO_ISSUES = 'No issues', PHOTO_MAX_BYTES = 100 * 1024, PHOTO_MAX_COUNT = 6;
  function physicalExam(f) {
    var checks = str(f.physicalCheck).split(',').map(function (c) { return c.trim(); }).filter(Boolean);
    if (!checks.length) throw new Error('Physical examination: tick "No issues" or the issues found');
    var none = checks.indexOf(NO_ISSUES) >= 0;
    if (none && checks.length > 1) throw new Error('Physical examination: "No issues" cannot be ticked together with an issue');
    var remarks = none ? str(f.physicalRemarks) : req(f.physicalRemarks, 'Physical examination remarks');
    var kept = str(f.keepPhotos).split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var photos = (Array.isArray(f.photos) ? f.photos : []).map(function (d, i) {
      var m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String(d || ''));
      if (!m) throw new Error('Photo ' + (i + 1) + ' is not a JPG / PNG image');
      var bytes = Math.floor(m[3].length * 3 / 4);
      if (bytes > PHOTO_MAX_BYTES + 1024) throw new Error('Photo ' + (i + 1) + ' is larger than 100 KB');
      return { dataUrl: d, mime: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2], b64: m[3] };
    });
    if (kept.length + photos.length < 1) throw new Error('Upload at least one photo of the physical examination');
    if (kept.length + photos.length > PHOTO_MAX_COUNT) throw new Error('Maximum ' + PHOTO_MAX_COUNT + ' photos');
    return { checks: checks, remarks: remarks, kept: kept, photos: photos };
  }

  /* ---------------- diagnosis rules ---------------- */
  // Unit replacement is a special case only: it needs Sales Person / RMA Head / Director approval with remarks.
  var UNIT_APPROVERS = ['Sales Person', 'RMA Head', 'Director'];
  // Spare-available answers allowed per category. Categories listed here use the simple Issues check;
  // the others (POE switches, AP) keep Full Device Burnt / Motherboard / SMPS / Other fault.
  // Keys are the Category names in the Masters tab (matched without regard to capitals).
  var ISSUE_SPARE = { 'MC': ['Yes', 'No'], 'PDU': ['Yes', 'No'], 'PATCH PANEL': ['Yes', 'No'],
    'SFP': ['No'], 'TESTERS': ['No'], 'TOOLS': ['No'] };
  // Categories where spare is always No need a fault description in Diagnosis (SFP, TESTERS, TOOLS).
  function needsDiagFault(cat) { var s = issueCategory(cat); return !!s && s.length === 1 && s[0] === 'No'; }
  function issueCategory(cat) { var k = str(cat).toUpperCase(); return ISSUE_SPARE.hasOwnProperty(k) ? ISSUE_SPARE[k] : null; }
  function allowedActions(d) {
    if (issueCategory(d.category)) return d.spareAvailable === 'Yes' ? [ACT.REPAIR] : d.spareAvailable === 'No' ? [ACT.UNIT] : [];
    if (d.fullDeviceBurnt === 'Yes') return d.warranty === 'Under warranty' ? [ACT.RETURN, ACT.SCRAP, ACT.UNIT] : [ACT.RETURN, ACT.SCRAP];
    var anyIssue = d.mbStatus === 'Issue' || d.smpsStatus === 'Issue' || (d.otherFault && d.otherFault !== 'None');
    if (!anyIssue) return [ACT.RETURN];
    if (d.spareAvailable === 'Yes') return d.warranty === 'Under warranty' ? [ACT.REPAIR_STOCK] : [ACT.REPAIR_CHARGE];
    if (d.warranty === 'Under warranty') return [ACT.UNIT, ACT.WAIT_SPARE, ACT.WAIT_SERVICE, ACT.RETURN, ACT.SCRAP];
    return [ACT.RETURN, ACT.SCRAP];
  }
  // Normal unit replacement = under warranty with no spare. Anything else (Full Device Burnt, out of warranty) is a special case.
  function unitNeedsApproval(d) { return !issueCategory(d.category) && (d.fullDeviceBurnt === 'Yes' || d.warranty !== 'Under warranty'); }

  /* ---------------- actions ---------------- */
  var A = {};

  A.bootstrap = { run: function (db, u) {
    var masters = {};
    db.all('Masters').forEach(function (m) {
      var key = m.parent ? m.type + ':' + m.parent : m.type;
      (masters[key] = masters[key] || []).push(m.value);
    });
    var engineers = usersByRole(db, 'engineer').map(function (x) { return { username: x.username, name: x.name }; });
    var coords = usersByRole(db, 'coordinator').map(function (x) { return { username: x.username, name: x.name }; });
    var heads = db.all('Users').filter(function (x) { return x.role === 'rmahead' || x.role === 'superadmin'; }).map(function (x) { return { username: x.username, name: x.name }; });
    return { user: publicUser(u), masters: masters, engineers: engineers, coordinators: coords, heads: heads, counts: navCounts(db, u),
      scrapDue: (u.role === 'engineer' || u.role === 'superadmin') ? scrapDue(db).length : 0,
      constants: { S: S, ACT: ACT, ROLES: ROLES, PENDING_ALERT_DAYS: PENDING_ALERT_DAYS } };
  } };

  function navCounts(db, u) {
    var rma = db.all('RMA'), svc = db.all('Service'), c = {};
    function n(f) { return rma.filter(f).length; }
    if (u.role === 'coordinator' || u.role === 'superadmin') {
      c.inward = n(function (r) { return (r.status === S.DRAFT || r.status === S.RMAIN_REJ) && (u.role === 'superadmin' || r.createdBy === u.username); });
      c.dispatch = n(function (r) { return r.status === S.OUT_REQ || r.status === S.DISPATCH; });
      c.service = svc.filter(function (s) { return s.status === 'Requested' || s.status === 'Approved' || s.status === 'At vendor'; }).length;
    }
    if (u.role === 'engineer' || u.role === 'superadmin') {
      c.rmain = n(function (r) { return r.status === S.RMAIN; });
      c.diagnosis = n(function (r) { return [S.DIAG, S.WAIT_SPARE, S.WAIT_SERVICE].indexOf(r.status) >= 0; });
      c.resolution = n(function (r) { return r.status === S.RES; });
      c.rmaout = n(function (r) { return r.status === S.OUT || r.status === S.OUT_REJ; });
      // engineer: items 60+ days old to send for approval, plus approved items to clear
      c.scrap = scrapDue(db).length + db.all('Scrap').filter(function (s) { return s.status === SCR.APPROVED; }).length;
    }
    if (u.role === 'rmahead' || u.role === 'superadmin') {
      var reqd = db.all('Scrap').filter(function (s) { return s.status === SCR.REQ; }).length;
      c.scrap = (c.scrap || 0) + reqd;
    }
    return c;
  }

  A.dashboard = { run: function (db, u) {
    var rows = db.all('RMA').filter(function (r) { return r.status !== S.DRAFT && ownRma(u, r); }).map(withAge);
    var open = rows.filter(isOpen);
    var byStatus = {};
    open.forEach(function (r) { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
    var ageing = { '0–10 days': 0, '11–20 days': 0, '21–30 days': 0, '30+ days': 0 };
    open.forEach(function (r) {
      var a = r.ageDays;
      ageing[a <= 10 ? '0–10 days' : a <= 20 ? '11–20 days' : a <= 30 ? '21–30 days' : '30+ days']++;
    });
    var svc = db.all('Service'), scrap = db.all('Scrap');
    var stock = stockSummary(db);
    var over = open.filter(function (r) { return r.ageDays > PENDING_ALERT_DAYS; })
      .sort(function (a, b) { return b.ageDays - a.ageDays; }).slice(0, 15);
    return {
      kpi: {
        open: open.length,
        over6: open.filter(function (r) { return r.ageDays > PENDING_ALERT_DAYS; }).length,
        closedThisMonth: rows.filter(function (r) { return r.status === S.CLOSED && str(r.closedAt).slice(0, 7) === today().slice(0, 7); }).length,
        atVendor: svc.filter(function (s) { return s.status === 'At vendor'; }).length,
        scrapPending: scrap.filter(function (s) { return s.status !== SCR.CLEARED; }).length,
        waitingSpare: open.filter(function (r) { return r.status === S.WAIT_SPARE || r.status === S.WAIT_SERVICE; }).length
      },
      byStatus: byStatus, ageing: ageing, over6: over, stock: stock.slice(0, 8), counts: navCounts(db, u)
    };
  } };

  /* ----- Product Inward (coordinator) ----- */
  A['inward.saveDraft'] = { roles: ['coordinator'], run: function (db, u, d) {
    var b = d.batch || {};
    req(b.receivedDate, 'Received date'); req(b.receivedFrom, 'Received from'); req(b.branch, 'Branch');
    var products = d.products || [];
    if (!products.length) throw new Error('Add at least one product');
    var created = [];
    products.forEach(function (p, i) {
      var label = 'Product ' + (i + 1) + ': ';
      ['customer', 'docType', 'docNo', 'category', 'model', 'serial', 'warranty', 'complaint'].forEach(function (f) {
        if (!str(p[f])) throw new Error(label + f.replace(/([A-Z])/g, ' $1').toLowerCase() + ' is required');
      });
      if (p.accReceived === 'Yes' && !str(p.accessories)) throw new Error(label + 'select the accessories received');
    });
    products.forEach(function (p) {
      var rmaNo = nextId(db, 'RMA', 'rmaNo', 'RMA');
      var row = {};
      SCHEMA.RMA.forEach(function (c) { row[c] = ''; });
      row.rmaNo = rmaNo; row.status = S.DRAFT; row.createdAt = nowIso(); row.createdBy = u.username;
      row.receivedDate = b.receivedDate; row.receivedFrom = b.receivedFrom; row.branch = b.branch;
      ['customer', 'docType', 'docNo', 'category', 'model', 'serial', 'warranty', 'complaint'].forEach(function (f) { row[f] = str(p[f]); });
      row.accReceived = p.accReceived === 'Yes' ? 'Yes' : 'No';
      row.accessories = row.accReceived === 'Yes' ? str(p.accessories) : '';
      row.updatedAt = nowIso();
      db.insert('RMA', row);
      created.push(rmaNo);
    });
    log(db, u, 'inward.draft', created.join(','), created.length + ' product(s)');
    return { created: created };
  } };

  // Warns at Product Inward when a serial was given to a customer as a replacement unit, or has come for RMA before.
  A['inward.checkSerial'] = { roles: ['coordinator'], run: function (db, u, d) {
    var sn = str(d.serial).toLowerCase();
    if (!sn) return { replaced: [], previous: [] };
    var rows = db.all('RMA');
    var replaced = rows.filter(function (r) { return str(r.unitSerial).toLowerCase() === sn; }).map(function (r) {
      return { rmaNo: r.rmaNo, oldModel: r.model, oldSerial: r.serial, unitModel: r.unitModel, unitSerial: r.unitSerial,
        unitDocType: r.unitDocType || 'Invoice / DC', unitInvoice: r.unitInvoice, unitDate: r.unitDate, customer: r.customer, approvedBy: r.unitApprovedBy };
    });
    var previous = rows.filter(function (r) { return str(r.serial).toLowerCase() === sn && r.status !== S.DRAFT; }).map(function (r) {
      return { rmaNo: r.rmaNo, receivedDate: r.receivedDate, status: r.status, action: r.action, customer: r.customer };
    });
    return { replaced: replaced, previous: previous };
  } };

  A['inward.requestList'] = { roles: ['coordinator'], run: function (db, u) {
    return db.all('RMA').filter(function (r) {
      return (r.status === S.DRAFT || r.status === S.RMAIN_REJ) && (u.role === 'superadmin' || r.createdBy === u.username);
    });
  } };

  A['inward.update'] = { roles: ['coordinator'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.DRAFT, S.RMAIN_REJ]);
    var allowed = ['customer', 'docType', 'docNo', 'category', 'model', 'serial', 'warranty', 'complaint', 'accReceived', 'accessories', 'receivedDate', 'receivedFrom', 'branch'];
    var p = {}; allowed.forEach(function (f) { if (d.fields && f in d.fields) p[f] = str(d.fields[f]); });
    if (p.accReceived === 'No') p.accessories = '';
    patchRma(db, r.rmaNo, p); log(db, u, 'inward.update', r.rmaNo, '');
    return { ok: true };
  } };

  A['inward.delete'] = { roles: ['coordinator'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.DRAFT]);
    db.remove('RMA', 'rmaNo', r.rmaNo); log(db, u, 'inward.delete', r.rmaNo, '');
    return { ok: true };
  } };

  A['inward.send'] = { roles: ['coordinator'], run: function (db, u, d) {
    var list = (d.rmaNos || []).map(function (n) { return getRma(db, n); });
    if (!list.length) throw new Error('Select at least one product');
    list.forEach(function (r) { mustStatus(r, [S.DRAFT, S.RMAIN_REJ]); });
    var drafts = list.filter(function (r) { return r.status === S.DRAFT; });
    var resub = list.filter(function (r) { return r.status === S.RMAIN_REJ; });
    var reqNo = '';
    if (drafts.length) {
      reqNo = nextId(db, 'Requests', 'requestNo', 'REQ');
      var f = drafts[0];
      db.insert('Requests', { requestNo: reqNo, createdAt: nowIso(), createdBy: u.username, receivedDate: f.receivedDate,
        receivedFrom: f.receivedFrom, branch: f.branch, noOfProducts: drafts.length, sentAt: nowIso(), acceptedBy: '' });
      drafts.forEach(function (r) { patchRma(db, r.rmaNo, { requestNo: reqNo, status: S.RMAIN }); });
    }
    resub.forEach(function (r) { patchRma(db, r.rmaNo, { status: S.RMAIN, rmaInReason: '' }); });
    var body = 'New RMA request from ' + u.name + '\n\n' + list.map(function (r) {
      return (r.requestNo || reqNo) + ' · ' + r.rmaNo + ' · ' + r.model + ' · ' + r.serial; }).join('\n') +
      '\n\nPlease check the products and approve them in RMA In.';
    mail(db, emailsOf(usersByRole(db, 'engineer')), 'New request ' + (reqNo || 'resubmitted') + ' (' + list.length + ' RMA)', body);
    log(db, u, 'inward.send', reqNo, list.map(function (r) { return r.rmaNo; }).join(','));
    return { requestNo: reqNo, count: list.length };
  } };

  /* ----- RMA In (engineer) ----- */
  A['rmain.list'] = { roles: ['engineer'], run: function (db) {
    var reqs = {};
    db.all('Requests').forEach(function (q) { reqs[q.requestNo] = q; });
    var groups = {};
    db.all('RMA').filter(function (r) { return r.status === S.RMAIN; }).forEach(function (r) {
      var g = groups[r.requestNo] = groups[r.requestNo] || { request: reqs[r.requestNo] || { requestNo: r.requestNo }, items: [] };
      g.items.push(r);
    });
    return Object.keys(groups).sort().map(function (k) { return groups[k]; });
  } };

  A['rmain.approveMany'] = { roles: ['engineer'], run: function (db, u, d) {
    var nos = Array.isArray(d.rmaNos) ? d.rmaNos : [];
    if (!nos.length) throw new Error('Nothing selected');
    nos.forEach(function (no) { A['rmain.decide'].run(db, u, { rmaNo: no, approve: true }); });
    return { count: nos.length };
  } };

  A['rmain.decide'] = { roles: ['engineer'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.RMAIN]);
    if (d.approve) {
      patchRma(db, r.rmaNo, { status: S.DIAG, rmaInBy: u.username, rmaInAt: nowIso(), rmaInReason: '' });
      var q = find(db, 'Requests', 'requestNo', r.requestNo);
      if (q && str(q.acceptedBy).split(',').indexOf(u.username) < 0) {
        db.update('Requests', 'requestNo', q.requestNo, { acceptedBy: str(q.acceptedBy) ? q.acceptedBy + ',' + u.username : u.username });
      }
      log(db, u, 'rmain.approve', r.rmaNo, '');
    } else {
      var reason = req(d.reason, 'Reject reason');
      patchRma(db, r.rmaNo, { status: S.RMAIN_REJ, rmaInBy: u.username, rmaInAt: nowIso(), rmaInReason: reason });
      mail(db, userEmail(db, r.createdBy), 'RMA In rejected: ' + r.rmaNo,
        r.rmaNo + ' (' + r.model + ' · ' + r.serial + ') was rejected by ' + u.name + '.\nReason: ' + reason + '\n\nPlease correct and resubmit from the Request screen.');
      log(db, u, 'rmain.reject', r.rmaNo, reason);
    }
    return { ok: true };
  } };

  /* ----- Diagnosis (engineer) ----- */
  A['diag.list'] = { roles: ['engineer'], run: function (db) {
    return db.all('RMA').filter(function (r) { return [S.DIAG, S.WAIT_SPARE, S.WAIT_SERVICE].indexOf(r.status) >= 0; }).map(withAge);
  } };

  A['diag.save'] = { roles: ['engineer'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.DIAG, S.WAIT_SPARE, S.WAIT_SERVICE]);
    var f = d.fields || {};
    req(f.checkedDate, 'Checked date');
    var phys = physicalExam(f);
    var spares = issueCategory(r.category), x;
    if (spares) {
      var issues = str(f.issues).split(',').map(function (i) { return i.trim(); }).filter(Boolean);
      if (!issues.length) throw new Error('Tick the issues found');
      x = { category: r.category, warranty: r.warranty, fullDeviceBurnt: '', mbStatus: '', smpsStatus: '', otherFault: '', issues: issues.join(', '),
        spareAvailable: spares.length === 1 ? spares[0] : oneOf(str(f.spareAvailable), spares, 'Spare available'), diagFault: '' };
    } else {
    x = { fullDeviceBurnt: oneOf(str(f.fullDeviceBurnt), ['Yes', 'No'], 'Full Device Burnt'), warranty: r.warranty, issues: '', diagFault: '' };
    if (x.fullDeviceBurnt === 'No') {
      x.mbStatus = oneOf(str(f.mbStatus), ['Working', 'Issue'], 'Motherboard status');
      x.smpsStatus = oneOf(str(f.smpsStatus), ['Working', 'Issue'], 'SMPS status');
      x.otherFault = req(f.otherFault, 'Other fault');
      var anyIssue = x.mbStatus === 'Issue' || x.smpsStatus === 'Issue' || x.otherFault !== 'None';
      x.spareAvailable = anyIssue ? oneOf(str(f.spareAvailable), ['Yes', 'No'], 'Spare available') : '';
    } else { x.mbStatus = ''; x.smpsStatus = ''; x.otherFault = ''; x.spareAvailable = ''; }
    }
    var allowed = allowedActions(x);
    var action = spares ? allowed[0] : oneOf(str(f.action), allowed, 'Action');
    var patch = { checkedDate: str(f.checkedDate), checkedBy: u.username, fullDeviceBurnt: x.fullDeviceBurnt, mbStatus: x.mbStatus,
      smpsStatus: x.smpsStatus, otherFault: x.otherFault, issues: x.issues, diagFault: x.diagFault, spareAvailable: x.spareAvailable, action: action, scrapReason: '',
      unitApprovedBy: '', unitApproverName: '', unitRemarks: '',
      physicalCheck: phys.checks.join(', '), physicalRemarks: phys.remarks };
    if (action === ACT.UNIT && unitNeedsApproval(x)) {
      patch.unitApprovedBy = oneOf(str(f.unitApprovedBy), UNIT_APPROVERS, 'Unit replacement approved by');
      patch.unitApproverName = req(f.unitApproverName, 'Approver name');
      patch.unitRemarks = req(f.unitRemarks, 'Approval remarks');
    }
    if (action === ACT.RETURN) { patch.status = S.OUT; patch.outStatus = 'Ready to dispatch'; }
    else if (action === ACT.SCRAP) {
      patch.scrapReason = req(f.scrapReason, 'Scrap reason');
      patch.status = S.OUT; patch.outStatus = 'Scrap';
      addScrap(db, u, 'RMA', r.rmaNo, 'Device', r.model + ' · ' + r.serial, patch.scrapReason);
    }
    else if (action === ACT.WAIT_SPARE) patch.status = S.WAIT_SPARE;
    else if (action === ACT.WAIT_SERVICE) patch.status = S.WAIT_SERVICE;
    else patch.status = S.RES;
    patch.physicalPhotos = phys.kept.concat(phys.photos.map(function (ph, i) {
      if (!db.saveFile) return ph.dataUrl;
      return db.saveFile(r.rmaNo + '_physical_' + Date.now() + '_' + (i + 1) + '.' + ph.ext, ph.mime, ph.b64);
    })).join('\n');
    patchRma(db, r.rmaNo, patch);
    log(db, u, 'diag.save', r.rmaNo, action);
    return { status: patch.status };
  } };

  /* ----- Resolution (engineer) ----- */
  A['res.list'] = { roles: ['engineer'], run: function (db) {
    return db.all('RMA').filter(function (r) { return r.status === S.RES; }).map(withAge);
  } };

  // One replacement entry per faulty part found in Diagnosis: Motherboard issue -> Board, SMPS issue -> SMPS, Other fault -> chosen part.
  var PART_TYPES = ['Board', 'SMPS', 'SFP', 'Other'], NO_PART = 'No part needed';
  function suggestPart(issue) {
    var t = str(issue).replace(/\b(issue|burnt|broken|not working)\b/ig, '').replace(/\s+/g, ' ').trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }
  function partsNeeded(r) {
    if (r.issues) {   // simple-issue categories: one entry per ticked issue, part typed by the engineer
      return str(r.issues).split(',').map(function (i) { return i.trim(); }).filter(Boolean).map(function (i, n) {
        return { key: 'i' + n, part: suggestPart(i), fixed: false, free: true, from: i };
      });
    }
    var out = [];
    if (r.mbStatus === 'Issue') out.push({ key: 'mb', part: 'Board', fixed: true, from: 'Motherboard issue' });
    if (r.smpsStatus === 'Issue') out.push({ key: 'smps', part: 'SMPS', fixed: true, from: 'SMPS issue' });
    if (r.otherFault && r.otherFault !== 'None') {
      out.push({ key: 'other', part: r.otherFault === 'SFP' ? 'SFP' : r.otherFault === 'Fan' ? 'Other' : '', fixed: false, from: 'Other fault: ' + r.otherFault });
    }
    return out;
  }

  A['res.save'] = { roles: ['engineer'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.RES]);
    var f = d.fields || {}, p = { resolvedBy: u.username, resolvedAt: nowIso() };
    if (r.action === ACT.UNIT) {
      p.unitModel = req(f.unitModel, 'Unit replacement model');
      p.diagFault = req(f.diagFault, 'Fault description');   // why the unit is replaced; used as scrap reason if the old device is scrapped
      p.outStatus = 'Unit replacement';
    } else {
      var need = partsNeeded(r), given = Array.isArray(f.parts) ? f.parts : [f];
      if (!need.length) need = [{ key: 'part', part: '', fixed: false, from: 'Part' }];
      var parts = need.map(function (n, i) {
        var g = given[i] || {}, label = n.from + ': ';
        var part = n.fixed ? n.part : n.free ? req(g.partReplaced, label + 'Part replaced') :
          oneOf(str(g.partReplaced), PART_TYPES.concat(n.key === 'other' ? [NO_PART] : []), label + 'Part replaced');
        if (part === NO_PART) return { from: n.from, partReplaced: NO_PART };
        var x = { from: n.from, partReplaced: part,
          partSource: oneOf(str(g.partSource), ['New', 'Standby'], label + 'Part source'),
          partModelSerial: req(g.partModelSerial, label + 'New part model + serial'),
          stockPartModel: str(g.stockPartModel),
          faultyGoesTo: oneOf(str(g.faultyGoesTo), ['Service', 'Scrap'], label + 'Faulty part goes to'),
          faultyPartSerial: req(g.faultyPartSerial, label + 'Faulty part model + serial / PCB no'),
          faultDescription: req(g.faultDescription, label + 'Fault description') };
        if (x.partSource === 'Standby' && !x.stockPartModel) throw new Error(label + 'choose the standby stock item');
        return x;
      });
      var used = parts.filter(function (x) { return x.partReplaced !== NO_PART; });
      if (!used.length) throw new Error('At least one part must be replaced for a repair');
      used.forEach(function (x) {
        if (x.partSource === 'Standby') addStock(db, u, 'Issued', x.partReplaced, x.stockPartModel, -1, r.rmaNo);
        if (x.faultyGoesTo === 'Service') addService(db, u, r, x.partReplaced, x.faultyPartSerial, x.faultDescription);
        else addScrap(db, u, 'RMA', r.rmaNo, x.partReplaced, x.faultyPartSerial, x.faultDescription);
      });
      function join(k) { return used.map(function (x) { return x[k]; }).join(' | '); }
      p.partReplaced = join('partReplaced'); p.partModelSerial = join('partModelSerial'); p.partSource = join('partSource');
      p.faultyGoesTo = join('faultyGoesTo'); p.faultDescription = join('faultDescription'); p.faultyPartSerial = join('faultyPartSerial');
      p.partsJson = JSON.stringify(parts);
      p.outStatus = 'Ready to dispatch';
    }
    p.status = S.OUT;
    patchRma(db, r.rmaNo, p);
    log(db, u, 'res.complete', r.rmaNo, r.action);
    return { ok: true };
  } };

  A['res.back'] = { roles: ['engineer'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.RES]);
    patchRma(db, r.rmaNo, { status: S.DIAG });
    log(db, u, 'res.backToDiagnosis', r.rmaNo, '');
    return { status: S.DIAG };
  } };

  /* ----- RMA Out (engineer) ----- */
  A['out.list'] = { roles: ['engineer'], run: function (db) {
    return db.all('RMA').filter(function (r) { return r.status === S.OUT || r.status === S.OUT_REJ; }).map(withAge);
  } };

  A['out.request'] = { roles: ['engineer'], run: function (db, u, d) {
    var items = d.items || [];
    if (!items.length) throw new Error('Select at least one RMA');
    var byCoord = {};
    items.forEach(function (it) {
      var r = getRma(db, it.rmaNo); mustStatus(r, [S.OUT, S.OUT_REJ]);
      var st = oneOf(str(it.outStatus) || r.outStatus, ['Ready to dispatch', 'Unit replacement', 'Scrap', 'Service'], 'Status');
      patchRma(db, r.rmaNo, { status: S.OUT_REQ, outStatus: st, outRequestedBy: u.username, outRequestedAt: nowIso(), outReason: '' });
      (byCoord[r.createdBy] = byCoord[r.createdBy] || []).push(r.rmaNo + ' · ' + r.model + ' · ' + st);
    });
    Object.keys(byCoord).forEach(function (c) {
      mail(db, userEmail(db, c), 'Outward request from ' + u.name,
        'Please check the material and approve in Product Dispatch:\n\n' + byCoord[c].join('\n'));
    });
    log(db, u, 'out.request', items.map(function (i) { return i.rmaNo; }).join(','), '');
    return { count: items.length };
  } };

  /* ----- Product Dispatch (coordinator) ----- */
  A['disp.lists'] = { roles: ['coordinator'], run: function (db) {
    var rows = db.all('RMA').map(withAge);
    return {
      outward: rows.filter(function (r) { return r.status === S.OUT_REQ; }),
      pending: rows.filter(function (r) { return r.status === S.DISPATCH; })
    };
  } };

  A['disp.decide'] = { roles: ['coordinator'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.OUT_REQ]);
    if (d.approve) {
      patchRma(db, r.rmaNo, { status: S.DISPATCH, outApprovedBy: u.username, outApprovedAt: nowIso(), engineerClosed: 'true' });
      log(db, u, 'disp.approve', r.rmaNo, '');
    } else {
      var reason = req(d.reason, 'Reject reason');
      patchRma(db, r.rmaNo, { status: S.OUT_REJ, outApprovedBy: u.username, outApprovedAt: nowIso(), outReason: reason });
      mail(db, userEmail(db, r.outRequestedBy), 'Outward rejected: ' + r.rmaNo, r.rmaNo + ' was rejected by ' + u.name + '.\nReason: ' + reason + '\n\nPlease rectify and resubmit from RMA Out.');
      log(db, u, 'disp.reject', r.rmaNo, reason);
    }
    return { ok: true };
  } };

  A['disp.save'] = { roles: ['coordinator'], run: function (db, u, d) {
    var r = getRma(db, d.rmaNo); mustStatus(r, [S.DISPATCH]);
    var f = d.fields || {};
    var scrapped = r.outStatus === 'Scrap', unit = r.action === ACT.UNIT || r.outStatus === 'Unit replacement';
    var p = { returnDate: scrapped ? str(f.returnDate) : req(f.returnDate, 'Return date'),
      returnTo: scrapped ? 'Scrapped – not returned' : (str(f.returnTo) || (r.receivedFrom + ' · ' + r.branch)),
      dcNo: (scrapped || unit) ? str(f.dcNo) : req(f.dcNo, 'DC no'), dispatchedBy: u.username, dispatchedAt: nowIso(), coordinatorClosed: 'true' };
    if (unit) {
      p.unitSerial = req(f.unitSerial, 'New device serial no');
      p.unitDocType = oneOf(str(f.unitDocType), ['Invoice', 'DC'], 'Invoice / DC');
      p.unitInvoice = req(f.unitInvoice, 'Invoice / DC no');
      p.unitDate = req(f.unitDate, 'Invoice / DC date');
      p.oldDeviceStatus = oneOf(str(f.oldDeviceStatus), [ACT.RETURN, ACT.SCRAP], 'Old device status');
      if (!p.dcNo) p.dcNo = p.unitInvoice;
      if (p.oldDeviceStatus === ACT.SCRAP) {
        addScrap(db, u, 'RMA', r.rmaNo, 'Device', r.model + ' · ' + r.serial,
          (r.diagFault ? 'Unit replaced – ' + r.diagFault :
          'Unit replaced (' + (r.unitApprovedBy || 'special approval') + ')' + (r.unitRemarks ? ' – ' + r.unitRemarks : '')));
      }
    }
    if (bool(r.engineerClosed)) { p.status = S.CLOSED; p.closedAt = nowIso(); }
    patchRma(db, r.rmaNo, p);
    log(db, u, 'disp.close', r.rmaNo, p.dcNo);
    return { status: p.status || r.status };
  } };

  /* ----- Service Entry (coordinator) ----- */
  A['svc.list'] = { roles: ['coordinator', 'rmahead', 'engineer'], run: function (db) {
    return db.all('Service').map(function (s) { var o = {}; for (var k in s) o[k] = s[k];
      o.daysAtVendor = s.sendDate ? daysSince(s.sendDate) - (s.returnDate ? daysSince(s.returnDate) : 0) : ''; return o; });
  } };

  A['svc.decide'] = { roles: ['coordinator'], run: function (db, u, d) {
    var s = find(db, 'Service', 'serviceId', d.serviceId); if (!s) throw new Error('Service ID not found');
    if (s.status !== 'Requested') throw new Error(s.serviceId + ' is already ' + s.status);
    if (d.approve) db.update('Service', 'serviceId', s.serviceId, { status: 'Approved', decidedBy: u.username, decidedAt: nowIso() });
    else {
      var reason = req(d.reason, 'Reject reason');
      db.update('Service', 'serviceId', s.serviceId, { status: 'Rejected', decidedBy: u.username, decidedAt: nowIso(), rejectReason: reason });
      mail(db, userEmail(db, s.createdBy), 'Service request rejected: ' + s.serviceId, s.serviceId + ' (' + s.partModelSerial + ') was rejected.\nReason: ' + reason);
    }
    log(db, u, d.approve ? 'svc.approve' : 'svc.reject', s.serviceId, d.reason || '');
    return { ok: true };
  } };

  A['svc.newOut'] = { roles: ['coordinator'], run: function (db, u, d) {
    var f = d.fields || {};
    var row = addService(db, u, null, req(f.partType, 'Part type'), req(f.partModelSerial, 'Part model + serial / PCB no'), f.faultDescription);
    db.update('Service', 'serviceId', row.serviceId, { productModelSerial: str(f.productModelSerial), status: 'Approved', decidedBy: u.username, decidedAt: nowIso() });
    log(db, u, 'svc.newOut', row.serviceId, '');
    return { serviceId: row.serviceId };
  } };

  A['svc.send'] = { roles: ['coordinator'], run: function (db, u, d) {
    var ids = d.ids || []; if (!ids.length) throw new Error('Tick at least one part');
    var vendor = req(d.vendor, 'Vendor'), sendDate = req(d.sendDate, 'Send date'), dc = req(d.dcNo, 'DC no');
    ids.forEach(function (id) {
      var s = find(db, 'Service', 'serviceId', id); if (!s || s.status !== 'Approved') throw new Error(id + ' is not ready to send');
      db.update('Service', 'serviceId', id, { status: 'At vendor', vendor: vendor, sendDate: sendDate, sendDc: dc });
    });
    log(db, u, 'svc.send', ids.join(','), vendor + ' · ' + dc);
    return { count: ids.length };
  } };

  A['svc.return'] = { roles: ['coordinator'], run: function (db, u, d) {
    var s = find(db, 'Service', 'serviceId', d.serviceId); if (!s) throw new Error('Service ID not found');
    if (s.status !== 'At vendor') throw new Error(s.serviceId + ' is not at the vendor');
    var result = oneOf(str(d.result), ['Working', 'Scrap', 'Still at vendor'], 'Result');
    if (result === 'Still at vendor') return { status: 'At vendor' };
    var p = { returnDate: req(d.returnDate, 'Return date'), vendorInvDc: req(d.vendorInvDc, 'Vendor Inv / DC no'),
      remarks: str(d.remarks), result: result, returnedBy: u.username };
    if (result === 'Working') {
      p.serviceCharge = str(d.serviceCharge); p.status = 'Closed – Working';
      addStock(db, u, 'Serviced', s.partType, s.partModelSerial, 1, s.serviceId, { invDc: p.vendorInvDc });
    } else {
      p.serviceCharge = ''; p.status = 'Closed – Scrap';
      addScrap(db, u, 'Service', s.serviceId, s.partType || 'Part', s.partModelSerial, req(d.remarks, 'Remarks (scrap reason)'));
    }
    db.update('Service', 'serviceId', s.serviceId, p);
    log(db, u, 'svc.return', s.serviceId, result);
    return { status: p.status };
  } };

  /* ----- Stock (engineer) ----- */
  function stockSummary(db) {
    var m = {};
    db.all('Stock').forEach(function (s) {
      var k = str(s.partModel) || '(unspecified)';
      var o = m[k] = m[k] || { partModel: k, partType: s.partType, compatibleSwitch: s.compatibleSwitch || '', New: 0, Serviced: 0, Issued: 0, balance: 0 };
      var q = Number(s.qty) || 0;
      if (s.type === 'New') o.New += q; else if (s.type === 'Serviced') o.Serviced += q; else o.Issued += -q;
      o.balance += q;
      if (s.compatibleSwitch) o.compatibleSwitch = s.compatibleSwitch;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.partModel < b.partModel ? -1 : 1; });
  }
  A['stock.add'] = { roles: ['engineer'], run: function (db, u, d) {
    var f = d.fields || {};
    var qty = parseInt(f.qty, 10); if (!(qty > 0)) throw new Error('Qty must be 1 or more');
    var row = addStock(db, u, 'New', req(f.partType, 'Part type'), req(f.partModel, 'Part model / PCB version'), qty, '', {
      receivedDate: req(f.receivedDate, 'Received date'), invDc: req(f.invDc, 'Received Inv / DC no'), compatibleSwitch: req(f.compatibleSwitch, 'Compatible switch') });
    log(db, u, 'stock.add', row.stockInId, qty + ' × ' + row.partModel);
    return { stockInId: row.stockInId };
  } };
  A['stock.report'] = { roles: ['engineer', 'rmahead', 'coordinator'], run: function (db) {
    return { summary: stockSummary(db), entries: db.all('Stock').slice().reverse().slice(0, 200) };
  } };

  /* ----- Scrap (engineer) ----- */
  A['scrap.list'] = { roles: ['engineer', 'rmahead', 'coordinator'], run: function (db, u, d) {
    return db.all('Scrap').filter(function (s) { return d && d.all ? true : s.status !== SCR.CLEARED; }).map(scrapAge);
  } };
  A['scrap.update'] = { roles: ['engineer'], run: function (db, u, d) {
    var s = find(db, 'Scrap', 'scrapId', d.scrapId); if (!s) throw new Error('Scrap ID not found');
    if (s.status !== SCR.PENDING) throw new Error(s.scrapId + ' is ' + s.status + ' and cannot be edited');
    db.update('Scrap', 'scrapId', s.scrapId, { itemType: req(d.itemType, 'Item type'), reason: req(d.reason, 'Scrap reason') });
    return { ok: true };
  } };
  A['scrap.requestDisposal'] = { roles: ['engineer'], run: function (db, u, d) {
    var ids = d.ids || []; if (!ids.length) throw new Error('Tick the scrap items to send for approval');
    var items = ids.map(function (id) {
      var sc = find(db, 'Scrap', 'scrapId', id); if (!sc) throw new Error(id + ' not found');
      if (sc.status !== SCR.PENDING) throw new Error(id + ' is already ' + sc.status);
      if (daysSince(sc.receivedDate) < SCRAP_DISPOSAL_DAYS) throw new Error(id + ' is only ' + daysSince(sc.receivedDate) + ' days in scrap (needs ' + SCRAP_DISPOSAL_DAYS + ')');
      return sc;
    });
    var no = nextId(db, 'Scrap', 'disposalReqNo', 'SDR');
    items.forEach(function (sc) {
      db.update('Scrap', 'scrapId', sc.scrapId, { status: SCR.REQ, disposalReqNo: no, disposalReqBy: u.username, disposalReqAt: nowIso(), disposalBy: '', disposalAt: '', disposalRemark: '' });
    });
    mail(db, emailsOf(usersByRole(db, 'rmahead')), 'Scrap disposal approval needed: ' + no + ' (' + items.length + ' item(s))',
      u.name + ' requests approval to dispose of these scrap items (' + SCRAP_DISPOSAL_DAYS + '+ days in scrap):\n\n' +
      items.map(function (sc) { return '• ' + sc.scrapId + ' · ' + sc.itemType + ' · ' + sc.modelSerial + ' · ' + sc.reason + ' · ' + daysSince(sc.receivedDate) + ' days'; }).join('\n') +
      '\n\nPlease approve or reject in the RMA Portal → Scrap Register.');
    log(db, u, 'scrap.requestDisposal', ids.join(','), no);
    return { requestNo: no, count: items.length };
  } };
  A['scrap.decideDisposal'] = { roles: ['rmahead'], run: function (db, u, d) {
    var ids = d.ids || []; if (!ids.length) throw new Error('Tick the requests to approve or reject');
    var reason = d.approve ? '' : req(d.reason, 'Reject reason');
    var items = ids.map(function (id) {
      var sc = find(db, 'Scrap', 'scrapId', id); if (!sc) throw new Error(id + ' not found');
      if (sc.status !== SCR.REQ) throw new Error(id + ' is not waiting for approval');
      return sc;
    });
    var byReq = {};
    items.forEach(function (sc) {
      db.update('Scrap', 'scrapId', sc.scrapId, d.approve ?
        { status: SCR.APPROVED, disposalBy: u.username, disposalAt: nowIso(), disposalRemark: '' } :
        { status: SCR.PENDING, disposalBy: u.username, disposalAt: nowIso(), disposalRemark: reason });
      (byReq[sc.disposalReqBy] = byReq[sc.disposalReqBy] || []).push(sc);
    });
    Object.keys(byReq).forEach(function (who) {
      mail(db, userEmail(db, who), 'Scrap disposal ' + (d.approve ? 'approved' : 'rejected') + ' (' + byReq[who].length + ' item(s))',
        u.name + (d.approve ? ' approved disposal of:' : ' rejected disposal of:') + '\n\n' +
        byReq[who].map(function (sc) { return '• ' + sc.scrapId + ' · ' + sc.itemType + ' · ' + sc.modelSerial; }).join('\n') +
        (d.approve ? '\n\nDispose of the items and click Clear scrap in the RMA Portal.' : '\n\nReason: ' + reason));
    });
    log(db, u, d.approve ? 'scrap.disposalApprove' : 'scrap.disposalReject', ids.join(','), reason);
    return { count: items.length };
  } };
  A['scrap.clear'] = { roles: ['engineer'], run: function (db, u, d) {
    var ids = d.ids || []; if (!ids.length) throw new Error('Tick the disposed items first');
    ids.forEach(function (id) {
      var sc = find(db, 'Scrap', 'scrapId', id); if (!sc) throw new Error(id + ' not found');
      if (sc.status !== SCR.APPROVED) throw new Error(id + ' is not approved for disposal by the RMA Head yet');
    });
    ids.forEach(function (id) { db.update('Scrap', 'scrapId', id, { status: SCR.CLEARED, clearedBy: u.username, clearedAt: nowIso() }); });
    log(db, u, 'scrap.clear', ids.join(','), '');
    return { count: ids.length };
  } };

  /* ----- Case view, reports ----- */
  A['rma.get'] = { run: function (db, u, d) {
    var r = getRma(db, d.rmaNo);
    if (!ownRma(u, r) && u.role !== 'engineer' && u.role !== 'coordinator') throw new Error('Not allowed');
    return { rma: withAge(r), service: db.all('Service').filter(function (s) { return s.rmaNo === r.rmaNo; }),
      scrap: db.all('Scrap').filter(function (s) { return s.sourceNo === r.rmaNo; }),
      log: db.all('Log').filter(function (l) { return str(l.ref).split(',').indexOf(r.rmaNo) >= 0; }) };
  } };

  A['report.cases'] = { run: function (db, u, d) {
    d = d || {};
    var rows = db.all('RMA').filter(function (r) { return r.status !== S.DRAFT; });
    if (!seesAll(u) && !d.allVisible) rows = rows.filter(function (r) { return ownRma(u, r); });
    rows = rows.map(withAge);
    if (d.scope === 'open') rows = rows.filter(isOpen);
    if (d.scope === 'over6') rows = rows.filter(function (r) { return isOpen(r) && r.ageDays > PENDING_ALERT_DAYS; });
    if (d.scope === 'closed') rows = rows.filter(function (r) { return r.status === S.CLOSED; });
    if (d.q) { var q = str(d.q).toLowerCase();
      rows = rows.filter(function (r) { return [r.rmaNo, r.requestNo, r.serial, r.model, r.customer, r.branch, r.status].join(' ').toLowerCase().indexOf(q) >= 0; }); }
    return rows.sort(function (a, b) { return a.rmaNo < b.rmaNo ? 1 : -1; });
  } };

  /* ----- Users (superadmin) ----- */
  A['users.list'] = { roles: ['superadmin'], run: function (db) { return db.all('Users').map(function (x) { var p = publicUser(x); p.active = str(x.active) !== 'false'; return p; }); } };
  A['users.save'] = { roles: ['superadmin'], run: function (db, u, d) {
    cacheDel(db, 'u:' + str((d.fields && d.fields.username) || d.username || u.username).toLowerCase()); cacheDel(db, 'u:' + u.username);
    var f = d.fields || {}; var username = req(f.username, 'Username').toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error('Username: 3–30 letters, digits, . _ -');
    oneOf(str(f.role), Object.keys(ROLES), 'Role');
    var ex = find(db, 'Users', 'username', username);
    var row = { name: req(f.name, 'Name'), role: f.role, email: str(f.email), active: f.active === false ? 'false' : 'true' };
    if (ex) db.update('Users', 'username', username, row);
    else {
      row.username = username; row.createdAt = nowIso();
      row.passwordHash = hashPw(username, req(f.password, 'Password'));
      db.insert('Users', row);
    }
    log(db, u, 'users.save', username, f.role);
    return { ok: true };
  } };
  A['users.delete'] = { roles: ['superadmin'], run: function (db, u, d) {
    var name = str(d.username).toLowerCase(), x = find(db, 'Users', 'username', name);
    if (!x) throw new Error('User not found');
    if (name === u.username) throw new Error('You cannot delete your own account');
    if (x.role === 'superadmin' && db.all('Users').filter(function (y) { return y.role === 'superadmin' && str(y.active) !== 'false'; }).length <= 1) {
      throw new Error('At least one active Superadmin must remain');
    }
    db.all('Sessions').filter(function (s) { return s.username === name; }).forEach(function (s) { cacheDel(db, 's:' + s.token); db.remove('Sessions', 'token', s.token); });
    db.remove('Users', 'username', name);
    cacheDel(db, 'u:' + name);
    log(db, u, 'users.delete', name, x.name + ' (' + (ROLES[x.role] || x.role) + ')');
    return { ok: true };
  } };

  A['users.resetPassword'] = { roles: ['superadmin'], run: function (db, u, d) {
    cacheDel(db, 'u:' + str((d.fields && d.fields.username) || d.username || u.username).toLowerCase()); cacheDel(db, 'u:' + u.username);
    var x = find(db, 'Users', 'username', d.username); if (!x) throw new Error('User not found');
    if (str(d.password).length < 6) throw new Error('Password must be at least 6 characters');
    db.update('Users', 'username', x.username, { passwordHash: hashPw(x.username, d.password) });
    return { ok: true };
  } };
  A['me.changePassword'] = { run: function (db, u, d) {
    cacheDel(db, 'u:' + str((d.fields && d.fields.username) || d.username || u.username).toLowerCase()); cacheDel(db, 'u:' + u.username);
    if (u.passwordHash !== hashPw(u.username, str(d.oldPassword))) throw new Error('Current password is wrong');
    if (str(d.newPassword).length < 6) throw new Error('New password must be at least 6 characters');
    db.update('Users', 'username', u.username, { passwordHash: hashPw(u.username, d.newPassword) });
    return { ok: true };
  } };
  A.logout = { run: function (db, u, d, token) { cacheDel(db, 's:' + token); db.remove('Sessions', 'token', token); return { ok: true }; } };

  /* ---------------- daily alert (RMA Head) ---------------- */
  function pendingAlert(db) {
    var over = db.all('RMA').filter(function (r) { return isOpen(r); }).map(withAge)
      .filter(function (r) { return r.ageDays > PENDING_ALERT_DAYS; })
      .sort(function (a, b) { return b.ageDays - a.ageDays; });
    var to = emailsOf(usersByRole(db, 'rmahead'));
    if (!over.length || !to) return { sent: false, count: over.length };
    var lines = over.map(function (r) {
      return r.rmaNo + ' | ' + r.ageDays + ' days | ' + r.status + ' | ' + r.model + ' · ' + r.serial + ' | ' + r.branch + ' | ' + r.customer;
    });
    mail(db, to, over.length + ' RMA case(s) pending more than ' + PENDING_ALERT_DAYS + ' days',
      'Cases pending more than ' + PENDING_ALERT_DAYS + ' days (as of ' + today() + '):\n\nRMA No | Age | Status | Product | Branch | Customer\n' + lines.join('\n'));
    log(db, null, 'alert.over6', '', over.length + ' cases');
    return { sent: true, count: over.length };
  }
  A['alert.runNow'] = { roles: ['superadmin'], run: function (db) { return pendingAlert(db); } };

  /* ---------------- setup / seed ---------------- */
  function setup(db, admin) {
    // Adds every default list that is not in the Masters tab yet (safe to run again after an update).
    var have = {};
    db.all('Masters').forEach(function (m) { have[m.parent ? m.type + ':' + m.parent : m.type] = true; });
    // New categories are added to an existing Category list (other lists are only added when missing completely).
    var cats = {};
    db.all('Masters').forEach(function (m) { if (m.type === 'Category') cats[m.value] = true; });
    if (have.Category) DEFAULT_MASTERS.Category.forEach(function (v) { if (!cats[v]) db.insert('Masters', { type: 'Category', value: v, parent: '' }); });
    Object.keys(DEFAULT_MASTERS).forEach(function (k) {
      if (have[k]) return;
      var parts = k.split(':');
      DEFAULT_MASTERS[k].forEach(function (v) { db.insert('Masters', { type: parts[0], value: v, parent: parts[1] || '' }); });
    });
    if (!db.all('Users').length) {
      var a = admin || { username: 'admin', name: 'Superadmin', email: '', password: 'ChangeMe@123' };
      db.insert('Users', { username: a.username, name: a.name, role: 'superadmin', email: a.email || '', active: 'true', createdAt: nowIso(), passwordHash: hashPw(a.username, a.password) });
    }
  }

  /* ---------------- entry point ---------------- */
  function handle(req0, db) {
    try {
      var action = req0 && req0.action;
      if (action === 'login') return { ok: true, data: login(db, req0.data || {}) };
      if (action === 'ping') return { ok: true, data: { pong: true } };
      var u = auth(db, req0.token);
      var a = A[action];
      if (!a) throw new Error('Unknown action: ' + action);
      if (a.roles && u.role !== 'superadmin' && a.roles.indexOf(u.role) < 0) throw new Error('Your role cannot do this');
      var data = a.run(db, u, req0.data || {}, req0.token);
      var out = { ok: true, data: data };
      // After a change, send the new menu counts back so the screen needs no second call.
      if (READ_ACTIONS.indexOf(action) < 0 && action !== 'logout') { try { out.counts = navCounts(db, u); } catch (e) {} }
      return out;
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  }

  return { handle: handle, setup: setup, issueCategory: issueCategory, needsDiagFault: needsDiagFault, ISSUE_SPARE: ISSUE_SPARE, partsNeeded: partsNeeded, PART_TYPES: PART_TYPES, NO_PART: NO_PART, READ_ACTIONS: READ_ACTIONS, SCRAP_DISPOSAL_DAYS: SCRAP_DISPOSAL_DAYS, SCR: SCR, pendingAlert: pendingAlert, SCHEMA: SCHEMA, S: S, ACT: ACT, ROLES: ROLES,
    NO_ISSUES: NO_ISSUES, PHOTO_MAX_BYTES: PHOTO_MAX_BYTES, PHOTO_MAX_COUNT: PHOTO_MAX_COUNT,
    allowedActions: allowedActions, unitNeedsApproval: unitNeedsApproval, UNIT_APPROVERS: UNIT_APPROVERS, hashPw: hashPw, DEFAULT_MASTERS: DEFAULT_MASTERS, PENDING_ALERT_DAYS: PENDING_ALERT_DAYS };
})();

if (typeof module !== 'undefined') module.exports = RMACore;
