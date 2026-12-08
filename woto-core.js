/* WOTO core: session, data layer, shared rules, UI helpers.
   Data stays in this browser unless woto-config.js is filled in; then WOTO_REMOTE
   (woto-remote.js) provides the same storage and login from the shared database. */
(function () {
  'use strict';
  const M = window.WOTO_MASTERS, SET = window.WOTO_SETTINGS, R = window.WOTO_REMOTE;
  const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];

  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };

  const uid = (p) => p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const words = (s) => (String(s || '').trim().match(/\S+/g) || []).length;
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const dayNo = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const ageDays = (r) => Math.max(0, dayNo(new Date()) - dayNo(new Date(r.firstSubmittedAt || r.createdAt)));

  /* ---------- users ---------- */
  /* the preset list, plus users added later, with whatever was changed in Settings laid over */
  const OWN = ['name', 'designation', 'depot', 'role', 'off'];
  const users = (everyone) => {
    const profiles = SET.read().profiles;
    return (R ? R.users : M.users.concat(lsGet('woto.users', []))).map((u) => {
      const p = profiles[u.id] || {}, out = { ...u };
      OWN.forEach((k) => { if (p[k] !== undefined) out[k] = p[k]; });
      return out;
    }).filter((u) => everyone || !u.off);
  };
  const currentUser = () => users().find((u) => u.id === sessionId()) || null;
  function addUser(name, depot) {
    const id = (name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + depot.toLowerCase()).replace(/^-|-$/g, '');
    if (!users(true).some((u) => u.id === id)) {
      if (R) R.addUser({ id, name, depot });
      else lsSet('woto.users', lsGet('woto.users', []).concat({ id, name, depot }));
    }
    return id;
  }
  /* users who are not in the preset list, for the settings and data files */
  const addedUsers = () => R ? R.users.filter((u) => !M.users.some((m) => m.id === u.id)).map((u) => ({ id: u.id, name: u.name, depot: u.depot })) : lsGet('woto.users', []);

  /* ---------- login ----------
     Without a database the PIN is only a convenience lock for shared PCs, NOT security: it is checked
     in the browser. With a database, passwords are checked there and these PIN functions are not used. */
  let memorySession = '';
  const sessionId = () => { if (R) return R.me; try { return sessionStorage.getItem('woto.session') || memorySession; } catch (e) { return memorySession; } };
  function setSession(id) {
    memorySession = id;
    try { if (id) sessionStorage.setItem('woto.session', id); else sessionStorage.removeItem('woto.session'); } catch (e) { /* storage blocked */ }
  }
  /* Salted scramble so that PINs are not stored as plain text. Works on file:// and plain http. */
  function scramble(text) {
    let a = 0x811c9dc5, b = 0x1000193;
    for (let n = 0; n < 2000; n++) {
      for (let i = 0; i < text.length; i++) {
        a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
        b = Math.imul(b ^ (a >>> 7) ^ text.charCodeAt(i), 0x85ebca6b);
      }
    }
    return (a >>> 0).toString(16) + (b >>> 0).toString(16);
  }
  const hasOwnPin = (id) => R ? !R.mustChange : !!lsGet('woto.pins', {})[id];
  function checkPin(id, pin) {
    const p = lsGet('woto.pins', {})[id];
    return p ? scramble(p.salt + pin) === p.hash : pin === M.pin.default;
  }
  /* pin = null puts the user back on the default PIN */
  function setPin(id, pin) {
    const all = lsGet('woto.pins', {});
    if (pin === null) delete all[id];
    else { const salt = uid('s'); all[id] = { salt, hash: scramble(salt + pin) }; }
    lsSet('woto.pins', all);
    if (JSON.stringify(lsGet('woto.pins', {})) !== JSON.stringify(all)) throw new Error('This browser is blocking storage, so the PIN was not saved');
  }
  function login(id, pin) {
    if (R) return R.login(id, pin);
    if (!users().some((u) => u.id === id)) throw new Error('Select your name');
    const tries = lsGet('woto.tries', {}), t = tries[id] || { n: 0, until: 0 };
    if (Date.now() < t.until) throw new Error(`Too many wrong PINs. Try again in ${Math.ceil((t.until - Date.now()) / 1000)} seconds`);
    if (!checkPin(id, pin)) {
      t.n += 1;
      const locked = t.n >= M.pin.maxTries;
      tries[id] = locked ? { n: 0, until: Date.now() + M.pin.lockSeconds * 1000 } : t;
      lsSet('woto.tries', tries);
      throw new Error(locked ? `Too many wrong PINs. Locked for ${M.pin.lockSeconds} seconds` : 'Wrong PIN');
    }
    delete tries[id]; lsSet('woto.tries', tries);
    setSession(id);
  }
  /* with a database this returns a temporary password, to be handed to the user */
  function resetPin(id) {
    if (!isReviewer()) throw new Error('Only a reviewer can reset a PIN');
    if (R) return R.resetPassword(id);
    setPin(id, null);
    const tries = lsGet('woto.tries', {}); delete tries[id]; lsSet('woto.tries', tries);
  }
  function changePin(oldPin, newPin, again) {
    const u = currentUser();
    if (!u) throw new Error('Log in first');
    if (R) {
      if (newPin.length < 8) throw new Error('New password: at least 8 characters');
      if (newPin !== again) throw new Error('The two new passwords do not match');
      return R.changePassword(oldPin, newPin);
    }
    if (!checkPin(u.id, oldPin)) throw new Error('Current PIN is wrong');
    if (!/^\d{4,6}$/.test(newPin)) throw new Error('New PIN must be 4 to 6 digits');
    if (newPin === M.pin.default) throw new Error('Choose a PIN other than the default');
    if (newPin !== again) throw new Error('The two new PINs do not match');
    setPin(u.id, newPin);
  }

  /* ---------- storage (IndexedDB) ---------- */
  let dbp;
  function db() {
    return dbp || (dbp = new Promise((res, rej) => {
      const q = indexedDB.open('woto', 3);
      q.onupgradeneeded = (e) => {
        if (e.oldVersion < 1) {
          q.result.createObjectStore('req', { keyPath: 'uid' });
          q.result.createObjectStore('files', { keyPath: 'id' });
        }
        if (e.oldVersion < 2) q.result.createObjectStore('prop', { keyPath: 'id' });
        if (e.oldVersion < 3) { q.result.createObjectStore('meta', { keyPath: 'id' }); numberExisting(q.transaction); }
      };
      q.onblocked = () => toast('Close other WOTO tabs and reload to finish the upgrade', true);
      q.onsuccess = () => { q.result.onversionchange = () => q.result.close(); res(q.result); };
      q.onerror = () => rej(q.error);
    }));
  }
  async function read(name, method, arg) {
    const d = await db();
    return new Promise((res, rej) => {
      const q = d.transaction(name).objectStore(name)[method](arg);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  }
  /* ---------- numbering: R26001 / P26001 = prefix + creation year + sequence ---------- */
  const SERIES = { R: 'req', P: 'prop' };
  const seriesKey = (prefix, iso) => prefix + String(new Date(iso).getFullYear()).slice(2);
  function nextInSeries(key, used, counters) {
    let max = counters[key] || 0;
    used.forEach((no) => { if (no.length === 6 && no.startsWith(key)) max = Math.max(max, Number(no.slice(3))); });
    if (max >= 999) throw new Error('Number series ' + key + ' is full (999)');
    counters[key] = max + 1;
    return key + String(max + 1).padStart(3, '0');
  }
  const makeNote = (text, extra) => {
    const u = currentUser();
    return { id: uid('note'), at: new Date().toISOString(), by: u ? u.name : 'System', text, ...extra };
  };
  /* Gives a number to every record in `items` that has none, an old style one, or one already in `used`. */
  function assignNumbers(prefix, items, used, counters) {
    const valid = new RegExp('^' + prefix + '\\d{5}$'), need = [];
    items.forEach((x) => { if (valid.test(x.no) && !used.has(x.no)) used.add(x.no); else need.push(x); });
    need.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((x) => {
      const old = x.no;
      x.no = nextInSeries(seriesKey(prefix, x.createdAt), used, counters);
      used.add(x.no);
      if (old) x.notes = (x.notes || []).concat(makeNote('Earlier number: ' + old, { by: 'System' }));
    });
  }
  /* Keeps the numbers quoted inside other records in step. */
  function relink(reqs, props, allReqs, allProps) {
    const rn = new Map(allReqs.map((r) => [r.uid, r.no])), pn = new Map(allProps.map((p) => [p.id, p.no]));
    reqs.forEach((r) => {
      if (r.proposition && pn.has(r.proposition.id)) r.proposition.no = pn.get(r.proposition.id);
      (r.notes || []).forEach((n) => { if (n.cloneOf && rn.has(n.cloneOf)) n.text = 'Clone-' + rn.get(n.cloneOf); });
    });
    props.forEach((p) => p.items.forEach((i) => { if (rn.has(i.uid)) i.no = rn.get(i.uid); }));
  }
  /* One-time renumbering of data saved by earlier versions (runs inside the upgrade). */
  function numberExisting(t) {
    t.objectStore('req').getAll().onsuccess = (a) => {
      t.objectStore('prop').getAll().onsuccess = (b) => {
        const reqs = a.target.result, props = b.target.result, counters = {};
        assignNumbers('R', reqs, new Set(), counters);
        assignNumbers('P', props, new Set(), counters);
        relink(reqs, props, reqs, props);
        reqs.forEach((r) => t.objectStore('req').put(r));
        props.forEach((p) => t.objectStore('prop').put(p));
        Object.entries(counters).forEach(([id, n]) => t.objectStore('meta').put({ id, n }));
      };
    };
  }
  /* Reserves the next number. One transaction, so two open tabs cannot get the same one. */
  async function nextNo(prefix, iso) {
    if (R) return R.nextNo(prefix, iso);
    const d = await db(), key = seriesKey(prefix, iso);
    return new Promise((res, rej) => {
      const t = d.transaction(['meta', SERIES[prefix]], 'readwrite');
      let no, failure;
      t.objectStore('meta').get(key).onsuccess = (a) => {
        t.objectStore(SERIES[prefix]).getAll().onsuccess = (b) => {
          const counters = { [key]: a.target.result ? a.target.result.n : 0 };
          try {
            no = nextInSeries(key, b.target.result.map((x) => x.no), counters);
            t.objectStore('meta').put({ id: key, n: counters[key] });
          } catch (e) { failure = e; }
        };
      };
      t.oncomplete = () => failure ? rej(failure) : res(no);
      t.onerror = t.onabort = () => rej(t.error);
    });
  }

  /* Brings records saved by earlier versions up to the current shape. */
  const OLD_STATUS = { Submitted: 'Under Admin Approval', 'Under Scrutiny': 'Under Finance Concurrence' };
  const normaliseProp = (p) => p && Object.assign({ notes: [] }, p, { status: OLD_STATUS[p.status] || p.status });
  function normalise(r) {
    if (!r) return r;
    ['priority', 'revision'].forEach((k) => { if (r[k] != null) r[k] = Number(r[k]) || null; });
    const renamed = SET.profile(r.ownerId).name;
    if (renamed) r.ownerName = renamed;
    const dept = (v) => M.departments.includes(v) ? v : (v ? 'Others' : '');
    if (r.department === undefined) {
      r.department = dept(r.branch); delete r.branch;
      if (r.submitted) { r.submitted.department = dept(r.submitted.branch); delete r.submitted.branch; }
    }
    if (r.department && !M.departments.includes(r.department)) r.department = 'Others';
    if (r.proposition) r.proposition.status = OLD_STATUS[r.proposition.status] || r.proposition.status;
    return Object.assign({ notes: [], estCost: '', estimate: null, estimateHistory: [], estimation: null, estimationPast: [], returned: null }, r);
  }
  const store = {
    list: async () => (await read('req', 'getAll')).map(normalise),
    get: async (id) => normalise(await read('req', 'get', id)),
    getFile: (id) => read('files', 'get', id),
    prefetch: async () => {},
    listProps: async () => (await read('prop', 'getAll')).map(normaliseProp),
    getProp: async (id) => normaliseProp(await read('prop', 'get', id)),
    async save(reqs, files = [], removeReqs = [], removeFiles = [], props = []) {
      const d = await db();
      return new Promise((res, rej) => {
        const t = d.transaction(['req', 'files', 'prop'], 'readwrite');
        reqs.forEach((r) => t.objectStore('req').put(r));
        files.forEach((f) => t.objectStore('files').put(f));
        removeReqs.forEach((id) => t.objectStore('req').delete(id));
        removeFiles.forEach((id) => t.objectStore('files').delete(id));
        props.forEach((p) => t.objectStore('prop').put(p));
        t.oncomplete = () => res();
        t.onerror = t.onabort = () => rej(t.error);
      });
    }
  };

  /* the same functions, served by the shared database and the Drive bridge */
  if (R) {
    /* the network can fail at any point: say so rather than fail silently */
    window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); toast((e.reason && e.reason.message) || 'Something went wrong. Reload the page.', true); });
    const note = (m) => toast(m);
    const signedIn = (empty, fn) => async (a) => R.me ? fn(a) : empty;
    Object.assign(store, {
      list: signedIn([], async () => (await R.list()).map(normalise)),
      get: signedIn(undefined, async (id) => normalise(await R.get(id))),
      getFile: (id) => R.getFile(id, note),
      prefetch: (ids) => R.prefetch(ids),
      listProps: signedIn([], async () => (await R.listProps()).map(normaliseProp)),
      getProp: signedIn(undefined, async (id) => normaliseProp(await R.getProp(id))),
      save: (reqs, files = [], removeReqs = [], removeFiles = [], props = []) => R.save(reqs, files, removeReqs, removeFiles, props, note)
    });
  }

  /* ---------- shared rules ---------- */
  const LIVE = ['queue', 'returned', 'propositioned'];
  const STATUS = { draft: 'Draft', queue: 'In-Queue', returned: 'Returned for correction', propositioned: 'Propositioned', withdrawn: 'Withdrawn' };
  const statusText = (r) => r.status === 'propositioned' && r.proposition
    ? 'Propositioned: ' + r.proposition.status : STATUS[r.status];
  const log = (r, action, note) => {
    const u = currentUser();
    r.history.push({ at: new Date().toISOString(), by: u ? u.name : 'System', action, note: note || '', rev: r.revision });
    r.updatedAt = new Date().toISOString();
  };

  /* Returns the owner's live items numbered 1..n. Optionally moves one to newPos. */
  function sequence(all, ownerId, movedUid, newPos) {
    const mine = all.filter((r) => r.ownerId === ownerId && LIVE.includes(r.status))
      .sort((a, b) => (a.priority || 1e9) - (b.priority || 1e9) || String(a.firstSubmittedAt).localeCompare(String(b.firstSubmittedAt)));
    if (movedUid) {
      const i = mine.findIndex((r) => r.uid === movedUid);
      if (i >= 0) {
        const [item] = mine.splice(i, 1);
        mine.splice(Math.min(Math.max(newPos, 1), mine.length + 1) - 1, 0, item);
      }
    }
    const changed = [];
    mine.forEach((r, i) => {
      if (r.priority !== i + 1) { r.priority = i + 1; r.updatedAt = new Date().toISOString(); changed.push(r); }
    });
    return changed;
  }

  /* ---------- page libraries, loaded when first needed ----------
     PDF and Excel code is about 1.9 MB. Loading it with every page made Proposition and Sanctions slow to open. */
  const LIBS = { pdf: [['vendor/jspdf.umd.min.js', 'vendor/pdf-lib.min.js'], ['vendor/jspdf.plugin.autotable.min.js']], excel: [['vendor/exceljs.min.js']] };
  const libLoaded = {};
  const addScript = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res;
    s.onerror = () => rej(new Error('Could not load ' + src + '. Keep the "vendor" folder beside the WOTO files, and check the connection.'));
    document.head.appendChild(s);
  });
  function libs(...names) {
    return Promise.all(names.map((n) => libLoaded[n] || (libLoaded[n] = LIBS[n].reduce((p, group) => p.then(() => Promise.all(group.map(addScript))), Promise.resolve())
      .catch((e) => { delete libLoaded[n]; throw e; }))));
  }

  /* ---------- estimates and files ---------- */
  const isReviewer = () => !!currentUser() && currentUser().role === 'reviewer';
  const money = (v) => v === '' || v == null ? '—' : '₹ ' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  function estimationText(e) {
    if (!e) return '';
    if (e.status === 'received') return 'Received';
    if (e.status === 'dropped') return 'Dropped';
    return e.reminders.length ? 'Reminded-' + e.reminders.length : 'Requested';
  }
  const estimateLink = (r) => r.estimate
    ? `<button type="button" class="link" data-file="${esc(r.estimate.fileId)}" data-title="${esc(r.estimate.docName || '')}" title="${esc(r.estimate.no)}">${esc(r.estimate.sameAsRate && r.estimate.docName ? r.estimate.docName : r.estimate.no)}</button>` : '—';
  /* the name to show for a document opened from a link that carries one, such as an estimate that reuses the rate reference PDF */
  let hint = '';
  document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-title]'); hint = t && t.dataset.file ? t.dataset.title : ''; }, true);
  function fileRecord(f, mb) {
    const max = Math.min(mb || M.limits.fileMB, 25); /* 25 MB is the most the Drive bridge accepts */
    if (!ALLOWED.includes(f.type)) throw new Error('Attachment must be PDF, JPG or PNG');
    if (f.size > max * 1048576) throw new Error('Attachment is larger than ' + max + ' MB');
    return { id: uid('file'), name: f.name, type: f.type, size: f.size, blob: f };
  }
  /* ---------- named documents ----------
     Rate references and estimates carry a name typed by the user. The stored file is a PDF of that name. */
  const safeName = (title) => String(title || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120) || 'document';
  const baseName = (name) => String(name || '').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  /* Places one picture on an A4 page. */
  async function imageToPdf(blob, title) {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    /* toDataURL is immediate; toBlob can wait for the browser to be idle */
    const jpg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), (ch) => ch.charCodeAt(0));
    const wide = c.width > c.height, PW = wide ? 842 : 595, PH = wide ? 595 : 842;
    const z = Math.min((PW - 48) / c.width, (PH - 48) / c.height), w = c.width * z, h = c.height * z;
    const draw = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((PW - w) / 2).toFixed(2)} ${((PH - h) / 2).toFixed(2)} cm /I Do Q`;
    const hex = 'FEFF' + Array.from({ length: title.length }, (_, n) => title.charCodeAt(n).toString(16).padStart(4, '0')).join('');
    const parts = [], offsets = [], enc = new TextEncoder();
    let size = 0;
    const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, ...body) => { offsets[n] = size; add(n + ' 0 obj\n'); body.forEach(add); add('\nendobj\n'); };
    add('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream');
    obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(6, `<< /Title <${hex}> >>`);
    const xref = size;
    add('xref\n0 7\n0000000000 65535 f \n' + [1, 2, 3, 4, 5, 6].map((n) => String(offsets[n]).padStart(10, '0') + ' 00000 n \n').join(''));
    add(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  async function asPdf(rec, title) {
    let blob = rec.blob;
    if (rec.type !== 'application/pdf') {
      try { blob = await imageToPdf(blob, title); } catch (e) { throw new Error('The picture "' + rec.name + '" could not be read'); }
    }
    return { id: rec.id, name: safeName(title) + '.pdf', type: 'application/pdf', size: blob.size, blob };
  }
  /* A newly chosen file, saved as <title>.pdf */
  const namedFile = async (file, title) => asPdf(fileRecord(file), title);
  /* Gives an already stored file a new name; returns the record to save. */
  async function renamedFile(id, title) {
    const f = await store.getFile(id);
    if (!f) throw new Error('The attached document is missing');
    return asPdf(f, title);
  }
  /* The wording that goes into a "Rate Ref." column. */
  const rateName = (r) => (r.estimate && r.estimate.docName) || (r.files.rate && r.files.rate.title) || r.rateName || '';

  async function openFile(id) {
    let f = await store.getFile(id);
    if (!f || !ALLOWED.includes(f.type)) return toast('Attachment not available', true);
    if (hint) { f = Object.assign({}, f, { name: safeName(hint) + (/\.[a-z0-9]+$/i.test(f.name) ? f.name.slice(f.name.lastIndexOf('.')) : '') }); hint = ''; }
    let d = document.getElementById('filebox');
    if (!d) { d = document.createElement('dialog'); d.id = 'filebox'; document.body.appendChild(d); }
    d.innerHTML = `<h3>${esc(f.name)}</h3><p class="mute">${Math.max(1, Math.round(f.size / 1024))} KB</p><div class="actions"><button type="button" class="pri" data-f="open">Open</button><button type="button" data-f="save">Download</button><button type="button" data-f="x">Close</button></div>`;
    d.onclick = (e) => {
      e.stopPropagation();
      const a = e.target.dataset.f;
      if (!a) return;
      if (a === 'open') {
        const w = window.open('', '_blank');
        if (!w) return download(f.name, f.blob, f.type);
        w.opener = null; w.location.href = URL.createObjectURL(f.blob);
      }
      if (a === 'save') download(f.name, f.blob, f.type);
      d.close();
    };
    d.showModal();
  }

  /* ---------- notes (kind: 'req' or 'prop') ---------- */
  const canNote = (kind, rec) => !!currentUser() && (isReviewer() || (kind === 'req' && rec.ownerId === currentUser().id));
  function notesBlock(kind, rec, readOnly) {
    const id = kind === 'req' ? rec.uid : rec.id;
    return '<h3>Notes</h3>' + (rec.notes.length ? '<ul>' + rec.notes.map((n) => `<li><span class="mute">${esc(fmtDateTime(n.at))} · ${esc(n.by)}</span><br>${esc(n.text)}</li>`).join('') + '</ul>' : '<p class="mute">No notes yet.</p>') +
      (!readOnly && canNote(kind, rec) ? `<div class="addnote"><textarea rows="2" maxlength="500" placeholder="Write a note" aria-label="New note"></textarea><button type="button" class="sm" data-addnote="${kind}" data-id="${esc(id)}">Add note</button></div>` : '');
  }
  async function addNote(kind, id, text) {
    const rec = kind === 'req' ? await store.get(id) : await store.getProp(id);
    if (!rec || !canNote(kind, rec)) throw new Error('You cannot add a note here');
    if (!text.trim()) throw new Error('Write the note first');
    rec.notes.push(makeNote(text.trim()));
    rec.updatedAt = new Date().toISOString();
    if (kind === 'req') await store.save([rec]); else await store.save([], [], [], [], [rec]);
    return rec;
  }
  const noteLine = (rec) => rec.notes.length ? `<div class="note">Note: ${esc(rec.notes[rec.notes.length - 1].text)}${rec.notes.length > 1 ? ` (+${rec.notes.length - 1} more)` : ''}</div>` : '';

  /* ---------- PID ---------- */
  function checkPid(pid, props, selfId) {
    if (!new RegExp(M.pid.pattern).test(pid)) throw new Error('PID must be in the format ' + M.pid.example);
    const other = props.find((p) => p.pid === pid && p.id !== selfId);
    if (other) throw new Error('This PID is already used by ' + other.no);
    return pid;
  }

  /* ---------- JSON exchange ---------- */
  const toDataURL = (blob) => new Promise((res, rej) => {
    const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(blob);
  });
  function fromDataURL(url, type) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type });
  }
  async function exportJSON() {
    const requisitions = await store.list();
    const proposals = await store.listProps();
    const records = requisitions.concat(proposals);
    records.forEach((x) => { delete x._v; });
    const files = R ? [] : await read('files', 'getAll');
    let missing = 0;
    if (R) {
      const ids = [...fileIds([records, SET.exportData()])]; /* settings too: letterhead pictures */
      toast('Collecting ' + ids.length + ' document(s)…');
      await R.prefetch(ids);
      for (let i = 0; i < ids.length; i++) {
        toast('Collecting document ' + (i + 1) + ' of ' + ids.length + '…');
        const f = await R.getFile(ids[i]);
        if (f) files.push(f); else missing += 1;
      }
    }
    const out = [];
    for (const f of files) out.push({ id: f.id, name: f.name, type: f.type, size: f.size, data: await toDataURL(f.blob) });
    download('WOTO_data_' + new Date().toISOString().slice(0, 10) + '.json',
      JSON.stringify({ app: 'WOTO', version: 2, exportedAt: new Date().toISOString(), users: addedUsers(), settings: SET.exportData(), requisitions, proposals, files: out }), 'application/json');
    if (missing) toast(missing + ' document(s) could not be found and are not in the file', true);
  }
  /* the ids of all documents mentioned anywhere inside the records */
  function fileIds(value, found = new Set()) {
    if (typeof value === 'string') { if (/^file-[a-z0-9]+-[a-z0-9]+$/.test(value)) found.add(value); }
    else if (value && typeof value === 'object') Object.values(value).forEach((v) => fileIds(v, found));
    return found;
  }
  /* Merge rule: the copy updated later wins; notes from both copies are kept.
     A record keeps the number it has on this PC; a new one whose number is taken gets the next free one. */
  function merge(incoming, local, key) {
    const have = new Map(local.map((x) => [x[key], x])), changed = [], fresh = [];
    incoming.forEach((x) => {
      delete x._v;
      const mine = have.get(x[key]);
      if (!mine) return fresh.push(x);
      const newer = x.updatedAt > mine.updatedAt, win = newer ? x : mine;
      const notes = new Map(x.notes.concat(mine.notes).map((n) => [n.id, n]));
      if (!newer && notes.size === mine.notes.length) return;
      win.notes = [...notes.values()].sort((a, b) => a.at.localeCompare(b.at));
      win.no = mine.no;
      if (mine._v) {
        win._v = mine._v;
        /* the shared database never lets a history entry disappear */
        const all = new Map((win === x ? mine.history.concat(x.history) : mine.history).map((h) => [JSON.stringify(Object.entries(h).sort()), h]));
        win.history = [...all.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
      }
      changed.push(win);
    });
    return { changed, fresh };
  }
  async function importJSON(text) {
    const j = JSON.parse(text);
    if (j.app !== 'WOTO' || !Array.isArray(j.requisitions)) throw new Error('This is not a WOTO data file.');
    if (R && !isReviewer()) throw new Error('Only a reviewer can import into the shared database');
    /* users and settings first, so that new departments and names are known while the records are read */
    (j.users || []).forEach((u) => addUser(String(u.name), String(u.depot)));
    const settings = SET.mergeData(j.settings);
    const localR = await store.list(), localP = await store.listProps(), counters = {};
    const r = merge(j.requisitions.filter((x) => x && x.uid && STATUS[x.status] && Array.isArray(x.history)).map(normalise), localR, 'uid');
    const p = merge((j.proposals || []).filter((x) => x && x.id && Array.isArray(x.items)).map(normaliseProp), localP, 'id');
    assignNumbers('R', r.fresh, new Set(localR.map((x) => x.no)), counters);
    assignNumbers('P', p.fresh, new Set(localP.map((x) => x.no)), counters);
    const reqs = r.changed.concat(r.fresh), props = p.changed.concat(p.fresh);
    const over = (local, add, key) => [...new Map(local.concat(add).map((x) => [x[key], x])).values()];
    relink(reqs, props, over(localR, reqs, 'uid'), over(localP, props, 'id'));
    if (R) {
      /* every record needs a known owner; someone who has left is added switched off */
      reqs.forEach((x) => {
        if (!users(true).some((u) => u.id === x.ownerId)) R.addUser({ id: x.ownerId, name: x.ownerName || x.ownerId, depot: x.depot || '', off: true });
      });
    }
    const wanted = R ? fileIds([reqs, props, j.settings || {}]) : null;
    const files = (j.files || []).filter((f) => ALLOWED.includes(f.type) && (!wanted || wanted.has(f.id)))
      .map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, blob: fromDataURL(f.data, f.type) }));
    await store.save(reqs, files, [], [], props);
    const all = await store.list();
    for (const o of new Set(all.map((x) => x.ownerId))) await store.save(sequence(all, o));
    return { records: reqs.length + props.length, settings };
  }
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- UI ---------- */
  function toast(msg, bad) {
    const t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    (document.querySelector('dialog[open]') || document.body).appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }
  const userLabel = (u) => `${esc(u.name)} (${esc(u.depot)}${u.role === 'reviewer' ? ' · Reviewer' : ''})`;
  const userOptions = (first) => `<option value="">${first}</option>` + users().map((u) => `<option value="${esc(u.id)}">${userLabel(u)}</option>`).join('');
  const pinInput = (name, label) => `<label class="f c4"><span>${label}</span><input name="${name}" type="password" ${R ? 'maxlength="72"' : 'inputmode="numeric" maxlength="6"'} autocomplete="off"></label>`;
  const SECRET = R ? 'password' : 'PIN';

  /* Draws the top bar. Until someone logs in, the page content stays hidden behind the login box. */
  function header(active) {
    const el = document.getElementById('hdr'), main = document.querySelector('main'), u = currentUser();
    const nav = [['index.html', 'Hub'], ['requisition.html', 'Requisition'], ['proposition.html', 'Proposition'], ['sanctions.html', 'Sanctions'], ['settings.html', 'Settings']];
    el.innerHTML = '<div class="brand"><b>WOTO</b><span>New Works Tracker</span></div>' + (u
      ? '<nav>' + nav.map((n) => `<a href="${n[0]}" class="${n[1] === active ? 'on' : ''}">${n[1]}</a>`).join('') +
        `</nav><div class="who"><span title="${esc(u.designation || '')}">${userLabel(u)}</span><button class="sm" data-me="pin">Change ${SECRET}</button><button class="sm" data-me="out">Logout</button></div>`
      : '');
    main.hidden = !u;
    if (R && R.problem) return problemBox(main);
    if (!u) return R && R.needCode ? officeBox(main) : loginBox(main);
    if (R) R.onExpired = loginAgain;
    el.querySelector('.who').addEventListener('click', (e) => {
      const a = e.target.dataset.me;
      if (a === 'out') { if (R) R.logout(); else setSession(''); location.reload(); }
      if (a === 'pin') pinDialog();
    });
    if (!hasOwnPin(u.id)) {
      const w = document.createElement('div');
      w.className = 'warn pinwarn';
      w.textContent = R ? 'You are using a temporary password. Nothing can be saved until you change it with "Change password" at the top right.' : 'You are using the default PIN. Please change it with "Change PIN" at the top right.';
      main.prepend(w);
      if (R) pinDialog();
    }
  }
  const box = (main, html) => {
    const f = document.createElement('form');
    f.className = 'card login'; f.noValidate = true; f.innerHTML = html;
    main.before(f);
    return f;
  };
  function problemBox(main) {
    main.hidden = true;
    const f = box(main, `<h2>Cannot start</h2><p class="over">${esc(R.problem)}</p><div class="actions"><button type="submit" class="pri">Try again</button><a class="btn" href="check.html">Connection check</a></div>`);
    f.addEventListener('submit', (e) => { e.preventDefault(); location.reload(); });
  }
  /* once on each PC; the list of names is not given out without it */
  function officeBox(main) {
    const f = box(main, `<h2>Office code</h2><div class="grid"><label class="f c4"><span>Office code</span><input name="code" type="password" autocomplete="off"></label></div><p class="over" data-err></p><div class="actions"><button type="submit" class="pri">Continue</button></div><p class="mute">Asked once on each PC. Your reviewer has it.</p>`);
    f.elements.code.focus();
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      try { R.useOfficeCode(f.elements.code.value.trim()); location.reload(); }
      catch (x) { f.querySelector('[data-err]').textContent = x.message; }
    });
  }
  /* the session lapsed while a screen was open: log in again without losing what is typed */
  function loginAgain() {
    if (document.querySelector('#again[open]')) return;
    let d = document.getElementById('again');
    if (!d) { d = document.createElement('dialog'); d.id = 'again'; document.body.appendChild(d); }
    d.innerHTML = `<form novalidate><h2>Log in again</h2><p class="mute">Your session has ended. What you have typed is still here.</p><div class="grid">${pinInput('pw', 'Password')}</div><p class="over" data-err></p><div class="actions"><button type="submit" class="pri">Log in</button><button type="button" data-x>Cancel</button></div></form>`;
    const f = d.querySelector('form');
    d.querySelector('[data-x]').addEventListener('click', () => d.close());
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      try { R.login(R.me, f.elements.pw.value); d.close(); toast('Logged in. Now repeat what you were doing.'); }
      catch (x) { f.querySelector('[data-err]').textContent = x.message; }
    });
    d.showModal();
  }
  function loginBox(main) {
    const f = document.createElement('form');
    f.className = 'card login'; f.noValidate = true;
    f.innerHTML = `<h2>Login</h2><div class="grid"><label class="f c4"><span>Name</span><select name="user">${userOptions('Select your name…')}</select></label>${pinInput('pin', R ? 'Password' : 'PIN')}</div><p class="over" data-err></p><div class="actions"><button type="submit" class="pri">Login</button>${R ? '<button type="button" data-code>Change office code</button>' : ''}</div><p class="mute">${R ? 'First time, or forgotten? Ask a reviewer for a temporary password.' : `First time? ${M.pin.default === '1234' ? 'The default PIN is 1234.' : 'Ask a reviewer for the default PIN.'} Change it after logging in.`}</p>`;
    main.before(f);
    if (R) f.querySelector('[data-code]').addEventListener('click', () => { R.forgetOfficeCode(); location.reload(); });
    if (!R && !users().length) f.querySelector('[data-err]').textContent = 'No names yet: fill in woto-config.js for the shared database, or replace local-users.js (see SETUP.md).';
    f.elements.user.value = lsGet('woto.lastUser', '');
    (f.elements.user.value ? f.elements.pin : f.elements.user).focus();
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        login(f.elements.user.value, f.elements.pin.value);
        lsSet('woto.lastUser', f.elements.user.value);
        location.reload();
      } catch (x) { f.querySelector('[data-err]').textContent = x.message; f.elements.pin.value = ''; f.elements.pin.focus(); }
    });
  }
  function account(html) {
    let d = document.getElementById('acct');
    if (!d) { d = document.createElement('dialog'); d.id = 'acct'; document.body.appendChild(d); }
    d.innerHTML = html;
    d.querySelector('[data-x]').addEventListener('click', () => d.close());
    if (!d.open) d.showModal();
    return d;
  }
  function pinDialog() {
    const d = account(`<form novalidate><h2>Change ${SECRET}</h2><div class="grid">${pinInput('old', 'Current ' + SECRET)}${pinInput('next', R ? 'New password (at least 8 characters)' : 'New PIN (4 to 6 digits)')}${pinInput('again', 'Repeat new ' + SECRET)}</div><p class="over" data-err></p><div class="actions"><button type="submit" class="pri">Save</button><button type="button" data-x>Cancel</button></div></form>`);
    const f = d.querySelector('form');
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        changePin(f.elements.old.value, f.elements.next.value, f.elements.again.value);
        d.close();
        document.querySelectorAll('.pinwarn').forEach((w) => w.remove());
        toast(SECRET.replace(/^p/, 'P') + ' changed');
      } catch (x) { f.querySelector('[data-err]').textContent = x.message; }
    });
  }
  window.WOTO = { libs, M, SET, ALLOWED, LIVE, STATUS, store, uid, esc, words, fmtDate, fmtDateTime, ageDays, currentUser, users, addUser, addedUsers, resetPin, pinDialog, statusText, log, sequence, isReviewer, money, today, estimationText, estimateLink, fileRecord, openFile, safeName, baseName, namedFile, renamedFile, rateName, nextNo, makeNote, checkPid, notesBlock, addNote, noteLine, exportJSON, importJSON, download, toast, header };
})();
