/* WOTO connection to the shared database (Supabase) and the Google Drive bridge.
   Does nothing while woto-config.js is empty. Loaded before woto-settings.js and woto-core.js. */
window.WOTO_REMOTE = (function () {
  'use strict';
  const C = window.WOTO_CLOUD || {};
  if (!C.url && !C.key && !C.bridge) return null;
  const base = String(C.url || '').replace(/\/+$/, '');

  const get = (store, k) => { try { return window[store].getItem(k) || ''; } catch (e) { return ''; } };
  const put = (store, k, v) => { try { if (v) window[store].setItem(k, v); else window[store].removeItem(k); } catch (e) { /* storage blocked */ } };
  const R = { me: '', needCode: false, mustChange: false, users: [], settings: null, problem: '', onExpired: null };
  const token = () => get('sessionStorage', 'woto.token');
  const office = () => get('localStorage', 'woto.office');

  /* ---------- calls ---------- */
  const NO_NET = 'Cannot reach the database. Check the internet connection and try again.';
  const headers = () => {
    const h = { apikey: C.key, 'Content-Type': 'application/json' };
    if (/^ey/.test(C.key)) h.Authorization = 'Bearer ' + C.key;
    return h;
  };
  function answer(status, text) {
    let body = null;
    try { body = JSON.parse(text); } catch (e) { /* not JSON */ }
    if (status >= 200 && status < 300) {
      if (body && body.error) throw new Error(body.error);
      return body;
    }
    const message = (body && body.message) || 'The database refused the request (' + status + ')';
    if (/Please log in again/.test(message)) return expired();
    throw new Error(message);
  }
  function expired() {
    diskClear();
    put('sessionStorage', 'woto.token', '');
    if (R.onExpired) R.onExpired();
    throw new Error('Your session has ended. Enter your password, then try again.');
  }
  async function rpc(fn, args) {
    let res, text;
    try {
      res = await fetch(base + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(), body: JSON.stringify(args) });
      text = await res.text();
    } catch (e) { throw new Error(NO_NET); }
    return answer(res.status, text);
  }
  /* The screens read settings and users as they start, so these few calls wait for the reply. */
  function rpcNow(fn, args) {
    const x = new XMLHttpRequest();
    try {
      x.open('POST', base + '/rest/v1/rpc/' + fn, false);
      const h = headers();
      Object.keys(h).forEach((k) => x.setRequestHeader(k, h[k]));
      x.send(JSON.stringify(args));
    } catch (e) { throw new Error(NO_NET); }
    return answer(x.status, x.responseText);
  }

  /* ---------- start, login, users ---------- */
  function boot(code) {
    const b = rpcNow('woto_boot', { p_token: token() || null, p_office: code === undefined ? office() || null : code });
    R.me = b.me || ''; R.needCode = !!b.needCode; R.mustChange = !!b.mustChange;
    R.users = b.users || []; R.settings = b.settings;
    if (!R.me) put('sessionStorage', 'woto.token', '');
    return b;
  }
  R.useOfficeCode = function (code) {
    if (!code) throw new Error('Enter the office code');
    const b = rpcNow('woto_boot', { p_token: null, p_office: code });
    if (b.needCode) throw new Error('Wrong office code');
    put('localStorage', 'woto.office', code);
  };
  R.forgetOfficeCode = () => put('localStorage', 'woto.office', '');
  R.login = function (id, password) {
    if (!id) throw new Error('Select your name');
    const r = rpcNow('woto_login', { p_office: office(), p_id: id, p_password: password });
    put('sessionStorage', 'woto.token', r.token);
    if (token() !== r.token) throw new Error('This browser is blocking storage, so WOTO cannot keep you logged in');
  };
  R.logout = function () {
    diskClear();
    try { rpcNow('woto_logout', { p_token: token() }); } catch (e) { /* the session lapses by itself */ }
    put('sessionStorage', 'woto.token', '');
  };
  R.changePassword = function (old, next) {
    rpcNow('woto_change_password', { p_token: token(), p_old: old, p_new: next });
    R.mustChange = false;
  };
  R.resetPassword = (id) => rpcNow('woto_reset_password', { p_token: token(), p_id: id }).temporary;
  R.addUser = function (user) {
    rpcNow('woto_add_user', { p_token: token(), p_user: user });
    if (!R.users.some((u) => u.id === user.id)) R.users.push(user);
  };
  R.saveOffice = (patch, what) => { R.settings = rpcNow('woto_save_office', { p_token: token(), p_patch: patch, p_what: what }); };
  R.saveProfile = (id, patch) => { R.settings = rpcNow('woto_save_profile', { p_token: token(), p_id: id, p_patch: patch }); };

  /* ---------- documents, through the Drive bridge ---------- */
  async function bridge(body) {
    if (!C.bridge) throw new Error('The Drive bridge address is missing in woto-config.js');
    let res, out;
    try {
      /* sent as plain text so that the browser does not ask Apps Script for permission first */
      res = await fetch(C.bridge, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
      out = await res.json();
    } catch (e) { throw new Error('Cannot reach the document store (Google Drive bridge). Try again, or run check.html.'); }
    if (out.error) { if (/Please log in again/.test(out.error)) return expired(); throw new Error(out.error); }
    return out;
  }
  const toBase64 = (blob) => new Promise((res, rej) => {
    const f = new FileReader(); f.onload = () => res(String(f.result).split(',')[1] || ''); f.onerror = () => rej(f.error); f.readAsDataURL(blob);
  });
  /* Documents already opened are kept in two places: in memory for this page, and on this PC for the
     rest of the login, so that moving from one screen to another does not fetch them again.
     The PC copy belongs to one login (it is ignored after a new login and wiped at logout, when the
     session ends, and on the login screen) and is trimmed to about 120 MB. */
  const cache = new Map(), inflight = new Map();
  const DOCS = 'docs', KEEP_MS = 12 * 3600e3, KEEP_BYTES = 120 * 1048576;
  let dbp = null;
  const docDb = () => dbp || (dbp = new Promise((res) => {
    try {
      const q = indexedDB.open('woto-doc-cache', 1);
      q.onupgradeneeded = () => q.result.createObjectStore(DOCS, { keyPath: 'id' });
      q.onsuccess = () => res(q.result);
      q.onerror = q.onblocked = () => res(null);
    } catch (e) { res(null); }
  }));
  const tx = async (mode, fn) => {
    const d = await docDb();
    if (!d) return undefined;
    return new Promise((res) => {
      try {
        const t = d.transaction(DOCS, mode), out = fn(t.objectStore(DOCS));
        t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
        t.onerror = t.onabort = () => res(undefined);
      } catch (e) { res(undefined); }
    });
  };
  const mine = (e) => e && e.session === token() && e.user === R.me && Date.now() - e.at < KEEP_MS;
  const diskGet = async (id) => { const e = await tx('readonly', (s) => s.get(id)); return mine(e) ? e : undefined; };
  async function diskPut(f) {
    if (!token() || !R.me) return;
    await tx('readwrite', (s) => s.put({ id: f.id, session: token(), user: R.me, at: Date.now(), name: f.name, type: f.type, size: f.size, blob: f.blob }));
    const all = await tx('readonly', (s) => s.getAll());
    if (!all) return;
    let total = all.reduce((n, e) => n + (e.size || 0), 0);
    const old = all.filter((e) => e.id !== f.id).sort((a, b) => a.at - b.at);
    if (total <= KEEP_BYTES) return;
    await tx('readwrite', (s) => { for (const e of old) { if (total <= KEEP_BYTES) break; s.delete(e.id); total -= e.size || 0; } });
  }
  const diskClear = () => tx('readwrite', (s) => s.clear());

  /* base64 to a Blob. The browser's own decoder is much faster than a loop for scans of several MB. */
  async function decode(data, type) {
    try { return await (await fetch('data:' + type + ';base64,' + data)).blob(); }
    catch (e) {
      const bin = atob(data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type });
    }
  }
  R.getFile = async function (id, note) {
    if (cache.has(id)) return cache.get(id);
    if (inflight.has(id)) return inflight.get(id);
    const job = (async () => {
      const hit = await diskGet(id);
      if (hit) { const rec = { id, name: hit.name, type: hit.type, size: hit.size, blob: hit.blob }; cache.set(id, rec); return rec; }
      if (note) note('Fetching document…');
      let f;
      try { f = await bridge({ action: 'get', token: token(), id }); }
      catch (e) { if (/Attachment not available/.test(e.message)) return undefined; throw e; }
      const blob = await decode(f.data, f.type);
      const rec = { id, name: f.name, type: f.type, size: blob.size, blob };
      cache.set(id, rec);
      diskPut(rec);
      return rec;
    })();
    inflight.set(id, job);
    try { return await job; } finally { inflight.delete(id); }
  };
  /* brings several documents in at once (four at a time) so that a later loop finds them ready */
  R.prefetch = async function (ids, width = 4) {
    const todo = [...new Set(ids)].filter((id) => id && !cache.has(id));
    let i = 0;
    const worker = async () => { while (i < todo.length) { try { await R.getFile(todo[i++]); } catch (e) { /* reported when it is really opened */ } } };
    await Promise.all(Array.from({ length: Math.min(width, todo.length) }, worker));
  };
  async function putFile(f, folder) {
    await bridge({ action: 'put', token: token(), id: f.id, name: f.name, type: f.type, folder, data: await toBase64(f.blob) });
    cache.set(f.id, f);
    diskPut(f);
  }

  /* ---------- records ---------- */
  const list = (kind, id) => rpc('woto_list', { p_token: token(), p_kind: kind, p_id: id || null });
  R.list = () => list('req');
  R.get = async (id) => id ? (await list('req', id))[0] : undefined;
  R.listProps = () => list('prop');
  R.getProp = async (id) => id ? (await list('prop', id))[0] : undefined;
  R.nextNo = (prefix, iso) => rpc('woto_number', { p_token: token(), p_prefix: prefix, p_year: new Date(iso).getFullYear() });
  /* Documents go up first. The records are then saved in one step; "_v" is the copy number
     each record was read at, so a record changed by someone else is not overwritten. */
  R.save = async function (reqs, files, removeReqs, removeFiles, props, note) {
    const records = props.concat(reqs).map((r) => [r.no, JSON.stringify(r)]);
    /* up to three documents travel at the same time */
    let next = 0, sent = 0, failed = false;
    if (note && files.length) note('Uploading ' + files.length + ' document' + (files.length > 1 ? 's' : '') + '…');
    const worker = async () => {
      while (next < files.length && !failed) {
        const f = files[next++];
        const user = records.find((r) => r[1].includes('"' + f.id + '"'));
        try { await putFile(f, user ? user[0] : 'other'); } catch (e) { failed = true; throw e; }
        sent += 1;
        if (note && files.length > 1) note('Uploaded ' + sent + ' of ' + files.length + '…');
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, worker));
    if (!reqs.length && !props.length && !removeReqs.length && !removeFiles.length) return;
    const done = await rpc('woto_save', { p_token: token(), p_body: { reqs, props, removeReqs, removeFiles } });
    reqs.forEach((r) => { r._v = done.reqs[r.uid]; });
    props.forEach((p) => { p._v = done.props[p.id]; });
    removeFiles.forEach((id) => { cache.delete(id); tx('readwrite', (s) => s.delete(id)); });
  };

  /* ---------- go ---------- */
  try {
    if (!/^https?:\/\//.test(base) || !C.key) throw new Error('woto-config.js needs both the database address and the key');
    if (/^sb_secret_/.test(C.key) || /service_role/.test((() => { try { return atob(C.key.split('.')[1]); } catch (e) { return ''; } })())) {
      throw new Error('woto-config.js holds a SECRET key. Remove it, change the key in Supabase, and put the anon or publishable key.');
    }
    boot();
    if (!R.me) diskClear();
    /* wake the Google bridge now: its first answer after a rest is the slowest one */
    else if (C.bridge) setTimeout(() => bridge({ action: 'ping' }).catch(() => {}), 400);
  } catch (e) { R.problem = e.message; }
  return R;
})();
