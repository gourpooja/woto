/* Requisition module: one authorisation letter for the selected draft requisitions. */
window.WOTO_AUTH = (function () {
  'use strict';
  const W = window.WOTO, M = W.M, S = window.WOTO_SIGN, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const A = Object.assign({ to: '', subject: 'Authorisation of new works requisition(s).', intro: '', headerSpaceMM: 45 }, M.authLetter);
  let items = [], st = null, signs = null, allowed = [], done = () => {}, busy = false;

  const key = () => 'woto.letter.' + W.currentUser().id;
  const remembered = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch (e) { return {}; } };
  const round = (v) => Math.round(v * 100) / 100;
  const plain = (v) => v === '' || v == null ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const dmy = (iso) => iso ? iso.split('-').reverse().join('-') : '';

  function lineOf(r) {
    const total = r.estimate ? Number(r.estimate.amount) : r.estCost ? Number(r.estCost) : '';
    const qty = Number(r.quantity) || 0;
    return { r, qty, total, rate: total !== '' && qty ? round(total / qty) : '', ref: W.rateName(r), locked: !!r.estimate, edited: false };
  }

  async function open(ids, editable, onClose) {
    const u = W.currentUser();
    allowed = editable; done = onClose;
    const all = await W.store.list();
    const list = all.filter((r) => ids.includes(r.uid) && u && r.ownerId === u.id && editable.includes(r.status)).sort((a, b) => a.no.localeCompare(b.no));
    if (!list.length) throw new Error('Tick your draft requisitions first');
    items = list.map(lineOf);
    /* order of preference: presets in Settings, then what was used last time, then the office default */
    const m = remembered(), mine = W.SET.profile(u.id).letter || {};
    const keepNo = m.letterNo && (!mine.no || m.letterNo.startsWith(mine.no));
    const space = mine.space !== undefined && mine.space !== '' ? mine.space : m.space === undefined ? A.headerSpaceMM : m.space;
    st = { letterNo: keepNo ? m.letterNo : mine.no || m.letterNo || `${u.depot}/WOTO/`, date: W.today(), to: mine.to || m.to || A.to, subject: A.subject, reference: '', intro: mine.intro || m.intro || A.intro, closing: '', space };
    signs = S.preset('letter') || m.signs || { count: 2, layout: 'line', texts: [`Depot In-charge / ${u.depot}`, `JE / ${u.depot}`] };
    signs.layout = 'line';
    draw();
    $('letter').showModal();
    $('letter').scrollTop = 0;
  }

  function draw() {
    const field = (k, label, type, cls) => `<label class="f ${cls || 'c2'}"><span>${label}</span>${type === 'area' ? `<textarea data-k="${k}" rows="2" maxlength="600">${esc(st[k])}</textarea>` : `<input data-k="${k}" type="${type || 'text'}" ${type === 'number' ? 'min="0" max="120"' : 'maxlength="300"'} value="${esc(st[k])}">`}</label>`;
    $('letter').innerHTML = `<div class="noprint">
      <div class="bar"><h2 style="margin:0">Authorisation Letter</h2><div class="actions"><button type="button" class="pri" data-print-letter>Print / Save as PDF</button><button type="button" data-close-letter>Close</button></div></div>
      <div class="grid">${field('letterNo', 'Letter No.')}${field('date', 'Date', 'date')}${field('to', 'To', 'area')}${field('subject', 'Subject', 'area')}${field('reference', 'Reference (optional)', 'area')}${field('intro', 'Opening line', 'area')}${field('closing', 'Closing remarks (optional)', 'area')}${field('space', window.WOTO_LH && window.WOTO_LH.heads().length ? 'Blank space when "No letterhead" is chosen (mm)' : 'Blank space on top for letterhead (mm)', 'number')}</div>
      <h3>Rate and rate reference</h3>
      <div class="tw"><table><thead><tr><th>Requisition</th><th>Qty</th><th>Unit rate (₹)</th><th>Rate reference</th></tr></thead><tbody>${items.map((x, i) => `<tr><td><b>${esc(x.r.name)}</b><div class="mute">${esc(x.r.no)}${x.locked ? ' · from estimate' : ''}</div></td><td>${esc(x.r.quantity)} ${esc(x.r.unit)}</td><td><input type="number" min="0" step="any" data-rate="${i}" value="${esc(x.rate)}" ${x.locked || !x.qty ? 'readonly' : ''} aria-label="Unit rate"></td><td><input data-ref="${i}" maxlength="150" value="${esc(x.ref)}" ${x.locked ? 'readonly' : ''} aria-label="Rate reference" style="width:100%;min-width:220px"></td></tr>`).join('')}</tbody></table></div>
      <h3>Signatories (1 or 2)</h3><div id="lsigns"></div>
      <div class="warn" id="lwarn" hidden></div>
      <p class="mute">Printing saves these rates and reference names into your drafts. In the print window choose "Save as PDF" to keep a file.</p>
      <div class="slot"><span class="ico">✎</span><div><b>Signed copy of this letter</b><div class="mute">After printing and signing, attach the scan here. It is stored once and becomes the Signed Authorization of all ${items.length} requisition(s) above.</div><div data-done></div></div><div class="actions"><label class="btn sm up">Attach signed copy<input type="file" accept=".pdf,.jpg,.jpeg,.png" data-mb="signed" hidden data-signed></label></div></div>
      <h3>Preview</h3></div>
      <div class="sheet" id="sheet"></div>`;
    S.editor($('lsigns'), signs, preview, 'letter');
    /* a letter takes one or two signatories, side by side */
    const trim = () => { const sel = $('lsigns').querySelector('[data-s=count]'); if (sel && sel.options.length > 2) sel.remove(2); const lay = $('lsigns').querySelector('[data-s=layout]'); if (lay) lay.closest('label').hidden = true; };
    trim();
    new MutationObserver(trim).observe($('lsigns'), { childList: true });
    preview();
  }

  const totalOf = () => items.reduce((s, x) => s + (x.total === '' ? 0 : x.total), 0);
  function preview() {
    const br = (s) => esc(s).replace(/\n/g, '<br>');
    const inner = `<div class="lrow"><span>${esc(st.letterNo)}</span><span>Date: ${esc(dmy(st.date))}</span></div>
      <p>To,<br><b>${br(st.to)}</b></p>
      <p class="sub"><b>Sub:</b> ${br(st.subject)}${st.reference.trim() ? `<br><b>Ref:</b> ${br(st.reference)}` : ''}</p>
      ${st.intro.trim() ? `<p>${br(st.intro)}</p>` : ''}
      <table class="auth"><thead><tr><th>Sl No</th><th>Description</th><th>Qty</th><th>Unit</th><th>Rate (₹)</th><th>Amount (₹)</th><th>Rate Reference</th><th>Justification</th></tr></thead><tbody>
      ${items.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.r.name)}</b>${x.r.description ? '<br>' + esc(x.r.description) : ''}<br><small>${esc(x.r.no)}</small></td><td>${esc(x.r.quantity)}</td><td>${esc(x.r.unit)}</td><td class="num">${plain(x.rate)}</td><td class="num">${plain(x.total)}</td><td>${esc(x.ref)}</td><td class="just">${esc(x.r.justification)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="5">Total</td><td class="num">${plain(round(totalOf()))}</td><td colspan="2"></td></tr></tbody></table>
      ${st.closing.trim() ? `<p>${br(st.closing)}</p>` : ''}
      <div class="signspace">${S.preview(signs)}</div>`;
    $('sheet').innerHTML = window.WOTO_LH.wrap(inner, st.lh && !st.lh.none ? st.lh : { none: true, space: st.space });
    const gaps = [];
    items.forEach((x) => {
      const m = [];
      if (!x.qty || !x.r.unit) m.push('quantity / unit');
      if (x.total === '') m.push('rate');
      if (!x.ref.trim()) m.push('rate reference');
      if (!x.r.justification) m.push('justification');
      if (m.length) gaps.push(`${x.r.no}: ${m.join(', ')}`);
    });
    $('lwarn').hidden = !gaps.length;
    $('lwarn').textContent = 'Blank in the letter → ' + gaps.join('; ');
  }

  /* Keeps what was typed with the drafts, so that it appears again at submission. */
  async function keep() {
    const u = W.currentUser(), fresh = await W.store.list();
    const reqs = [], files = [];
    for (const x of items) {
      const r = fresh.find((y) => y.uid === x.r.uid);
      if (!r || r.ownerId !== u.id || !allowed.includes(r.status) || r.updatedAt !== x.r.updatedAt) throw new Error('A requisition changed elsewhere. Close and open the letter again.');
      if (!x.locked) {
        if (x.edited) r.estCost = x.total === '' ? '' : String(x.total);
        const ref = x.ref.trim();
        r.rateName = ref;
        const cur = r.files.rate;
        if (cur && ref && cur.title !== ref) {
          const rec = await W.renamedFile(cur.id, ref);
          files.push(rec); r.files.rate = { id: cur.id, name: rec.name, title: ref };
        }
      }
      W.log(r, 'Authorisation letter prepared', st.letterNo);
      reqs.push(r);
    }
    await W.store.save(reqs, files);
    items.forEach((x) => { x.r = reqs.find((r) => r.uid === x.r.uid); x.edited = false; });
    try { localStorage.setItem(key(), JSON.stringify({ letterNo: st.letterNo, to: st.to, intro: st.intro, space: st.space, signs })); } catch (e) { /* storage blocked */ }
    await done();
  }

  async function print() {
    if (busy) return;
    busy = true;
    try {
      if (!st.letterNo.trim() || !st.date || !st.to.trim()) throw new Error('Fill Letter No., Date and To');
      if (S.missing(signs)) throw new Error('Type each signatory, or choose 1 signatory');
      await keep();
      /* the office's letterheads: ask which one, or none (blank space) */
      const LH = window.WOTO_LH, pick = LH ? await LH.choose({ space: st.space }) : undefined;
      if (pick === null) return;
      st.lh = pick || null;
      if (pick && pick.none) st.space = pick.space;
      draw();
      if (pick && !pick.none) await LH.ready($('sheet'));
      /* browsers offer the page title as the PDF file name */
      const old = document.title;
      document.title = W.safeName(`Authorisation ${st.letterNo} ${dmy(st.date)}`);
      window.addEventListener('afterprint', () => { document.title = old; }, { once: true });
      if (LH) LH.armPrint(!!(pick && !pick.none));
      window.print();
    } catch (e) { W.toast(e.message, true); } finally { busy = false; }
  }

  /* One signed letter authorises all the listed requisitions: the scan is stored once and every requisition points to it. */
  async function attach(file) {
    if (busy) return;
    busy = true;
    try {
      const max = M.limits.signedMB || 15;
      const rec = W.fileRecord(file, max), files = [rec];
      await keep();
      items.forEach((x) => {
        x.r.files.auth = { id: rec.id, name: rec.name };
        W.log(x.r, 'Signed Authorization attached', st.letterNo);
      });
      await W.store.save(items.map((x) => x.r), files);
      await done();
      $('letter').querySelector('[data-done]').innerHTML = `<b class="good">✓ ${esc(file.name)} attached (one file) to ${items.map((x) => esc(x.r.no)).join(', ')}. Open each draft and use Save &amp; Submit.</b>`;
      W.toast('Signed copy attached');
    } catch (e) { W.toast(e.message, true); } finally { busy = false; }
  }
  $('letter').addEventListener('change', (e) => { if (e.target.hasAttribute('data-signed') && e.target.files[0]) attach(e.target.files[0]); });
  $('letter').addEventListener('input', (e) => {
    const t = e.target.dataset;
    if (t.k) st[t.k] = e.target.value;
    else if (t.rate !== undefined) {
      const x = items[t.rate], v = e.target.value;
      x.rate = v === '' ? '' : Number(v); x.total = v === '' ? '' : round(Number(v) * x.qty); x.edited = true;
    } else if (t.ref !== undefined) items[t.ref].ref = e.target.value;
    else return;
    preview();
  });
  $('letter').addEventListener('click', (e) => {
    if (e.target.hasAttribute('data-close-letter')) $('letter').close();
    if (e.target.hasAttribute('data-print-letter')) print();
  });
  return { open };
})();
