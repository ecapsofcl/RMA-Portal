/* Demo mode: the same business logic (core.js), with data stored in this browser (localStorage). */
window.DemoBackend = (function () {
  var DEMO_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  var KEY = 'netfox-rma-demo-v1';
  var mem = null;
  var lastMails = [];

  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { mem = null; }
    if (!mem) { mem = {}; seed(); }
    return mem;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage full or blocked: keep in memory */ } }

  var db = {
    all: function (t) { var m = load(); return (m[t] = m[t] || []); },
    insert: function (t, o) { var m = load(); (m[t] = m[t] || []).push(JSON.parse(JSON.stringify(o))); },
    update: function (t, k, v, p) {
      var rows = db.all(t);
      for (var i = 0; i < rows.length; i++) if (String(rows[i][k]) === String(v)) { for (var f in p) rows[i][f] = p[f] === undefined || p[f] === null ? '' : String(p[f]); return; }
      throw new Error(t + ' ' + v + ' not found');
    },
    remove: function (t, k, v) { var m = load(); m[t] = (m[t] || []).filter(function (r) { return String(r[k]) !== String(v); }); },
    mail: function (to, subject, body) {
      var m = load(); (m.Outbox = m.Outbox || []).push({ at: new Date().toISOString(), to: to, subject: subject, body: body });
      lastMails.push({ to: to, subject: subject });
    },
    uuid: function () { return 'demo-' + Math.random().toString(36).slice(2) + Date.now().toString(36); }
  };

  function call(t, action, data) {
    var r = RMACore.handle({ action: action, token: t, data: data }, db);
    if (!r.ok) throw new Error(action + ': ' + r.error);
    return r.data;
  }
  function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10); }

  function seed() {
    RMACore.setup(db, { username: 'admin', name: 'Superadmin', email: 'admin@example.com', password: 'demo123' });
    var admin = call(null, 'login', { username: 'admin', password: 'demo123' }).token;
    [['head', 'RMA Head', 'rmahead', 'rmahead@example.com'],
     ['gayathri', 'Gayathri', 'coordinator', 'gayathri@example.com'],
     ['eng1', 'Engineer 1', 'engineer', 'eng1@example.com'],
     ['eng2', 'Engineer 2', 'engineer', 'eng2@example.com']].forEach(function (u) {
      call(admin, 'users.save', { fields: { username: u[0], name: u[1], role: u[2], email: u[3], password: 'demo123' } });
    });
    var co = call(null, 'login', { username: 'gayathri', password: 'demo123' }).token;
    var en = call(null, 'login', { username: 'eng1', password: 'demo123' }).token;
    function prod(model, serial, warranty, cust) {
      return { customer: cust, docType: 'DC', docNo: 'DC-' + serial.slice(-3), category: model.indexOf('SFP') >= 0 ? 'SFP' : 'POE', model: model, serial: serial,
        warranty: warranty, complaint: 'Not powering on', accReceived: 'Yes', accessories: 'Adapter' };
    }
    var a = call(co, 'inward.saveDraft', { batch: { receivedDate: daysAgo(18), receivedFrom: 'Branch via stores', branch: 'BLR' }, products: [
      prod('NFPOE-1208G-02G02S', 'NFPOE241129173', 'Under warranty', 'Nuhaa Solutions'),
      prod('NFPOE-2824G-4COMBO-M', 'NFPOE22080100', 'Under warranty', 'Global Technologies'),
      prod('NFPOE-1008G-02S', 'NFPOE22080382', 'Out of warranty', 'Ecaps BLR'),
      prod('NF-SFP-LX-3.3V', 'NF230510Q1681244', 'Under warranty', 'Marvel Infosys')] }).created;
    call(co, 'inward.send', { rmaNos: a });
    a.forEach(function (n) { call(en, 'rmain.decide', { rmaNo: n, approve: true }); });
    call(en, 'diag.save', { rmaNo: a[0], fields: { physicalCheck: 'No issues', photos: [DEMO_PHOTO], checkedDate: daysAgo(16), fullDeviceBurnt: 'No', mbStatus: 'Working', smpsStatus: 'Issue', otherFault: 'None', spareAvailable: 'Yes', action: 'Repair – replace part from stock' } });
    call(en, 'diag.save', { rmaNo: a[1], fields: { physicalCheck: 'No issues', photos: [DEMO_PHOTO], checkedDate: daysAgo(15), fullDeviceBurnt: 'No', mbStatus: 'Issue', smpsStatus: 'Working', otherFault: 'Port', spareAvailable: 'No', action: 'Unit replacement', unitApprovedBy: 'RMA Head', unitApproverName: 'RMA Head', unitRemarks: 'Key customer – special approval' } });
    call(en, 'diag.save', { rmaNo: a[2], fields: { physicalCheck: 'No issues', photos: [DEMO_PHOTO], checkedDate: daysAgo(15), fullDeviceBurnt: 'Yes', action: 'Scrap', scrapReason: 'Full device burnt' } });
    call(en, 'stock.add', { fields: { receivedDate: daysAgo(30), invDc: 'INV-7731', partType: 'SMPS', partModel: 'Hi-Powered120W-52V-L', compatibleSwitch: 'NFPOE-1208G-02G02S', qty: 4 } });
    call(en, 'stock.add', { fields: { receivedDate: daysAgo(30), invDc: 'INV-7731', partType: 'Board', partModel: 'PCB-S21-8FP2G-v1.0', compatibleSwitch: 'NFPOE-1008F-02G', qty: 5 } });
    call(en, 'res.save', { rmaNo: a[0], fields: { partReplaced: 'SMPS', partModelSerial: 'Hi-Powered120W-52V-L', stockPartModel: 'Hi-Powered120W-52V-L', partSource: 'Standby', faultyGoesTo: 'Service', faultDescription: 'No output, burnt smell', faultyPartSerial: 'PF-360W-5212' } });
    call(en, 'out.request', { items: [{ rmaNo: a[0], outStatus: 'Ready to dispatch' }, { rmaNo: a[2], outStatus: 'Scrap' }] });

    var b = call(co, 'inward.saveDraft', { batch: { receivedDate: daysAgo(4), receivedFrom: 'Customer direct', branch: 'CBE' }, products: [
      prod('NFPOE-1008F-02G', 'NFPOE24031712', 'Under warranty', 'Kaisel Computers'),
      prod('NFPOE-0604G-02G', 'NFPOE23040011', 'Out of warranty', 'ABC Systems')] }).created;
    call(co, 'inward.send', { rmaNos: b });
    call(en, 'rmain.decide', { rmaNo: b[0], approve: true });

    call(co, 'inward.saveDraft', { batch: { receivedDate: daysAgo(0), receivedFrom: 'Branch via stores', branch: 'HYD' }, products: [
      prod('NFPOE-1816G-02S-WM', 'NFPOE25090149', 'Under warranty', 'Hitech Madurai')] });
    var svc = call(co, 'svc.list');
    if (svc.length) call(co, 'svc.decide', { serviceId: svc[0].serviceId, approve: true });
    mem.Sessions = [];
    lastMails = [];
    save();
  }

  return {
    handle: function (req) {
      lastMails = [];
      var r = RMACore.handle(req, db);
      save();
      r.demoMails = lastMails.slice();
      return r;
    },
    reset: function () { mem = null; try { localStorage.removeItem(KEY); } catch (e) {} load(); save(); },
    outbox: function () { return (load().Outbox || []).slice().reverse(); }
  };
})();
