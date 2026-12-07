/* Proposition module: Abstract Estimate of a created proposal. */
window.WOTO_AE = (function () {
  'use strict';
  const W = window.WOTO, D = window.WOTO_DE, E = window.WOTO_EDIT, S = window.WOTO_SIGN, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let p = null, reqs = [], st = null, dirty = false, busy = false, done = () => {};
  const HEAD = [['title', 'Name of Work', 'c4'], ['aeNo', 'Abstract Estimate No.', 'c2'], ['allocation', 'Allocation', 'c2']];

  const raw = () => ({ ae: D.aeItems({ ...p, ae: { extras: st.extras } }, reqs) });
  const model = () => D.compute(raw().ae, [], st.charges, st.text);

  function fresh() {
    const saved = p.ae || {};
    return {
      header: Object.assign({ title: p.name, aeNo: '', allocation: p.allocation }, saved.header),
      extras: clone(saved.extras || []), text: clone(saved.text || {}), charges: clone(saved.charges || {}), signs: S.from(saved.header, 'ae')
    };
  }
  async function open(id, onClose) {
    [p, reqs] = await Promise.all([W.store.getProp(id), W.store.list()]);
    if (!p || !W.isReviewer() || ['Draft', 'Dropped', 'Sanctioned', 'Not Sanctioned'].includes(p.status)) { p = null; return; }
    done = onClose; dirty = false; st = fresh();
    $('mainPane').hidden = true; $('aePane').hidden = false;
    $('aeHead').innerHTML = HEAD.map(([k, label, cls]) => `<label class="f ${cls}"><span>${label} <i class="req">*</i></span><input name="${k}" maxlength="200" value="${esc(st.header[k])}"></label>`).join('');
    S.editor($('aeSigns'), st.signs, touch, 'ae');
    E.extras($('aeExtras'), () => st.extras, () => { touch(); preview(); }, () => { touch(); render(); });
    render();
    $('aeSigned').innerHTML = window.WOTO_DOCS.slot(p, 'ae');
    window.scrollTo(0, 0);
  }
  function close() { dirty = false; p = null; $('aePane').hidden = true; $('mainPane').hidden = false; done(); }
  function title() {
    $('aeTitle').textContent = 'Abstract Estimate: ' + p.name;
    $('aeSub').textContent = `${p.no} · ${p.status} · ${p.ae ? 'Last saved ' + W.fmtDateTime(p.ae.savedAt) : 'Not yet saved'}${dirty ? ' · Unsaved changes' : ''}`;
  }
  const touch = () => { dirty = true; title(); };
  function render() {
    E.ensure(st.charges, raw().ae);
    title();
    $('aeLines').innerHTML = E.lines(model(), raw(), st.text, [['ae', 'Abstract Estimate']]);
    $('aeCharges').innerHTML = E.charges(model(), [['ae', 'contAE', 'Rate %']]);
    preview();
  }
  function preview() {
    const m = model();
    $('aePreview').innerHTML = '<div class="tw"><table><thead><tr><th>Department</th><th class="num">Estimates</th><th class="num">Contingency</th><th class="num">Other charges</th><th class="num">Grand Total</th></tr></thead><tbody>' +
      m.blocks.map((b) => `<tr><td>${esc(b.dept)}</td><td class="num">${W.money(b.ae.total)}</td><td class="num">${W.money(b.ae.cont)}</td><td class="num">${W.money(b.ae.grand - b.ae.sub)}</td><td class="num">${W.money(b.ae.grand)}</td></tr>`).join('') +
      `<tr class="sum"><td>ESTIMATE COST</td><td></td><td></td><td></td><td class="num">${W.money(m.ae)}</td></tr></tbody></table></div>`;
  }
  async function save() {
    if (!W.isReviewer()) throw new Error('Only a Reviewer can do this');
    const now = await W.store.getProp(p.id);
    if (!now || now.updatedAt !== p.updatedAt) throw new Error('This proposal changed elsewhere. Go back and open it again.');
    E.checkExtras(st.extras);
    const m = model(), at = new Date().toISOString();
    /* the Detailed Estimate later starts from these rates */
    Object.values(st.charges).forEach((c) => { c.contDE = c.contAE; c.lines.forEach((l) => { l.de = l.ae; }); });
    now.ae = { header: { ...st.header, signs: st.signs }, extras: st.extras, text: st.text, charges: st.charges, total: m.ae, savedAt: at };
    now.updatedAt = at;
    now.history.push({ at, by: W.currentUser().name, action: 'Abstract Estimate saved', note: W.money(m.ae) });
    await W.store.save([], [], [], [], [now]);
    p = await W.store.getProp(p.id); dirty = false; title();
    $('aeSigned').innerHTML = window.WOTO_DOCS.slot(p, 'ae');
  }
  /* Saves after checking that the document can be completed. */
  async function ready() {
    const miss = HEAD.find(([k]) => !String(st.header[k]).trim());
    if (miss) { $('aeHead').elements[miss[0]].focus(); throw new Error('Fill: ' + miss[1]); }
    if (S.missing(st.signs)) throw new Error('Type each signatory, or reduce the number of signatories');
    await save();
    return { ...st.header, signs: st.signs };
  }
  async function excel() {
    const header = await ready();
    const buffer = await window.WOTO_EXCEL.buildAbstract(model(), header);
    W.download(`AE_${p.no}.xlsx`, buffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    W.toast('Abstract Estimate saved and Excel downloaded');
  }
  async function pdf() {
    const header = await ready();
    window.WOTO_PDF.abstract(model(), header, `AE_${p.no}.pdf`);
  }
  const refs = () => window.WOTO_PDF.rateReferences(D.references(model(), 'ae'), `Rate_References_AE_${p.no}.pdf`);
  async function run(fn) {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { W.toast(e.message, true); } finally { busy = false; }
  }

  $('aeBack').addEventListener('click', () => { if (!dirty || confirm('Leave without saving the changes?')) close(); });
  $('aeSave').addEventListener('click', () => run(async () => { await save(); W.toast('Abstract Estimate saved'); }));
  $('aeExcel').addEventListener('click', () => run(excel));
  $('aePdf').addEventListener('click', () => run(pdf));
  $('aeRefs').addEventListener('click', () => run(refs));
  $('aeHead').addEventListener('submit', (e) => e.preventDefault());
  $('aeHead').addEventListener('input', (e) => { st.header[e.target.name] = e.target.value.trim(); touch(); });
  E.bind($('aeLines'), $('aeCharges'), () => st, () => { touch(); preview(); }, () => { touch(); render(); });
  document.addEventListener('woto:prop', (e) => { const x = e.detail; if (p && x.prop.id === p.id && x.before === p.updatedAt) p = x.prop; });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  return { open, isOpen: () => !!p };
})();
