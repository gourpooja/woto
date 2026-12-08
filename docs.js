/* Documents of a proposal: signed copies, saved-estimate downloads and the documents panel. */
window.WOTO_DOCS = (function () {
  'use strict';
  const W = window.WOTO, M = W.M, esc = W.esc;
  const MB = M.limits.signedMB || 15;
  const LABEL = { proposal: 'Proposal', ae: 'Abstract Estimate', de: 'Detailed Estimate and Memorandum', gd: 'GD Form' };
  /* date after which a signed copy no longer matches the document */
  const changed = (p, key) => key === 'ae' ? p.ae && p.ae.savedAt : key === 'de' ? p.de && p.de.savedAt : key === 'gd' ? p.gd && p.gd.savedAt : '';

  const record = (file) => W.fileRecord(file, MB);
  const link = (f, text) => f ? `<button type="button" class="sm" data-doc="${esc(f.id)}">${esc(text || f.name)}</button>` : '';
  const picker = (attrs, text) => `<label class="btn sm up">${text}<input type="file" accept=".pdf,.jpg,.jpeg,.png" data-mb="signed" hidden ${attrs}></label>`;

  function inner(p, key) {
    const s = p.signed && p.signed[key], can = W.isReviewer();
    const stale = s && changed(p, key) && changed(p, key) > s.at;
    return `<span class="ico ${s ? (stale ? 'old' : 'ok') : ''}">${s ? (stale ? '!' : '✓') : '✎'}</span><div><b>Signed copy: ${LABEL[key]}</b><div class="mute">${s ? `Attached ${esc(W.fmtDateTime(s.at))} by ${esc(s.by)}` : 'Print, sign, scan and attach it here.'}${s && s.older && s.older.length ? ` · ${s.older.length} earlier version(s) kept` : ''}</div>${stale ? '<div class="over">The document was saved again after this copy was attached.</div>' : ''}</div><div class="actions">${s ? link(s, 'Open signed copy') : ''}${can ? picker(`data-sign="${esc(p.id)}" data-key="${key}"`, s ? 'Replace' : 'Attach signed copy') : ''}</div>`;
  }
  const slot = (p, key) => `<div class="slot noprint" data-slot="${esc(p.id)}:${key}">${inner(p, key)}</div>`;

  /* Applies a change to a stored proposal and tells open screens about it. */
  async function change(id, action, note, apply, files = []) {
    if (!W.isReviewer()) throw new Error('Only a Reviewer can do this');
    const p = await W.store.getProp(id);
    if (!p) throw new Error('Proposal not found');
    const before = p.updatedAt, at = new Date().toISOString();
    apply(p, at);
    p.updatedAt = at;
    p.history.push({ at, by: W.currentUser().name, action, note: note || '' });
    await W.store.save([], files, [], [], [p]);
    document.dispatchEvent(new CustomEvent('woto:prop', { detail: { before, prop: p } }));
    return p;
  }
  async function sign(id, key, file) {
    const rec = record(file);
    const p = await change(id, 'Signed copy attached', LABEL[key], (x, at) => {
      x.signed = x.signed || {};
      const old = x.signed[key];
      x.signed[key] = { id: rec.id, name: rec.name, at, by: W.currentUser().name, older: old ? (old.older || []).concat({ id: old.id, name: old.name, at: old.at }) : [] };
    }, [rec]);
    document.querySelectorAll(`[data-slot="${CSS.escape(id + ':' + key)}"]`).forEach((el) => { el.innerHTML = inner(p, key); });
    W.toast('Signed copy attached');
  }
  const other = (name, id) => ({ id, name });
  async function addGad(id, file) {
    const rec = record(file);
    return change(id, 'GAD attached', rec.name, (p, at) => { if (p.gad) p.gadOlder = (p.gadOlder || []).concat(p.gad); p.gad = { ...other(rec.name, rec.id), at }; }, [rec]);
  }

  /* Signed copy of an estimate request or reminder letter: kept on every requisition named in it. */
  function letterSlot(items, index) {
    const s = items[0].estimation.signed && items[0].estimation.signed[index];
    return `<div class="slot noprint" id="letterSlot"><span class="ico ${s ? 'ok' : ''}">${s ? '✓' : '✎'}</span><div><b>Signed copy of this letter</b><div class="mute">${s ? `Attached ${esc(W.fmtDateTime(s.at))} by ${esc(s.by)}` : 'Print, sign, scan and attach it here.'}</div></div><div class="actions">${s ? link(s, 'Open signed copy') : ''}${W.isReviewer() ? picker(`data-lsign="${esc(items.map((r) => r.uid).join(','))}" data-i="${index}"`, s ? 'Replace' : 'Attach signed copy') : ''}</div></div>`;
  }
  async function signLetter(ids, index, file) {
    if (!W.isReviewer()) throw new Error('Only a Reviewer can do this');
    const all = await W.store.list(), at = new Date().toISOString(), files = [];
    const list = all.filter((r) => ids.includes(r.uid) && r.estimation);
    if (!list.length) throw new Error('Requisitions not found');
    list.forEach((r) => {
      /* each requisition gets its own copy, so that deleting one never removes another's */
      const rec = record(file);
      files.push(rec);
      r.estimation.signed = r.estimation.signed || {};
      r.estimation.signed[index] = { id: rec.id, name: rec.name, at, by: W.currentUser().name };
      W.log(r, 'Signed estimate letter attached', index < 0 ? 'Request' : 'Reminder-' + (index + 1));
    });
    await W.store.save(list, files);
    const el = document.getElementById('letterSlot');
    if (el) el.outerHTML = letterSlot(list, index);
    document.dispatchEvent(new CustomEvent('woto:req'));
    W.toast('Signed copy attached');
  }

  /* ---------- documents of a saved estimate ---------- */
  function saved(p, reqs, side) {
    const D = window.WOTO_DE;
    const useAe = side === 'ae' && p.ae, src = useAe ? p.ae : p.de || p.ae;
    if (!src) throw new Error(side === 'ae' ? 'Save the Abstract or Detailed Estimate first' : 'Save the Detailed Estimate first');
    const items = p.de ? p.de.items.map((x) => {
      const r = reqs.find((y) => y.uid === x.uid);
      return { ...x, quantity: x.quantity !== undefined ? x.quantity : parseFloat(x.qty) || 0, fileId: x.fileId || (r && r.estimate && r.estimate.fileId) || '', docName: x.docName || '' };
    }).concat(D.extraItems(p.de.extras)) : [];
    const model = D.compute(D.aeItems(p, reqs), items, src.charges || {}, src.text || {});
    const h = src.header, header = { ...h, signs: window.WOTO_SIGN.from(h) };
    return { model, header, text: src.text || {} };
  }
  async function download(p, what) {
    const reqs = await W.store.list(), D = window.WOTO_DE, PDF = window.WOTO_PDF;
    if (what === 'proposal') return PDF.proposal(p, `Proposal_${p.no}.pdf`);
    if (what === 'ae') { const s = saved(p, reqs, 'ae'); return PDF.abstract(s.model, s.header, `AE_${p.no}.pdf`); }
    if (what === 'refsAe') { const s = saved({ ...p, ae: p.ae || { header: {}, charges: {}, text: {} } }, reqs, 'ae'); return PDF.rateReferences(D.references(s.model, 'ae'), `Rate_References_AE_${p.no}.pdf`); }
    const s = saved(p, reqs, 'de');
    if (!p.de) throw new Error('Save the Detailed Estimate first');
    if (what === 'de') return PDF.detailed(s.model, s.header, s.text, `DE_MOD_${p.no}.pdf`);
    if (what === 'refsDe') return PDF.rateReferences(D.references(s.model, 'de'), `Rate_References_DE_${p.no}.pdf`);
    if (what === 'excel') return W.download(`DE_${p.no}.xlsx`, await window.WOTO_EXCEL.build(s.model, s.header, s.text), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  /* ---------- documents panel ---------- */
  let box = null;
  async function panel(id) {
    const [p, reqs] = await Promise.all([W.store.getProp(id), W.store.list()]);
    if (!p) return;
    if (!box) { box = document.createElement('dialog'); box.className = 'wide'; box.id = 'docbox'; document.body.appendChild(box); wire(); }
    const rv = W.isReviewer();
    const btn = (what, text, ok) => `<button type="button" class="sm pri" data-dl="${what}" ${ok ? '' : 'disabled'}>${text}</button>`;
    const sec = (title, sub, actions, key) => `<section class="doc"><div class="bar"><div><h4>${title}</h4><div class="mute">${sub}</div></div><div class="actions">${actions}</div></div>${key ? slot(p, key) : ''}</section>`;
    const ids = (p.de ? p.de.items : p.items).map((x) => x.uid);
    const mine = ids.map((u) => reqs.find((r) => r.uid === u)).filter(Boolean);
    box.dataset.id = id;
    box.innerHTML = `<div class="bar"><div><h2>Documents: ${esc(p.name)}</h2><div class="mute">${esc(p.no)}${p.pid ? ' · PID ' + esc(p.pid) : ''}</div></div><button type="button" data-x>Close</button></div>` +
      sec('Proposal', 'Summary with inclusions', btn('proposal', 'Proposal PDF', true), 'proposal') +
      sec('General Arrangement Drawing (GAD)', p.gad ? esc(p.gad.name) : 'Not attached (optional)', (p.gad ? link(p.gad, 'Open GAD') : '') + (rv ? picker(`data-gad="${esc(id)}"`, p.gad ? 'Replace GAD' : 'Attach GAD') : '')) +
      sec('Abstract Estimate', p.ae ? 'Saved ' + W.fmtDate(p.ae.savedAt) : p.de ? 'As carried in the Detailed Estimate' : 'Not yet saved', btn('ae', 'AE PDF', p.ae || p.de) + btn('refsAe', 'AE rate references', true), 'ae') +
      sec('Detailed Estimate and Memorandum of Difference', p.de ? `${W.money(p.de.totals.de)} · saved ${W.fmtDate(p.de.savedAt)}` : 'Not yet prepared', btn('de', 'DE + MOD PDF', p.de) + btn('excel', 'Excel', p.de) + btn('refsDe', 'DE rate references', p.de), 'de') +
      sec('GD Form', p.vet && p.vet.vettedOn ? `Vetted ${W.fmtDate(p.vet.vettedOn)} at ${W.money(p.vet.cost)}. Sr.DFM: ${esc(p.vet.dfmRemarks)}` : p.gd ? 'Saved ' + W.fmtDate(p.gd.savedAt) : 'Not yet filled', `<button type="button" class="sm pri" data-gd ${p.de ? '' : 'disabled'}>Open GD Form</button>`, 'gd') +
      `<section class="doc"><h4>Requisition documents</h4><div class="tw"><table><thead><tr><th>Requisition</th><th>Rate reference / estimate</th><th>Sketch</th><th>Signed authorisation</th></tr></thead><tbody>${mine.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="mute">${esc(r.no)}</div></td>${['rate', 'sketch', 'auth'].map((k) => `<td>${r.files[k] ? link(r.files[k], 'Open') : '<span class="mute">None</span>'}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="4" class="mute">None</td></tr>'}</tbody></table></div></section>` +
      `<section class="doc"><h4>Other documents</h4>${(p.docs || []).map((f, i) => `<div class="bar"><div><b>${esc(f.title)}</b><div class="mute">${esc(f.name)} · ${esc(W.fmtDate(f.at))}</div></div><div class="actions">${link(f, 'Open')}${rv ? `<button type="button" class="sm danger" data-rm="${i}">Remove</button>` : ''}</div></div>`).join('') || '<div class="mute">None yet.</div>'}${rv ? `<div class="actions" style="margin-top:8px"><input id="docTitle" maxlength="100" placeholder="Name of the document">${picker(`data-other="${esc(id)}"`, 'Add document')}</div>` : ''}</section>`;
    if (!box.open) { box.showModal(); box.scrollTop = 0; }
  }
  function wire() {
    box.addEventListener('click', async (e) => {
      const t = e.target, id = box.dataset.id;
      if (t.hasAttribute('data-x')) return box.close();
      try {
        if (t.dataset.dl) await download(await W.store.getProp(id), t.dataset.dl);
        if (t.hasAttribute('data-gd')) await window.WOTO_GD.open(id, () => panel(id));
        if (t.dataset.rm !== undefined && confirm('Remove this document from the list?')) {
          await change(id, 'Document removed', '', (p) => { p.docs.splice(Number(t.dataset.rm), 1); });
          await panel(id);
        }
      } catch (x) { W.toast(x.message, true); }
    });
  }

  document.addEventListener('click', (e) => { const id = e.target.dataset && e.target.dataset.doc; if (id) { e.preventDefault(); W.openFile(id); } });
  document.addEventListener('change', async (e) => {
    const t = e.target, d = t.dataset || {};
    if (t.type !== 'file' || !(d.sign || d.lsign || d.gad || d.other)) return;
    const file = t.files[0];
    if (!file) return;
    try {
      if (d.sign) await sign(d.sign, d.key, file);
      if (d.lsign) await signLetter(d.lsign.split(','), Number(d.i), file);
      if (d.gad) { await addGad(d.gad, file); W.toast('GAD attached'); }
      if (d.other) {
        const title = document.getElementById('docTitle').value.trim();
        if (!title) throw new Error('Type the name of the document first');
        const rec = record(file);
        await change(d.other, 'Document added', title, (p, at) => { p.docs = (p.docs || []).concat({ id: rec.id, name: rec.name, title, at }); }, [rec]);
        W.toast('Document added');
      }
      if (box && box.open && (d.gad || d.other || d.sign)) await panel(box.dataset.id);
    } catch (x) { W.toast(x.message, true); } finally { t.value = ''; }
  });

  return { slot, letterSlot, change, panel, download, saved, record };
})();
