/* WOTO settings store. Loaded right after woto-masters.js and before woto-core.js.
   woto-masters.js holds the ORIGINAL presets; whatever is changed in the Settings screen is kept
   separately (with the time of change) and laid over them before any other script reads them.
   With a shared database (woto-remote.js) the changes are read from and saved to it instead. */
window.WOTO_SETTINGS = (function () {
  'use strict';
  const KEY = 'woto.settings';
  const R = window.WOTO_REMOTE;
  const M = window.WOTO_MASTERS;
  const clone = (x) => x === undefined ? x : JSON.parse(JSON.stringify(x));
  if (!M.hiddenDepartments) M.hiddenDepartments = [];
  if (!M.gd.funds) M.gd.funds = ['CAPITAL', 'DF-III', 'OLWR', 'DRF', 'RRSK'];
  const BASE = clone(M);

  const isText = (v) => typeof v === 'string';
  const texts = (v) => Array.isArray(v) && v.every(isText);
  const list = (v) => texts(v) && v.length > 0;
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const num = (v) => typeof v === 'number' && isFinite(v);
  const charge = (c) => obj(c) && num(c.contingency) && Array.isArray(c.lines) && c.lines.every((l) => obj(l) && isText(l.name) && num(l.rate));
  /* every adjustable preset, with a shape check so that a damaged import cannot break the screens */
  const SHAPE = {
    departments: (v) => list(v) && v.includes('Others'),
    hiddenDepartments: texts,
    units: list, depots: list, planHeads: list, allocations: list, workTypes: list,
    proposalStatuses: (v) => list(v) && ['Draft', 'Created', 'Sanctioned', 'Not Sanctioned'].every((s) => v.includes(s)),
    editableProposalStatuses: list,
    pid: (v) => obj(v) && isText(v.example) && isText(v.pattern),
    de: (v) => obj(v) && (!v.signatories || texts(v.signatories)) && (!v.order || texts(v.order)) && (!v.charges || (obj(v.charges) && Object.values(v.charges).every(charge))),
    letter: obj, authLetter: obj,
    gd: (v) => obj(v) && (!v.funds || list(v.funds)),
    limits: (v) => obj(v) && Object.values(v).every((n) => num(n) && n > 0),
    ageing: (v) => obj(v) && Object.values(v).every(num),
    freshAuthOnChange: (v) => typeof v === 'boolean',
    pin: (v) => obj(v) && (v.default === undefined || /^\d{4,6}$/.test(v.default))
  };
  const MERGED = ['pid', 'de', 'letter', 'authLetter', 'gd', 'limits', 'ageing', 'pin'];

  const blank = () => ({ office: { values: {}, at: {}, log: [] }, profiles: {} });
  let memory = null;
  function read() {
    let s = R ? clone(R.settings) : memory;
    if (!R) try { s = JSON.parse(localStorage.getItem(KEY)) || s; } catch (e) { /* storage blocked */ }
    const out = blank();
    if (obj(s)) {
      if (obj(s.office)) Object.assign(out.office, s.office);
      if (obj(s.profiles)) out.profiles = s.profiles;
    }
    return out;
  }
  function write(s) {
    memory = s;
    const text = JSON.stringify(s);
    try { localStorage.setItem(KEY, text); } catch (e) { /* reported below */ }
    let kept = '';
    try { kept = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
    if (kept !== text) throw new Error('This browser is blocking storage, so the settings were not saved');
  }

  /* Lays the saved changes over the original presets. The object itself is kept: other scripts hold it. */
  function apply() {
    const v = read().office.values;
    Object.keys(SHAPE).forEach((k) => {
      const own = v[k] !== undefined && SHAPE[k](v[k]) ? clone(v[k]) : undefined;
      if (MERGED.includes(k)) M[k] = Object.assign(clone(BASE[k]) || {}, own);
      else M[k] = own === undefined ? clone(BASE[k]) : own;
    });
  }

  /* patch: { presetKey: newValue } */
  function saveOffice(patch, by, what) {
    if (R) {
      Object.entries(patch).forEach(([k, v]) => { if (!SHAPE[k] || !SHAPE[k](v)) throw new Error('The setting "' + k + '" is not valid'); });
      R.saveOffice(patch, what);
      return apply();
    }
    const s = read(), now = new Date().toISOString();
    Object.entries(patch).forEach(([k, v]) => {
      if (!SHAPE[k] || !SHAPE[k](v)) throw new Error('The setting "' + k + '" is not valid');
      s.office.values[k] = clone(v); s.office.at[k] = now;
    });
    s.office.log = [{ at: now, by, what }].concat(s.office.log || []).slice(0, 200);
    write(s);
    apply();
  }

  /* ---------- personal presets ---------- */
  const profile = (id) => read().profiles[id] || {};
  function saveProfile(id, patch) {
    if (R) return R.saveProfile(id, clone(patch));
    const s = read();
    s.profiles[id] = Object.assign({}, s.profiles[id], clone(patch), { updatedAt: new Date().toISOString() });
    write(s);
  }

  const levelText = (l) => l ? [l.name, l.designation].map((x) => String(x || '').trim()).filter(Boolean).join('\n') : '';
  /* The signatories a user has chosen for a kind of document, or null when the office default applies.
     letter / ae / de -> { count, layout, texts }, est -> text, gd -> { authority, finance } */
  function signPreset(id, doc) {
    const p = profile(id), d = p.docs && p.docs[doc];
    if (!d || !d.on) return null;
    const at = (k) => levelText((p.levels || []).find((l) => l.id === (d.who || [])[k]));
    if (doc === 'est') return at(0) || null;
    if (doc === 'gd') return at(0) || at(1) ? { authority: at(0), finance: at(1) } : null;
    const count = Math.min(Math.max(Number(d.count) || 1, 1), doc === 'letter' ? 2 : 3);
    const chosen = Array.from({ length: count }, (_, k) => at(k));
    if (chosen.some((t) => !t)) return null;
    return { count, layout: doc === 'letter' ? 'line' : d.layout || 'steps', texts: chosen.concat('', '').slice(0, 3) };
  }

  /* ---------- exchange between PCs ---------- */
  const exportData = () => read();
  /* The later change wins, preset by preset and user by user. */
  function mergeData(incoming) {
    if (!obj(incoming)) return 0;
    const s = read();
    let n = 0;
    const o = obj(incoming.office) ? incoming.office : {};
    Object.keys(SHAPE).forEach((k) => {
      const at = o.at && o.at[k], v = o.values && o.values[k];
      if (!isText(at) || v === undefined || !SHAPE[k](v) || at <= (s.office.at[k] || '')) return;
      s.office.values[k] = v; s.office.at[k] = at; n += 1;
    });
    if (Array.isArray(o.log)) {
      const seen = new Map((s.office.log || []).concat(o.log.filter(obj)).map((x) => [x.at + x.what, x]));
      s.office.log = [...seen.values()].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200);
    }
    Object.entries(obj(incoming.profiles) ? incoming.profiles : {}).forEach(([id, p]) => {
      if (!obj(p) || !isText(p.updatedAt) || (p.levels && !Array.isArray(p.levels))) return;
      if (s.profiles[id] && p.updatedAt <= s.profiles[id].updatedAt) return;
      s.profiles[id] = p; n += 1;
    });
    if (!n) return 0;
    if (!R) { write(s); apply(); return n; }
    /* shared database: send on only what turned out to be newer */
    const before = read();
    const patch = {};
    Object.keys(s.office.at).forEach((k) => { if (s.office.at[k] !== before.office.at[k]) patch[k] = s.office.values[k]; });
    if (Object.keys(patch).length) saveOffice(patch, '', 'Settings imported from a file');
    Object.entries(s.profiles).forEach(([id, p]) => {
      if (before.profiles[id] && before.profiles[id].updatedAt === p.updatedAt) return;
      const { updatedAt, ...rest } = p;
      if (R.users.some((u) => u.id === id)) saveProfile(id, rest); else n -= 1;
    });
    return n;
  }

  apply();
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && window.WOTO) window.WOTO.toast('Settings changed in another tab. Reload this page to use them.');
  });
  return { BASE, read, apply, saveOffice, profile, saveProfile, levelText, signPreset, exportData, mergeData };
})();
