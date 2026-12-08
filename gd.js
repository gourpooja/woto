/* GD Form: the summary of a sanctioned work that goes to Finance with the Detailed Estimate. */
window.WOTO_GD = (function () {
  'use strict';
  const W = window.WOTO, M = W.M, esc = W.esc;
  const G = Object.assign({
    branch: 'MECHANICAL BRANCH', itemNo: 'LSWP/', provision: '1',
    authority: 'Senior Divisional Mechanical Engineer\nSouthwestern Railway, Bangalore-23',
    finance: 'Senior Divisional Finance Manager\nSouthwestern Railway, Bangalore-23'
  }, M.gd);
  const FUNDS = M.gd.funds;
  const limit = () => Number(M.limits.gdJustWords) || 300;
  const fundOf = (a) => FUNDS.find((f) => String(a).toUpperCase().startsWith(f.replace('-III', ''))) || '';
  const thousands = (v) => String(Math.round(Number(v) / 1000));
  let box = null, p = null, done = null, busy = false;

  function defaults(prop, reqs) {
    const h = prop.de.header;
    const u = W.currentUser(), mine = (u && W.SET.signPreset(u.id, 'gd')) || {};
    const reasons = [...new Set(prop.de.items.map((x) => { const r = reqs.find((y) => y.uid === x.uid); return r ? r.justification.trim() : ''; }).filter(Boolean))];
    const sanctioned = window.WOTO_DOCS.saved(prop, reqs, 'ae').model.ae;
    return {
      branch: G.branch, estNo: h.deNo, title: h.title, gmRef: '', drgNo: '', fund: fundOf(prop.allocation || h.allocation), itemNo: G.itemNo + (prop.year || ''),
      programme: thousands(sanctioned), pid: h.pid, uwid: h.wid, allocation: h.allocation, outlay: '', provision: G.provision,
      justification: [prop.description].concat(reasons).filter(Boolean).map((s) => /[.!?]$/.test(s) ? s : s + '.').join(' '),
      sdNo: h.deNo, authority: mine.authority || G.authority, finance: mine.finance || G.finance
    };
  }

  const FIELDS = [['branch', 'Branch', 'c2'], ['estNo', 'Estimate No.', 'c2'], ['title', 'Name of the Work', 'c4'], ['gmRef', 'GM Ref. No.', 'c2'], ['drgNo', 'Drg. No.', 'c2'],
    ['fund', 'Fund (the others are struck out)', 'c2', 'fund'], ['itemNo', 'Item No.', 'c2'], ['programme', 'Amount available under programme (in 000’s)', 'c2'], ['allocation', 'Allocation', 'c2'],
    ['pid', 'PID', 'c2'], ['uwid', 'UWID', 'c2'], ['outlay', 'Outlay incurred to the end of', 'c2'], ['provision', 'Provision in current year budget (in 000’s)', 'c2'],
    ['justification', 'Justification', 'c4', 'area8'], ['sdNo', 'SD No.', 'c4'], ['authority', 'Signatory (top and bottom)', 'c2', 'area2'], ['finance', 'Finance signatory (middle)', 'c2', 'area2']];

  async function open(id, onClose) {
    const [prop, reqs] = await Promise.all([W.store.getProp(id), W.store.list(), W.libs('pdf')]);
    if (!prop || !prop.de) throw new Error('Save the Detailed Estimate first');
    p = prop; done = onClose;
    if (!box) { box = document.createElement('dialog'); box.className = 'wide'; box.id = 'gdbox'; document.body.appendChild(box); wire(); }
    const base = defaults(p, reqs), v = Object.assign({}, base, p.gd && p.gd.form);
    const ro = !W.isReviewer() || !!(p.vet && p.vet.vettedOn);
    box.innerHTML = `<div class="bar"><div><h2>GD Form</h2><div class="mute">${esc(p.no)} · Amount of Detailed Estimate: <b>${W.money(p.de.totals.de)}</b> = ${thousands(p.de.totals.de)} (in 000’s)${ro ? ' · Locked' : ''}</div></div><button type="button" data-x>Close</button></div>
      <form class="grid" novalidate>${FIELDS.map(([k, label, cls, type]) => `<label class="f ${cls}"><span>${label}</span>${type === 'fund' ? `<select name="${k}" ${ro ? 'disabled' : ''}>${[''].concat(FUNDS).map((x) => `<option value="${x}" ${x === v[k] ? 'selected' : ''}>${x || 'None struck out'}</option>`).join('')}</select>` : type ? `<textarea name="${k}" rows="${type === 'area8' ? 8 : 2}" maxlength="3000" ${ro ? 'readonly' : ''}>${esc(v[k])}</textarea>${k === 'justification' ? '<div class="gdcount" data-count aria-live="polite"></div>' : ''}` : `<input name="${k}" maxlength="250" value="${esc(v[k])}" ${ro ? 'readonly' : ''}>`}</label>`).join('')}</form>
      <div class="actions" style="margin:14px 0">${ro ? '' : '<button type="button" class="pri" data-go="pdf">Save &amp; Download GD Form PDF</button><button type="button" data-go="save">Save</button>'}${ro ? '<button type="button" class="pri" data-go="view">Download GD Form PDF</button>' : ''}</div>
      ${window.WOTO_DOCS.slot(p, 'gd')}`;
    box.showModal(); box.scrollTop = 0;
    check();
  }
  const formValues = () => { const form = {}; FIELDS.forEach(([k]) => { form[k] = box.querySelector(`[name="${k}"]`).value.trim(); }); return form; };
  /* the justification must be within the word limit and the whole form must stay on one page */
  function fits(form) {
    const n = W.words(form.justification);
    if (n > limit()) return { ok: false, n, why: `${n} words. At most ${limit()} are allowed: please shorten it.` };
    try {
      const pages = pdf(Object.assign({}, p, { gd: { form } }), '', true);
      if (pages > 1) return { ok: false, n, why: `${n} words, but the form runs to ${pages} pages. Please shorten the justification.` };
    } catch (e) { return { ok: false, n, why: e.message }; }
    return { ok: true, n, why: `${n} of ${limit()} words. Fits on one page.` };
  }
  let timer = 0;
  function check() {
    const el = box.querySelector('[data-count]');
    if (!el || box.querySelector('[name=justification]').readOnly) return null;
    const r = fits(formValues());
    el.textContent = r.why; el.className = 'gdcount ' + (r.ok ? 'good' : 'over');
    box.querySelectorAll('[data-go="pdf"],[data-go="save"]').forEach((b) => { b.disabled = !r.ok; });
    return r;
  }
  function wire() {
    box.addEventListener('input', (e) => { if (e.target.name) { clearTimeout(timer); timer = setTimeout(check, 250); } });
    box.addEventListener('click', async (e) => {
      if (e.target.hasAttribute('data-x')) return box.close();
      const go = e.target.dataset.go;
      if (!go || busy) return;
      busy = true;
      try {
        if (go !== 'view') {
          const form = formValues();
          if (!form.estNo || !form.title || !form.justification) throw new Error('Estimate No., Name of the Work and Justification are needed');
          const fit = fits(form);
          if (!fit.ok) throw new Error(fit.why);
          const now = JSON.stringify(form), same = p.gd && JSON.stringify(p.gd.form) === now && p.gd.cost === p.de.totals.de;
          if (!same) p = await window.WOTO_DOCS.change(p.id, 'GD Form saved', '', (x, at) => { if (x.vet && x.vet.vettedOn) throw new Error('The GD Form is already vetted'); x.gd = { form, cost: x.de.totals.de, savedAt: at }; });
        }
        if (go !== 'save') pdf(p, `GD_Form_${p.no}.pdf`); else W.toast('GD Form saved');
      } catch (x) { W.toast(x.message, true); } finally { busy = false; }
    });
    box.addEventListener('close', () => { if (done) done(); });
  }

  /* A4 layout of the divisional Form G/D. */
  /* dry: only lay the form out and report how many pages it needs */
  function pdf(prop, filename, dry) {
    const P = window.WOTO_PDF, v = prop.gd.form, doc = P.start('portrait'), c = P.clean;
    const L = 22, R = 192;
    const font = (bold, size) => { doc.setFont('times', bold ? 'bold' : 'normal'); doc.setFontSize(size || 10.5); };
    const text = (s, x, y, o = {}) => {
      font(o.bold, o.size);
      const lines = doc.splitTextToSize(c(s), o.max || (o.align ? R - L : R - x)), lh = (o.size || 10.5) * 0.42;
      lines.forEach((line, i) => {
        doc.text(line, x, y + i * lh, { align: o.align || 'left' });
        if (o.underline) { const w = doc.getTextWidth(line), x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x; doc.setLineWidth(0.25); doc.line(x0, y + i * lh + 0.8, x0 + w, y + i * lh + 0.8); }
      });
      return y + lines.length * lh;
    };
    text('SOUTH WESTERN RAILWAY', 105, 16, { bold: true, align: 'center', underline: true });
    text(v.branch, L, 21, { bold: true, underline: true });
    text('FORM G/D', R - 4, 21, { bold: true, align: 'right', underline: true });
    text('Estimate No.', L, 29);
    let y = text(v.estNo, 62, 29, { bold: true, underline: true }) + 1;
    text('Name of the Work:', L, y + 1);
    y = text(`“${v.title}”`.replace(/[“”]/g, '"'), 62, y, { bold: true }) + 4;
    text('GM REF NO.  ' + v.gmRef, L, y);
    text('DRG.NO.  ' + v.drgNo, L, y + 4.5);
    let x = 76;
    (FUNDS.length === 5 ? [26, 18, 24, 22, 26] : FUNDS.map(() => 116 / FUNDS.length)).forEach((w, i) => {
      doc.setLineWidth(0.2); doc.rect(x, y - 3, w, 6);
      text(FUNDS[i], x + w / 2, y + 1.2, { align: 'center' });
      if (v.fund && FUNDS[i] !== v.fund) doc.line(x + 4, y, x + w - 4, y);
      x += w;
    });
    y += 10;

    /* the table: eight rows on the left, the justification down the right */
    const cost = thousands(prop.de.totals.de), x1 = L, x2 = L + 42, x3 = L + 88;
    const left = [['ITEM NO.', v.itemNo], ['AMOUNT AVAILABLE UNDER PROGRAMME', `${v.programme}\n(in 000's)`], ['PID', v.pid, true], ['UWID', v.uwid, true],
      ['AMOUNT OF DETAIL ESTIMATE', `${v.fund ? v.fund.slice(0, 3) + ' : ' : ''}${cost}\n(in 000's)`], ['ALLOCATION', v.allocation], ['OUTLAY INCURRED TO THE END OF', v.outlay], ['PROVISION IN CURRENT YEAR BUDGET', `${v.provision} (in 000's)`]];
    const rows = left.map(([a, b, bold]) => {
      font(false, 10); const la = doc.splitTextToSize(c(a), x2 - x1 - 3);
      font(bold, 10); const lb = doc.splitTextToSize(c(b), x3 - x2 - 3);
      return { la, lb, bold, h: Math.max(la.length, lb.length) * 4.2 + 2.2 };
    });
    let size = 10.5, just = [], tall = 0;
    do { font(false, size); just = doc.splitTextToSize(c(v.justification), R - x3 - 4); tall = rows[0].h + just.length * size * 0.42 + 2; size -= 0.5; } while (tall > 120 && size >= 8);
    size += 0.5;
    if (y + tall > 285) { if (dry) return 99; throw new Error('The justification is too long for the form. Please shorten it.'); }
    const sum = rows.reduce((s, r) => s + r.h, 0);
    if (tall > sum) { const extra = (tall - sum) / (rows.length - 1); rows.slice(1).forEach((r) => { r.h += extra; }); }
    const total = rows.reduce((s, r) => s + r.h, 0), top = y;
    rows.forEach((r) => {
      doc.setLineWidth(0.2); doc.rect(x1, y, x2 - x1, r.h); doc.rect(x2, y, x3 - x2, r.h);
      font(false, 10); doc.text(r.la, x1 + 1.5, y + r.h / 2 - (r.la.length - 1) * 2.1 + 1.2);
      font(r.bold, 10); doc.text(r.lb, (x2 + x3) / 2, y + r.h / 2 - (r.lb.length - 1) * 2.1 + 1.2, { align: 'center' });
      y += r.h;
    });
    doc.rect(x3, top, R - x3, total); doc.line(x3, top + rows[0].h, R, top + rows[0].h);
    text('JUSTIFICATION', (x3 + R) / 2, top + 4.3, { align: 'center' });
    font(false, size);
    just.forEach((line, i) => doc.text(line, x3 + 2, top + rows[0].h + 4 + i * size * 0.42));

    const need = (h) => { if (y + h > 290) { doc.addPage(); y = 14; } };
    const sign = (who, h) => {
      need(h);
      y += h - 12;
      font(false, 10.5);
      c(who).split('\n').forEach((line, i) => doc.text(line, R - 38, y + i * 4.6, { align: 'center' }));
      y += c(who).split('\n').length * 4.6 - 1;
      doc.setLineWidth(0.6); doc.line(L, y, R, y); doc.setLineWidth(0.2);
    };
    sign(v.authority, 30);
    need(45);
    y = text("ACCOUNTS OFFICERS CERTIFICATE AUTHORITY COMPETENT TO SANCTION REMARKS Dt." + (prop.vet && prop.vet.vettedOn ? ' ' + prop.vet.vettedOn.split('-').reverse().join('-') : ''), L, y + 4) - 3;
    let used = 0;
    if (prop.vet && prop.vet.vettedOn) { const end = text(prop.vet.dfmRemarks, L, y + 8, { size: 10 }); used = end - y; y = end; }
    sign(v.finance, Math.max(30, 55 - used));
    need(42);
    text('SD No: ' + v.sdNo, L, y + 4.5, { bold: true });
    y += 6;
    sign(v.authority, 40);
    if (dry) return doc.getNumberOfPages();
    P.finish(doc, filename);
  }

  return { open, pdf };
})();
