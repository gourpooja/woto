/* Sanctions module: preparation of the Detailed Estimate for one sanctioned proposal. */
window.WOTO_DEUI = (function () {
  'use strict';
  const W = window.WOTO, D = window.WOTO_DE, E = window.WOTO_EDIT, S = window.WOTO_SIGN, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let p = null, reqs = [], st = null, chip = 'in', dirty = false, busy = false, done = () => {};

  const linked = (r) => !!r.proposition && r.proposition.id === p.id;
  const usable = (r) => !!r.estimate && (linked(r) || r.status === 'queue');
  const chosen = () => reqs.filter((r) => st.picked.has(r.uid) && usable(r));
  const model = () => D.compute(D.aeItems(p, reqs), detailed(), st.charges, st.text);
  const widFrom = (pid) => { const s = String(pid || '').split('.'); if (s.length === 7) s.splice(5, 1); return s.join('.'); };

  const HEAD = [
    ['title', 'Name of Work', 'c4'], ['aeNo', 'Abstract Estimate No.', 'c2'], ['deNo', 'Detailed Estimate No.', 'c2'],
    ['pid', 'PID', 'c2'], ['wid', 'WID', ''], ['date', 'Date of Detailed Estimate', '', 'date'],
    ['allocation', 'Allocation', 'c4']
  ];

  /* A first Detailed Estimate starts from the saved Abstract Estimate: wording, rates, number and signatories. */
  function fresh() {
    const saved = p.de || {}, ae = p.ae || null;
    const text = clone(saved.text || (ae && ae.text) || {});
    if (!p.de) Object.values(text).forEach((t) => { if (t.aeDesc) t.deDesc = t.aeDesc; if (t.aeQty) t.deQty = t.aeQty; });
    const from = ae ? { title: ae.header.title, aeNo: ae.header.aeNo, allocation: ae.header.allocation } : {};
    const header = Object.assign({ title: p.name, aeNo: '', deNo: '', date: W.today(), allocation: p.allocation, wid: widFrom(p.pid) }, from, saved.header, { pid: p.pid || '' });
    const signs = (!p.de && S.preset('de')) || S.from(saved.header || (ae && ae.header), 'de');
    delete header.signs; delete header.escalation; delete header.signA; delete header.signB; delete header.signC;
    const extras = clone(saved.extras || (!p.de && ae && ae.extras) || []);
    return { header, signs, extras, text, charges: clone(saved.charges || (ae && ae.charges) || {}), picked: new Set(reqs.filter(linked).map((r) => r.uid)) };
  }
  const detailed = () => D.deItems(p, chosen()).concat(D.extraItems(st.extras));
  const ensureCharges = () => E.ensure(st.charges, D.aeItems(p, reqs).concat(detailed()));

  async function open(id, onClose) {
    [p, reqs] = await Promise.all([W.store.getProp(id), W.store.list()]);
    if (!p || p.status !== 'Sanctioned' || !W.isReviewer()) return;
    if (window.WOTO_TRACK.stage(p) === 'ready') { p = null; return W.toast('The GD Form is vetted: the Detailed Estimate is locked', true); }
    done = onClose; chip = 'in'; dirty = false; $('rq').value = '';
    st = fresh();
    $('listPane').hidden = true; $('dePane').hidden = false;
    $('head').innerHTML = HEAD.map(([k, label, cls, type]) => `<label class="f ${cls}"><span>${label}</span><input name="${k}" type="${type || 'text'}" ${type === 'number' ? 'step="any"' : ''} value="${esc(st.header[k])}"></label>`).join('');
    editors();
    render();
    window.scrollTo(0, 0);
  }
  function close() {
    dirty = false; p = null;
    $('dePane').hidden = true; $('listPane').hidden = false;
    done();
  }

  function render() {
    ensureCharges();
    $('deTitle').textContent = 'Detailed Estimate: ' + p.name;
    $('deSub').textContent = `${p.no} · PID ${p.pid || 'not recorded'} · ${p.de ? 'Last saved ' + W.fmtDateTime(p.de.savedAt) : 'Not yet saved'}${dirty ? ' · Unsaved changes' : ''}`;
    renderReqs(); renderLines(); renderCharges(); renderPreview(); renderStage();
  }
  function renderStage() {
    const T = window.WOTO_TRACK, s = T.stage(p);
    $('deTrack').innerHTML = T.proposal(p);
    $('deStage').innerHTML = s === 'vetting'
      ? `<div class="banner"><div><b>Under DE vetting</b> since ${W.fmtDate(p.vet.sentOn)} (${esc(p.vet.ref)}). Drop items, reduce quantities or alter rates with "Change estimate", then save.</div><button type="button" class="sm go" data-vet="record">Record GD vetting</button></div>`
      : s === 'de' ? '<div class="banner"><div>When the DE is final for submission, send it for vetting.</div><button type="button" class="sm pri" data-vet="send">Send for vetting</button></div>' : '';
    $('deSigned').innerHTML = ['ae', 'de', 'gd'].map((k) => window.WOTO_DOCS.slot(p, k)).join('');
    renderChanges();
  }
  function renderChanges() {
    const on = !!(p.vet && p.vet.sentOn);
    $('vetCard').hidden = !on;
    if (on) $('vetChanges').innerHTML = window.WOTO_VET.changes(p.vet.sent, detailed(), model().de);
  }

  function editors() {
    S.editor($('signs'), st.signs, touch, 'de');
    E.extras($('extras'), () => st.extras, () => { touch(); renderPreview(); }, () => { touch(); render(); });
  }

  function renderReqs() {
    const sets = { in: ['In this DE', (r) => st.picked.has(r.uid)], free: ['Available to add', (r) => !st.picked.has(r.uid) && usable(r)], other: ['In other proposals', (r) => !!r.proposition && !linked(r)], all: ['All', () => true] };
    const base = reqs.filter((r) => r.estimate && (linked(r) || ['queue', 'propositioned'].includes(r.status)));
    $('chips').innerHTML = Object.entries(sets).map(([k, v]) => `<button type="button" class="sm ${chip === k ? 'on' : ''}" data-chip="${k}">${v[0]} (${base.filter(v[1]).length})</button>`).join('');
    const q = $('rq').value.trim().toLowerCase();
    const list = base.filter(sets[chip][1]).filter((r) => !q || [r.no, r.name, r.department, r.depot].join(' ').toLowerCase().includes(q))
      .sort((a, b) => a.department.localeCompare(b.department) || a.no.localeCompare(b.no));
    $('reqRows').innerHTML = list.map((r) => {
      const was = p.items.find((x) => x.uid === r.uid), on = st.picked.has(r.uid), ok = usable(r);
      const state = !on && linked(r) ? 'Will be dropped on save' : on && !linked(r) ? 'Will be added on save' : '';
      const inc = r.proposition ? `<b>${esc(r.proposition.no)}</b><div class="mute">${linked(r) ? 'This proposal' : esc(r.proposition.status)}</div>` : '—';
      return `<tr><td><input type="checkbox" data-pick="${esc(r.uid)}" ${on ? 'checked' : ''} ${ok ? '' : 'disabled'} aria-label="Include ${esc(r.name)}"></td>
        <td><button type="button" class="link" data-act="view" data-id="${esc(r.uid)}">${esc(r.name)}</button><div class="mute">${esc(r.no)}${was ? '' : ' · not in Abstract'}</div>${state ? `<div class="over" style="font-size:12px">${state}</div>` : ''}${W.noteLine(r)}</td>
        <td>${esc(r.department)}<div class="mute">${esc(r.depot)}</div></td><td>${W.estimateLink(r)}</td><td class="num">${W.money(r.estimate.amount)}</td><td class="num">${was ? W.money(was.amount) : '—'}</td><td>${inc}</td>
        <td>${ok ? `<button type="button" class="sm" data-act="estimate" data-id="${esc(r.uid)}">Change estimate</button>` : ''}</td></tr>`;
    }).join('') || '<tr><td colspan="8" class="mute">Nothing to show here.</td></tr>';
  }

  function renderLines() {
    $('lines').innerHTML = E.lines(model(), { ae: D.aeItems(p, reqs), de: detailed() }, st.text, [['ae', 'Abstract Estimate'], ['de', 'Detailed Estimate']]);
  }
  function renderCharges() {
    $('charges').innerHTML = E.charges(model(), [['ae', 'contAE', 'Abstract %'], ['de', 'contDE', 'Detailed %']]);
  }

  function renderPreview() {
    const m = model(), n = (v) => Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const rows = D.memo(m, st.text).map((r) => {
      if (r.kind === 'head') return `<tr class="sec"><td></td><td colspan="5">${esc(r.desc)}</td></tr>`;
      const split = r.kind === 'item' ? m.blocks.find((b) => b.dept === r.dept).rows.find((x) => x.uid === r.uid) : null;
      const why = split ? [['Scope', split.scope], ['Escalation', split.escalation]].filter((x) => Math.abs(x[1]) >= 0.005).map((x) => `${x[0]} ${x[1] > 0 ? '+' : ''}${n(x[1])}`).join(' · ') : '';
      return `<tr class="${r.kind === 'grand' || r.kind === 'estimate' ? 'sum' : ''}"><td>${r.no}</td><td>${esc(r.desc)}${why ? `<div class="mute">${why}</div>` : ''}</td><td class="num">${n(r.a)}</td><td class="num">${n(r.d)}</td><td class="num">${r.diff ? n(r.d - r.a) : ''}</td><td><input data-remark="${esc(r.key)}" data-auto="${esc(r.auto)}" maxlength="400" value="${esc(r.remark || '')}" aria-label="Remarks for ${esc(r.desc)}"></td></tr>`;
    }).join('');
    $('preview').innerHTML = '<div class="tw"><table class="memo"><thead><tr><th>No.</th><th>Work description</th><th class="num">Abstract Estimate</th><th class="num">Detailed Estimate</th><th class="num">Saving (−) / Increase (+)</th><th>Remarks</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<h3>Summary</h3><div class="tw"><table><thead><tr><th>Particulars</th><th class="num">Percentage</th><th class="num">Amount (₹)</th></tr></thead><tbody>' +
      D.variation(m).map((v) => `<tr><td>${esc(v.text)}</td><td class="num">${(v.pct * 100).toFixed(2)}%</td><td class="num">${n(v.value)}</td></tr>`).join('') + '</tbody></table></div>' +
      '<p class="mute">Item added, dropped or changed in quantity = change in scope (a quantity change is valued at the Abstract unit rate). The rest of an item\'s change is cost escalation. Both include contingency and charges.</p>';
    renderChanges();
  }
  const touch = () => { dirty = true; if (!/Unsaved/.test($('deSub').textContent)) $('deSub').textContent += ' · Unsaved changes'; };

  async function save() {
    if (!W.isReviewer()) throw new Error('Only a Reviewer can do this');
    const [now, all] = await Promise.all([W.store.getProp(p.id), W.store.list()]);
    if (!now || now.updatedAt !== p.updatedAt) throw new Error('This proposal changed elsewhere. Go back to the list and open it again.');
    if (now.vet && now.vet.vettedOn) throw new Error('The GD Form is vetted: the Detailed Estimate is locked');
    const during = now.vet && now.vet.sentOn ? ' (during DE vetting)' : '';
    reqs = all;
    const sel = chosen();
    if (sel.length !== st.picked.size) throw new Error('Some selected requisitions changed elsewhere. Go back and open the DE again.');
    if (!sel.length && !st.extras.length) throw new Error('Keep at least one requisition in the Detailed Estimate');
    E.checkExtras(st.extras);
    const h = st.header;
    W.checkPid(h.pid, await W.store.listProps(), p.id);
    const dropped = reqs.filter((r) => linked(r) && !st.picked.has(r.uid)), added = sel.filter((r) => !linked(r));
    if (dropped.length && !confirm(`Drop ${dropped.map((r) => r.no).join(', ')} from ${p.no}? They return to In-Queue.`)) return false;
    dropped.forEach((r) => {
      r.status = 'queue'; r.proposition = null;
      r.notes.push(W.makeNote('Dropped from Proposal ' + p.no + during));
      W.log(r, 'Dropped from Proposal ' + p.no, 'Detailed Estimate');
    });
    added.forEach((r) => {
      r.status = 'propositioned'; r.proposition = { id: p.id, no: p.no, status: p.status };
      r.notes.push(W.makeNote(`Added to Proposal ${p.no} in Detailed Estimate`));
      W.log(r, 'Added to Proposal ' + p.no, 'Detailed Estimate');
    });
    const m = model(), at = new Date().toISOString();
    if (now.pid !== h.pid) now.history.push({ at, by: W.currentUser().name, action: 'PID set', note: h.pid });
    now.pid = h.pid;
    now.de = { header: { ...h, signs: st.signs }, extras: st.extras, text: st.text, charges: st.charges, items: D.deItems(p, sel), totals: { ae: m.ae, de: m.de }, savedAt: at, excelAt: now.de ? now.de.excelAt : null };
    now.updatedAt = at;
    now.history.push({ at, by: W.currentUser().name, action: 'Detailed Estimate saved', note: `${sel.length} item(s), ${W.money(m.de)}` + (added.length ? ', added ' + added.map((r) => r.no).join(' ') : '') + (dropped.length ? ', dropped ' + dropped.map((r) => r.no).join(' ') : '') });
    await W.store.save(added.concat(dropped), [], [], [], [now]);
    p = await W.store.getProp(p.id); reqs = await W.store.list(); st = fresh(); dirty = false;
    editors();
    render();
    return true;
  }

  /* Checks the headings, saves, and returns the header for the document. */
  async function ready() {
    const missing = HEAD.filter(([k]) => ['title', 'aeNo', 'deNo', 'pid', 'date', 'allocation'].includes(k) && !String(st.header[k]).trim());
    if (missing.length) { $('head').elements[missing[0][0]].focus(); throw new Error('Fill: ' + missing.map((x) => x[1]).join(', ')); }
    if (S.missing(st.signs)) throw new Error('Type each signatory, or reduce the number of signatories');
    if (!(await save())) return null;
    return { ...st.header, signs: st.signs };
  }
  async function pdf(which) {
    const header = await ready();
    if (!header) return;
    if (which === 'ae') window.WOTO_PDF.abstract(model(), header, `AE_${p.no}.pdf`);
    else window.WOTO_PDF.detailed(model(), header, st.text, `DE_MOD_${p.no}_${header.date}.pdf`);
  }
  const refs = (side) => window.WOTO_PDF.rateReferences(D.references(model(), side), `Rate_References_${side.toUpperCase()}_${p.no}.pdf`);

  async function excel() {
    const header = await ready();
    if (!header) return;
    const buffer = await window.WOTO_EXCEL.build(model(), header, st.text);
    W.download(`DE_${p.no}_${st.header.date}.xlsx`, buffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const now = await W.store.getProp(p.id);
    now.de.excelAt = now.updatedAt = new Date().toISOString();
    await W.store.save([], [], [], [], [now]);
    p = now;
    W.toast('Detailed Estimate saved and Excel downloaded');
  }

  function changeEstimate(id) {
    const r = reqs.find((x) => x.uid === id);
    if (!r || !usable(r)) return;
    const dlg = $('dlg');
    dlg.innerHTML = `<form novalidate><h2>Change estimate</h2><p class="mute">${esc(r.no)} · ${esc(r.name)}</p><div class="grid">
      <label class="f c4"><span>Estimate Number</span><input name="no" value="${esc(r.estimate.no)}"></label>
      <label class="f c4"><span>Quantity (${esc(r.unit)}) in the Detailed Estimate</span><input name="qty" type="number" min="0" step="any" value="${esc(r.quantity)}"></label>
      <label class="f c4"><span>Amount, total for the quantity (₹)</span><input name="amount" type="number" min="0" step="any" value="${esc(r.estimate.amount)}"></label>
      <label class="f c4"><span>Estimate date</span><input name="on" type="date" max="${W.today()}" value="${W.today()}"></label>
      <label class="f c4"><span>Estimate name (PDF file name and Rate Ref. column)</span><input name="docName" maxlength="200" value="${esc(W.rateName(r))}"></label>
      <label class="f c4"><span>Estimate document (leave empty to keep the present one)</span><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png"></label>
      </div><p class="over" data-err></p><div class="actions"><button class="pri" type="submit">Save</button><button type="button" data-close>Cancel</button></div></form>`;
    const f = dlg.querySelector('form');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try {
        const no = f.elements.no.value.trim(), amount = Number(f.elements.amount.value), on = f.elements.on.value;
        const docName = f.elements.docName.value.trim(), qty = f.elements.qty.value.trim();
        if (!(Number(qty) > 0)) throw new Error('Enter a quantity more than zero');
        if (!no) throw new Error('Enter the Estimate Number');
        if (!docName) throw new Error('Enter the estimate name, as it should appear under Rate Ref.');
        if (!(amount > 0)) throw new Error('Enter an amount more than zero');
        if (!on || on > W.today()) throw new Error('Enter a date that is not in the future');
        const x = await W.store.get(id);
        const prop = await W.store.getProp(p.id);
        if (prop.vet && prop.vet.vettedOn) throw new Error('The GD Form is vetted: the Detailed Estimate is locked');
        if (!x || x.updatedAt !== r.updatedAt || !usable(x)) throw new Error('This requisition changed elsewhere. Close and try again.');
        const picked = f.elements.file.files[0];
        const keepShared = !picked && x.estimate.sameAsRate;
        const file = keepShared ? null : picked ? await W.namedFile(picked, docName) : await W.renamedFile(x.estimate.fileId, docName);
        const ref = keepShared ? { id: x.estimate.fileId } : { id: file.id, name: file.name, title: docName };
        x.estimateHistory.push(x.estimate);
        const was = x.quantity;
        if (Number(qty) !== Number(was)) {
          x.quantity = qty;
          x.notes.push(W.makeNote(`Quantity changed from ${was} to ${qty} in Detailed Estimate of ${p.no}`));
        }
        x.estimate = Object.assign({ no, docName, amount, on, fileId: ref.id, by: W.currentUser().name }, keepShared ? { sameAsRate: true } : {});
        if (!keepShared) x.files.rate = ref;
        W.log(x, 'Estimate changed in DE', `${p.no}: ${no}, ${W.money(amount)}`);
        await W.store.save([x], file ? [file] : []);
        reqs = await W.store.list();
        /* wording typed against the old estimate reference no longer applies */
        if (st.text[id]) { delete st.text[id].deRef; if (Number(qty) !== Number(was)) delete st.text[id].deQty; }
        touch(); dlg.close(); render();
      } catch (x) { f.querySelector('[data-err]').textContent = x.message; } finally { busy = false; }
    });
    dlg.showModal();
  }

  async function run(fn) {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { W.toast(e.message, true); } finally { busy = false; }
  }

  /* ---------- events ---------- */
  $('back').addEventListener('click', () => { if (!dirty || confirm('Leave without saving the changes?')) close(); });
  $('save').addEventListener('click', () => run(async () => { if (await save()) W.toast('Detailed Estimate saved'); }));
  $('excel').addEventListener('click', () => run(excel));
  const saveIfNeeded = async () => (!dirty && p.de) || (await ready()) !== null;
  $('gdBtn').addEventListener('click', () => run(async () => { if (await saveIfNeeded()) await window.WOTO_GD.open(p.id); }));
  $('deStage').addEventListener('click', (e) => {
    const a = e.target.dataset.vet;
    if (!a) return;
    run(async () => {
      if (!(await saveIfNeeded())) return;
      const id = p.id;
      const refresh = async () => {
        [p, reqs] = await Promise.all([W.store.getProp(id), W.store.list()]);
        if (window.WOTO_TRACK.stage(p) === 'ready') return close();
        st = fresh(); dirty = false; editors(); render();
      };
      if (a === 'send') window.WOTO_VET.send(id, refresh); else await window.WOTO_VET.record(id, refresh);
    });
  });
  /* a signed copy or GD Form saved while this screen is open */
  document.addEventListener('woto:prop', (e) => {
    const x = e.detail;
    if (!p || x.prop.id !== p.id || x.before !== p.updatedAt) return;
    p = x.prop;
    $('deSigned').innerHTML = ['ae', 'de', 'gd'].map((k) => window.WOTO_DOCS.slot(p, k)).join('');
  });
  $('pdfDe').addEventListener('click', () => run(() => pdf('de')));
  $('pdfAe').addEventListener('click', () => run(() => pdf('ae')));
  $('refsDe').addEventListener('click', () => run(() => refs('de')));
  $('refsAe').addEventListener('click', () => run(() => refs('ae')));
  /* remarks typed straight into the Memorandum; the table is not redrawn while typing */
  $('preview').addEventListener('input', (e) => {
    const { remark: key, auto } = e.target.dataset;
    if (!key) return;
    const v = e.target.value.trim();
    st.text[key] = st.text[key] || {};
    if (!v || v === auto) delete st.text[key].remark; else st.text[key].remark = e.target.value;
    touch();
  });
  $('preview').addEventListener('change', (e) => { if (e.target.dataset.remark && !e.target.value.trim()) e.target.value = e.target.dataset.auto; });
  $('head').addEventListener('submit', (e) => e.preventDefault());
  $('head').addEventListener('input', (e) => {
    const k = e.target.name, h = st.header;
    if (k === 'pid' && h.wid === widFrom(h.pid)) { h.wid = widFrom(e.target.value.trim()); $('head').elements.wid.value = h.wid; }
    h[k] = e.target.value.trim();
    touch();
  });
  $('chips').addEventListener('click', (e) => { if (e.target.dataset.chip) { chip = e.target.dataset.chip; renderReqs(); } });
  $('rq').addEventListener('input', renderReqs);
  $('reqRows').addEventListener('change', (e) => {
    const id = e.target.dataset.pick;
    if (!id) return;
    if (e.target.checked) st.picked.add(id); else st.picked.delete(id);
    touch(); render();
  });
  $('reqRows').addEventListener('click', (e) => { if (e.target.dataset.act === 'estimate') changeEstimate(e.target.dataset.id); });
  E.bind($('lines'), $('charges'), () => st, () => { touch(); renderPreview(); }, () => { touch(); renderCharges(); renderPreview(); });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  return { open, isOpen: () => !!p, reqs: () => reqs };
})();
