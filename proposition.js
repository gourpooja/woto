(function () {
  'use strict';
  const W = window.WOTO, M = W.M, P = window.WOTO_PRINT, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const form = $('prop'), F = form.elements, dlg = $('dlg');
  let reqs = [], props = [], tab = 'review', chip = 'all', editing = null, busy = false;
  const picked = new Set();      /* rows ticked in Review / Estimation */
  const basket = new Set();      /* requisitions ticked in Collation */

  const opts = (list, first) => `<option value="">${first}</option>` + list.map((x) => `<option>${esc(x)}</option>`).join('');
  const now = new Date(), fy = now.getFullYear() - (now.getMonth() < 3 ? 1 : 0);
  const years = [0, 1, 2, 3].map((i) => `${fy + i}-${String((fy + i + 1) % 100).padStart(2, '0')}`);
  F.planHead.innerHTML = opts(M.planHeads, 'Select…');
  F.allocation.innerHTML = opts(M.allocations, 'Select…');
  F.workType.innerHTML = opts(M.workTypes, 'Select…');
  F.year.innerHTML = opts(years, 'Select…');
  F.year.value = years[1];
  $('fDept').innerHTML = opts(M.departments, 'All departments');

  const open = (r) => !!r.estimation && r.estimation.status === 'requested';
  const canSeek = (r) => r.status === 'queue' && !r.estimate && !r.files.rate && !open(r);
  const ready = (r) => !!r.estimate && (r.status === 'queue' || (editing && r.proposition && r.proposition.id === editing.id));
  const editableProp = (p) => M.editableProposalStatuses.includes(p.status);
  /* A latest estimate may be revised until the proposal holding it is submitted. */
  const canEstimate = (r) => r.status === 'queue' || (r.status === 'propositioned' && props.some((p) => p.id === r.proposition.id && editableProp(p)));
  const closed = (p) => ['Dropped', 'Sanctioned', 'Not Sanctioned'].includes(p.status);
  const canAbstract = (p) => p.status !== 'Draft' && !closed(p);
  const itemOf = (r) => ({ uid: r.uid, no: r.no, name: r.name, department: r.department, depot: r.depot, quantity: r.quantity, unit: r.unit, estNo: r.estimate.no, estOn: r.estimate.on, refName: r.estimate.docName || '', amount: r.estimate.amount, fileId: r.estimate.fileId });
  const total = (items) => items.reduce((s, x) => s + Number(x.amount), 0);
  const plog = (p, action, note) => {
    p.updatedAt = new Date().toISOString();
    p.history.push({ at: p.updatedAt, by: W.currentUser().name, action, note: note || '' });
  };

  async function load() {
    [reqs, props] = await Promise.all([W.store.list(), W.store.listProps()]);
    [...basket].forEach((id) => { if (!reqs.some((r) => r.uid === id && ready(r))) basket.delete(id); });
    render();
  }

  /* ---------- tabs ---------- */
  const CHIPS = {
    review: { all: ['All', () => true], need: ['Needs estimate', canSeek], number: ['Rate ref. attached, no Estimate No.', (r) => r.status === 'queue' && !r.estimate && !!r.files.rate], seek: ['Estimate awaited', (r) => open(r) && r.status !== 'withdrawn'], done: ['Estimated', (r) => !!r.estimate], returned: ['Returned', (r) => r.status === 'returned'] },
    estimation: { all: ['All', () => true], requested: ['Requested', (r) => open(r) && !r.estimation.reminders.length], reminded: ['Reminded', (r) => open(r) && r.estimation.reminders.length > 0], received: ['Received', (r) => r.estimation.status === 'received'], dropped: ['Dropped', (r) => r.estimation.status === 'dropped'] },
    collation: { all: ['All', () => true], free: ['Available', (r) => ready(r)], used: ['Included in a proposal', (r) => !!r.proposition] },
    proposals: { all: ['All', () => true] }
  };
  M.proposalStatuses.concat('Dropped').forEach((s) => { CHIPS.proposals[s] = [s, (p) => p.status === s]; });

  const HEAD = {
    review: ['', 'Requisition', 'Department / Depot', 'Qty', 'Indicative cost', 'Rate reference', 'Latest estimate', 'Status', 'Actions'],
    estimation: ['', 'Requisition', 'Status', 'Requested on / to', 'Reminder no.', 'Reminded on', 'Received on', 'Amount', 'Estimate No.', 'Actions'],
    collation: ['', 'Requisition', 'Department / Depot', 'Depot priority', 'Qty', 'Estimate No.', 'Amount', 'Age (days)', 'Included in'],
    proposals: ['Proposal', 'Plan Head / Allocation', 'Year', 'Items', 'Total cost', 'Status', 'Actions']
  };
  const HINT = {
    review: 'All submitted requisitions. Tick those without a rate reference (one department at a time) to raise an estimate request letter.',
    estimation: 'Every requisition for which an estimate has been sought. Tick rows with the same addressee to send one reminder letter.',
    collation: 'Requisitions with an Estimate Number. Tick available ones to build the proposal summary below; those already in a proposal are locked.',
    proposals: 'Items in a proposal show its status in Requisition. Sanctioned (with PID) moves it to Sanctions and locks it here; click it to see its summary. Not Sanctioned (or Dissolve) returns its items to In-Queue.'
  };

  const text = (r) => [r.no, r.name, r.depot].join(' ');
  function rowsFor() {
    const q = $('q').value.trim().toLowerCase(), dept = $('fDept').value;
    if (tab === 'proposals') {
      return props.filter((p) => (!q || [p.no, p.name, p.location].join(' ').toLowerCase().includes(q)) && (!dept || p.items.some((x) => x.department === dept)));
    }
    const base = tab === 'review' ? reqs.filter((r) => ['queue', 'returned', 'propositioned'].includes(r.status))
      : tab === 'estimation' ? reqs.filter((r) => r.estimation) : reqs.filter((r) => r.estimate && ['queue', 'propositioned'].includes(r.status));
    return base.filter((r) => (!dept || r.department === dept) && (!q || text(r).toLowerCase().includes(q)));
  }

  function render() {
    const rv = W.isReviewer();
    $('ro').hidden = rv;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const base = rowsFor(), set = CHIPS[tab];
    $('chips').innerHTML = Object.keys(set).map((k) => `<button class="sm ${chip === k ? 'on' : ''}" data-chip="${esc(k)}">${esc(set[k][0])} (${base.filter(set[k][1]).length})</button>`).join('');
    const list = set[chip] ? base.filter(set[chip][1]) : base;
    if (tab === 'proposals') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else list.sort((a, b) => a.depot.localeCompare(b.depot) || (a.priority || 1e9) - (b.priority || 1e9));
    $('hint').textContent = HINT[tab];
    const selectable = (r) => tab === 'review' ? canSeek(r) : tab === 'estimation' ? open(r) && r.status !== 'withdrawn' : ready(r);
    const sel = tab === 'collation' ? basket : picked;
    $('head').innerHTML = '<tr>' + HEAD[tab].map((h, i) => `<th>${i === 0 && tab !== 'proposals' && rv ? '<input type="checkbox" id="allBox" aria-label="Select all shown">' : h}</th>`).join('') + '</tr>';
    const btn = (a, t, id, c) => `<button class="sm ${c || ''}" data-act="${a}" data-id="${esc(id)}">${t}</button>`;
    const box = (r) => `<td>${rv && (selectable(r) || tab === 'collation') ? `<input type="checkbox" data-pick="${esc(r.uid)}" ${sel.has(r.uid) ? 'checked' : ''} ${selectable(r) ? '' : 'disabled'} aria-label="Select ${esc(r.name)}">` : ''}</td>`;
    const included = (r) => {
      if (r.proposition) return `<button class="link" data-act="pview" data-id="${esc(r.proposition.id)}">${esc(r.proposition.no)}</button><div class="mute">${esc(r.proposition.status)}</div>`;
      const before = props.filter((p) => p.status === 'Not Sanctioned' && p.items.some((i) => i.uid === r.uid));
      return '—' + before.map((p) => `<div class="mute">Earlier <button class="link" data-act="pview" data-id="${esc(p.id)}">${esc(p.no)}</button>, Not Sanctioned</div>`).join('');
    };
    const title = (r) => `<td><button class="link" data-act="view" data-id="${esc(r.uid)}">${esc(r.name)}</button><div class="mute">${esc(r.no)}</div>${W.noteLine(r)}</td>`;
    const where = (r) => `<td>${esc(r.department)}<div class="mute">${esc(r.depot)}</div></td>`;
    const status = (r) => `<span class="st ${r.status}">${esc(W.statusText(r))}</span>`;

    $('rows').innerHTML = list.map((x) => {
      if (tab === 'proposals' && x.status === 'Sanctioned') {
        return `<tr class="open" data-open="${esc(x.id)}"><td><button class="link" data-act="pview" data-id="${esc(x.id)}"><b>${esc(x.name)}</b></button><div class="mute">${esc(x.no)} · ${esc(x.location)}</div></td><td>${esc(x.planHead)}<div class="mute">${esc(x.allocation)}</div></td><td>${esc(x.year)}</td><td>${x.items.length}</td><td class="num">${W.money(x.total)}</td><td><b>Sanctioned</b><div class="mute">PID ${esc(x.pid || 'not recorded')}</div></td><td class="mute">—</td></tr>`;
      }
      if (tab === 'proposals') {
        const acts = btn('pview', 'View / Print', x.id) + btn('pdocs', 'Documents', x.id) + (rv && canAbstract(x) ? btn('ae', 'Abstract Estimate', x.id, 'pri') : '') + (rv && x.status === 'Draft' ? btn('pedit', 'Edit', x.id) : '') +
          (rv && !closed(x) ? btn('pstatus', 'Change status', x.id) : '') + (rv && editableProp(x) ? btn('pdrop', 'Dissolve', x.id, 'danger') : '');
        return `<tr><td><b>${esc(x.name || '(unnamed draft)')}</b><div class="mute">${esc(x.no)} · ${esc(x.location)}</div>${W.noteLine(x)}</td><td>${esc(x.planHead || '—')}<div class="mute">${esc(x.allocation)}</div></td><td>${esc(x.year)}</td><td>${x.items.length}</td><td class="num">${W.money(x.total)}</td><td><b>${esc(x.status)}</b>${x.ae ? `<div class="mute">AE ${W.money(x.ae.total)}</div>` : ''}</td><td><div class="actions">${acts}</div></td></tr><tr class="trackrow"><td colspan="7">${window.WOTO_TRACK.proposal(x)}</td></tr>`;
      }
      if (tab === 'review') {
        let acts = '';
        if (rv && canEstimate(x)) acts += btn('estimate', x.estimate ? 'Revise estimate' : open(x) ? 'Record receipt' : 'Assign Estimate No.', x.uid);
        if (rv && x.status === 'queue') acts += btn('return', 'Return', x.uid, 'danger');
        return `<tr>${box(x)}${title(x)}${where(x)}<td>${esc(x.quantity)} ${esc(x.unit)}</td><td>${x.estCost ? W.money(x.estCost) : '—'}</td><td>${x.files.rate ? `<button class="link" data-file="${esc(x.files.rate.id)}">Open</button>` : '<span class="mute">None</span>'}</td><td>${x.estimate ? W.estimateLink(x) + '<div>' + W.money(x.estimate.amount) + '</div>' : x.estimation ? `<span class="mute">${esc(W.estimationText(x.estimation))}</span>` : '—'}</td><td>${status(x)}</td><td><div class="actions">${acts}</div></td></tr>`;
      }
      if (tab === 'estimation') {
        const e = x.estimation, last = e.reminders[e.reminders.length - 1];
        let acts = btn('letter', 'Letter', x.uid);
        if (rv && open(x)) acts += (x.status !== 'withdrawn' ? btn('remind', 'Remind', x.uid) : '') + (canEstimate(x) ? btn('estimate', 'Received', x.uid) : '') + btn('dropest', 'Drop', x.uid, 'danger');
        return `<tr>${box(x)}${title(x)}<td><b>${esc(W.estimationText(e))}</b><div class="mute">${esc(x.department)} · ${esc(x.depot)}</div>${x.status !== 'queue' ? status(x) : ''}${e.remarks ? `<div class="mute">${esc(e.remarks)}</div>` : ''}</td><td>${W.fmtDate(e.requestedOn)}<div class="mute">${esc(e.requestedTo)}<br>${esc(e.letterNo)}</div></td><td>${e.reminders.length || '—'}</td><td>${last ? W.fmtDate(last.on) : '—'}</td><td>${W.fmtDate(e.receivedOn)}</td><td class="num">${e.status === 'received' && x.estimate ? W.money(x.estimate.amount) : '—'}</td><td>${e.status === 'received' ? W.estimateLink(x) : '—'}</td><td><div class="actions">${acts}</div></td></tr>`;
      }
      return `<tr>${box(x)}${title(x)}${where(x)}<td>${esc(x.priority || '—')}</td><td>${esc(x.quantity)} ${esc(x.unit)}</td><td>${W.estimateLink(x)}</td><td class="num">${W.money(x.estimate.amount)}</td><td>${W.ageDays(x)}</td><td>${included(x)}</td></tr>`;
    }).join('') || `<tr><td colspan="${HEAD[tab].length}" class="mute">Nothing to show here.</td></tr>`;

    [...picked].forEach((id) => { const r = reqs.find((y) => y.uid === id); if (!r || tab === 'collation' || !selectable(r)) picked.delete(id); });
    const all = $('allBox');
    if (all) {
      const ids = list.filter(selectable).map((r) => r.uid);
      all.checked = ids.length > 0 && ids.every((id) => sel.has(id));
      all.disabled = !ids.length;
      all.addEventListener('change', () => { ids.forEach((id) => all.checked ? sel.add(id) : sel.delete(id)); render(); });
    }
    $('bulk').innerHTML = !rv ? '' : tab === 'review' ? `<button class="pri" data-bulk="seek" ${picked.size ? '' : 'disabled'}>Raise estimate request (${picked.size})</button>`
      : tab === 'estimation' ? `<button class="pri" data-bulk="remind" ${picked.size ? '' : 'disabled'}>Send reminder (${picked.size})</button>` : '';
    summary();
  }

  /* ---------- collation summary ---------- */
  const chosen = () => reqs.filter((r) => basket.has(r.uid) && ready(r)).sort((a, b) => a.department.localeCompare(b.department) || a.depot.localeCompare(b.depot) || a.priority - b.priority);
  function summary() {
    const items = chosen().map(itemOf);
    form.hidden = tab !== 'collation' || !W.isReviewer() || (!items.length && !editing);
    if (form.hidden) return;
    $('propTitle').textContent = editing ? 'Edit draft ' + editing.no : 'Summary of Proposal';
    $('stats').innerHTML = [['Requisitions', items.length], ['Departments', new Set(items.map((x) => x.department)).size], ['Depots', new Set(items.map((x) => x.depot)).size], ['Total cost', W.money(total(items))]]
      .map((s) => `<div><span class="mute">${s[0]}</span><b>${s[1]}</b></div>`).join('');
    $('byDept').innerHTML = P.deptTable(items);
    $('incl').innerHTML = P.inclusions(items);
  }
  function resetProposal() {
    editing = null; basket.clear(); form.reset(); F.year.value = years[1]; $('gadNow').textContent = '';
    form.querySelectorAll('.err').forEach((e) => e.classList.remove('err'));
  }
  const FIELDS = ['name', 'description', 'location', 'planHead', 'allocation', 'workType', 'year'];
  async function saveProposal(create) {
    if (busy || !W.isReviewer()) return;
    busy = true;
    try {
      const fresh = await W.store.list();
      const old = editing ? await W.store.getProp(editing.id) : null;
      if (editing && (!old || old.status !== 'Draft')) throw new Error('This draft changed elsewhere. Open it again.');
      const sel = chosen().map((c) => fresh.find((r) => r.uid === c.uid)).filter((r) => r && ready(r));
      if (sel.length !== basket.size || !sel.length) { await load(); throw new Error(sel.length ? 'Some items changed elsewhere. Check the selection and try again.' : 'Select at least one requisition'); }
      const p = old || { id: W.uid('prop'), no: '', createdAt: new Date().toISOString(), history: [], notes: [] };
      FIELDS.forEach((k) => { p[k] = F[k].value.trim(); });
      form.querySelectorAll('.err').forEach((e) => e.classList.remove('err'));
      const missing = (create ? FIELDS : ['name']).filter((k) => !p[k]);
      if (missing.length) {
        missing.forEach((k) => F[k].classList.add('err'));
        F[missing[0]].focus();
        throw new Error('Fill the highlighted field(s)');
      }
      const drawing = F.gad.files[0] ? window.WOTO_DOCS.record(F.gad.files[0]) : null;
      if (!p.no) p.no = await W.nextNo('P', p.createdAt);
      if (drawing) { if (p.gad) p.gadOlder = (p.gadOlder || []).concat(p.gad); p.gad = { id: drawing.id, name: drawing.name, at: new Date().toISOString() }; }
      if (F.note.value.trim()) p.notes.push(W.makeNote(F.note.value.trim()));
      p.status = create ? 'Created' : 'Draft';
      p.items = sel.map(itemOf);
      p.total = total(p.items);
      plog(p, create ? 'Proposal created' : 'Draft saved', p.items.length + ' item(s), ' + W.money(p.total));
      const link = { id: p.id, no: p.no, status: p.status };
      sel.forEach((r) => { r.status = 'propositioned'; r.proposition = { ...link }; W.log(r, 'Proposition ' + p.no, p.status); });
      const released = fresh.filter((r) => r.proposition && r.proposition.id === p.id && !basket.has(r.uid));
      released.forEach((r) => { r.status = 'queue'; r.proposition = null; W.log(r, 'Released from proposition', p.no); });
      p.updatedAt = new Date().toISOString();
      await W.store.save(sel.concat(released), drawing ? [drawing] : [], [], [], [p]);
      W.toast(`${p.no} ${create ? 'created' : 'saved as draft'}`);
      resetProposal(); tab = 'proposals'; chip = 'all'; await load();
    } catch (e) { W.toast(e.message, true); } finally { busy = false; }
  }

  /* ---------- dialogs ---------- */
  function show(html, printable) {
    dlg.innerHTML = html + '<div class="actions">' + (printable ? '<button class="pri" data-print>Print</button>' : '') + '<button data-close>Close</button></div>';
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }
  /* fields: [name, label, type, value, extra]. onSave throws to keep the dialog open. */
  function ask(heading, note, fields, onSave, setup) {
    dlg.innerHTML = `<form method="dialog" novalidate><h2>${esc(heading)}</h2><p class="mute">${esc(note)}</p><div class="grid">` +
      fields.map(([n, label, type, val, extra]) => type === 'checkbox' ? `<label class="f c4 chk"><input type="checkbox" name="${n}" ${val ? 'checked' : ''}> <span>${esc(label)}</span></label>` : `<label class="f c4" data-f="${n}"><span>${esc(label)}</span>` +
        (type === 'select' ? `<select name="${n}">${extra.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
          : type === 'textarea' ? `<textarea name="${n}" rows="3" maxlength="500"></textarea>`
            : `<input name="${n}" type="${type}" value="${esc(val || '')}" ${type === 'date' ? `max="${W.today()}"` : ''} ${type === 'file' ? 'accept=".pdf,.jpg,.jpeg,.png"' : ''} ${type === 'number' ? 'min="0" step="any"' : ''}>`) + '</label>').join('') +
      '</div><p class="over" data-err></p><div class="actions"><button class="pri" type="submit">Save</button><button type="button" data-close>Cancel</button></div></form>';
    const f = dlg.querySelector('form');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (busy) return;
      busy = true;
      try {
        const v = {};
        fields.forEach(([n, , type]) => { v[n] = type === 'file' ? f.elements[n].files[0] : type === 'checkbox' ? f.elements[n].checked : f.elements[n].value.trim(); });
        const next = await onSave(v);
        picked.clear(); await load();
        if (next) next(); else dlg.close();
      } catch (e) { f.querySelector('[data-err]').textContent = e.message; } finally { busy = false; }
    });
    if (setup) setup(f);
    dlg.showModal();
  }
  const need = (v, msg) => { if (!v) throw new Error(msg); };
  const checkDate = (v, notBefore) => {
    need(v, 'Enter the date');
    if (v > W.today()) throw new Error('Date cannot be in the future');
    if (notBefore && v < notBefore) throw new Error('Date cannot be before ' + W.fmtDate(notBefore));
  };
  /* Re-reads the items so that a change made elsewhere is not overwritten. */
  async function current(ids, ok) {
    const fresh = await W.store.list();
    const out = ids.map((id) => fresh.find((r) => r.uid === id));
    if (!out.every((r) => r && ok(r))) throw new Error('An item changed elsewhere. Close and try again.');
    return out;
  }

  function seek(ids) {
    const sel = reqs.filter((r) => ids.includes(r.uid));
    if (new Set(sel.map((r) => r.department)).size > 1) return W.toast('One letter goes to one department. Filter by department and select again.', true);
    ask('Raise estimate request', `${sel.length} requisition(s), ${sel[0].department} department`,
      [['to', 'Requested to (designation / office)', 'text'], ['letterNo', 'Letter No.', 'text'], ['on', 'Requested on', 'date', W.today()]],
      async (v) => {
        need(v.to, 'Enter whom the request is addressed to'); need(v.letterNo, 'Enter the letter number'); checkDate(v.on);
        const list = await current(ids, canSeek);
        list.forEach((r) => {
          if (r.estimation) r.estimationPast.push(r.estimation);
          r.estimation = { status: 'requested', requestedOn: v.on, requestedTo: v.to, letterNo: v.letterNo, reminders: [], receivedOn: null, remarks: '' };
          W.log(r, 'Estimate requested', v.to + ', ' + v.letterNo);
        });
        await W.store.save(list);
        return () => show(P.letter(list, -1) + window.WOTO_DOCS.letterSlot(list, -1), true);
      });
  }

  function remind(ids) {
    const sel = reqs.filter((r) => ids.includes(r.uid));
    const key = (r) => [r.department, r.estimation.requestedTo, r.estimation.letterNo, r.estimation.requestedOn, r.estimation.reminders.length].join('|');
    if (new Set(sel.map(key)).size > 1) return W.toast('Select items from the same request letter with the same reminder count', true);
    const e = sel[0].estimation, n = e.reminders.length + 1, last = e.reminders.length ? e.reminders[e.reminders.length - 1].on : e.requestedOn;
    ask('Reminder-' + n, `${sel.length} requisition(s) to ${e.requestedTo}`,
      [['letterNo', 'Reminder letter No.', 'text', e.letterNo + ' / R' + n], ['on', 'Reminded on', 'date', W.today()]],
      async (v) => {
        need(v.letterNo, 'Enter the letter number'); checkDate(v.on, last);
        const list = await current(ids, (r) => open(r) && r.status !== 'withdrawn' && r.estimation.reminders.length === n - 1);
        list.forEach((r) => { r.estimation.reminders.push({ on: v.on, letterNo: v.letterNo }); W.log(r, 'Reminder-' + n, v.letterNo); });
        await W.store.save(list);
        return () => show(P.letter(list, n - 1) + window.WOTO_DOCS.letterSlot(list, n - 1), true);
      });
  }

  function estimate(r) {
    const waiting = open(r), have = r.estimate ? r.estimate.fileId : r.files.rate ? r.files.rate.id : '';
    const knownName = waiting ? '' : (r.estimate && r.estimate.docName) || (r.files.rate && r.files.rate.title) || '';
    /* the requisitioner's own rate reference can serve as the estimate document, so the same PDF is not stored twice */
    const rate = r.files.rate, canShare = !!rate && !(r.estimate && !r.estimate.sameAsRate && r.estimate.fileId === rate.id);
    const shared = canShare && (!r.estimate || !!r.estimate.sameAsRate);
    ask(waiting ? 'Record estimate received' : r.estimate ? 'Revise latest estimate' : 'Assign Estimate Number', `${r.no} · ${r.name} · ${r.quantity} ${r.unit}`,
      [['no', 'Estimate Number', 'text', r.estimate && r.estimate.no],
        ['amount', 'Amount, total for the quantity (₹)', 'number', r.estimate ? r.estimate.amount : ''],
        ['on', waiting ? 'Received on' : 'Estimate recorded on', 'date', W.today()],
        ['docName', 'Estimate name (PDF file name and Rate Ref. column in estimates)', 'text', knownName],
        ...(canShare ? [['same', 'Use the Rate reference document as the estimate document (the same PDF is not stored again)', 'checkbox', shared]] : []),
        ['file', have && !waiting ? 'Estimate document (leave empty to keep the present one)' : 'Estimate document (PDF / JPG / PNG)', 'file']],
      async (v) => {
        need(v.no, 'Enter the Estimate Number');
        need(v.docName, 'Enter the estimate name, as it should appear under Rate Ref.');
        need(Number(v.amount) > 0, 'Enter an amount more than zero');
        checkDate(v.on, waiting ? r.estimation.requestedOn : null);
        const [x] = await current([r.uid], (y) => open(y) === waiting && y.updatedAt === r.updatedAt);
        props = await W.store.listProps();
        if (!canEstimate(x)) throw new Error('This estimate is locked: the item is not open for estimation');
        const kept = x.estimate ? x.estimate.fileId : x.files.rate ? x.files.rate.id : null;
        const same = !!v.same && !!x.files.rate && !(x.estimate && !x.estimate.sameAsRate && x.estimate.fileId === x.files.rate.id);
        need(same || v.file || (!waiting && kept), 'Attach the estimate document');
        let file = null, ref = null;
        if (same) ref = x.files.rate;
        else {
          file = v.file ? await W.namedFile(v.file, v.docName) : await W.renamedFile(kept, v.docName);
          ref = { id: file.id, name: file.name, title: v.docName };
        }
        if (x.estimate) x.estimateHistory.push(x.estimate);
        x.estimate = Object.assign({ no: v.no, docName: v.docName, amount: Number(v.amount), on: v.on, fileId: ref.id, by: W.currentUser().name }, same ? { sameAsRate: true } : {});
        if (!same) x.files.rate = ref;
        if (waiting) { x.estimation.status = 'received'; x.estimation.receivedOn = v.on; }
        W.log(x, waiting ? 'Estimate received' : 'Estimate updated', v.no + ', ' + W.money(v.amount));
        const touched = [];
        if (x.proposition) {
          const p = await W.store.getProp(x.proposition.id);
          p.items = p.items.map((i) => i.uid === x.uid ? itemOf(x) : i);
          p.total = total(p.items);
          if (p.ae && p.ae.text[x.uid]) delete p.ae.text[x.uid].aeRef;
          plog(p, 'Estimate revised', x.no + ': ' + v.no);
          touched.push(p);
        }
        await W.store.save([x], file ? [file] : [], [], [], touched);
      }, (f) => {
        const box = f.elements.same, pick = f.querySelector('[data-f=file]');
        if (!box) return;
        const sync = () => { pick.hidden = box.checked; };
        box.addEventListener('change', sync); sync();
      });
  }

  function view(r) {
    const row = (k, v) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`;
    const file = (k, label) => `<dt>${label}</dt><dd>${r.files[k] ? `<button class="link" data-file="${esc(r.files[k].id)}">${esc(r.files[k].name)}</button>` : '—'}</dd>`;
    show(`<h2>${esc(r.name)}</h2><span class="st ${r.status}">${esc(W.statusText(r))}</span> <span class="mute">${esc(r.no)}</span><dl>` +
      row('Raised by', r.ownerName + ' (' + r.depot + ')') + row('Department', r.department) + row('Description', r.description) + row('Quantity', r.quantity + ' ' + r.unit) +
      row('Specification', r.specification) + row('Justification', r.justification) + row('Indicative cost', r.estCost ? W.money(r.estCost) : '') +
      `<dt>Latest estimate</dt><dd>${W.estimateLink(r)} ${r.estimate ? W.money(r.estimate.amount) : ''}</dd>` +
      row('Rate reference name', W.rateName(r)) + row('Earlier estimates', r.estimateHistory.map((e) => `${e.no}: ${W.money(e.amount)}`).join('\n')) +
      file('rate', 'Rate reference') + file('sketch', 'Sketch') + file('auth', 'Signed Authorization') +
      '</dl><b>History</b><ul>' + r.history.map((h) => `<li>${esc(W.fmtDateTime(h.at))}: <b>${esc(h.action)}</b> by ${esc(h.by)} ${h.note ? '(' + esc(h.note) + ')' : ''}</li>`).join('') + '</ul>' + W.notesBlock('req', r), true);
  }

  /* ---------- row actions ---------- */
  async function act(a, id) {
    await load();
    const r = reqs.find((x) => x.uid === id), p = props.find((x) => x.id === id);
    if (a === 'view' && r) return view(r);
    if (a === 'pview' && p) return show(P.proposal(p) + (p.status === 'Sanctioned' ? '' : window.WOTO_DOCS.slot(p, 'proposal')) + W.notesBlock('prop', p, p.status === 'Sanctioned'), true);
    if (a === 'pdocs' && p) return window.WOTO_DOCS.panel(p.id);
    if (a === 'letter' && r && r.estimation) {
      const e = r.estimation;
      const same = reqs.filter((x) => x.estimation && x.department === r.department && x.estimation.letterNo === e.letterNo && x.estimation.requestedOn === e.requestedOn);
      const links = (x) => `<button class="sm" data-letter="${x}">${x < 0 ? 'Original request' : 'Reminder-' + (x + 1)}</button>`;
      const sheet = (i) => { const list = i < 0 ? same : same.filter((x) => x.estimation.reminders[i] && x.estimation.reminders[i].letterNo === e.reminders[i].letterNo); return P.letter(list, i) + window.WOTO_DOCS.letterSlot(list, i); };
      show(`<div class="actions">${[-1].concat(e.reminders.map((_, i) => i)).map(links).join('')}</div><div id="letterBody">${sheet(-1)}</div>`, true);
      dlg.querySelectorAll('[data-letter]').forEach((b) => b.addEventListener('click', () => {
        $('letterBody').innerHTML = sheet(Number(b.dataset.letter));
      }));
      return;
    }
    if (!W.isReviewer()) return W.toast('Only a Reviewer can do this', true);
    if (a === 'ae' && p && canAbstract(p)) return window.WOTO_AE.open(p.id, load);
    if (a === 'estimate' && r && canEstimate(r)) return estimate(r);
    if (a === 'remind' && r && open(r)) return remind([id]);
    if (a === 'return' && r && r.status === 'queue') {
      return ask('Return for correction', r.no + ' · ' + r.name, [['remarks', 'Remarks to the requisitioner', 'textarea']], async (v) => {
        need(v.remarks, 'Enter remarks');
        const [x] = await current([id], (y) => y.status === 'queue');
        x.status = 'returned'; x.returned = { remarks: v.remarks, by: W.currentUser().name, at: new Date().toISOString() };
        W.log(x, 'Returned for correction', v.remarks);
        await W.store.save([x]);
      });
    }
    if (a === 'dropest' && r && open(r)) {
      return ask('Drop estimate request', r.no + ' · ' + r.name + '. The requisition itself stays as it is.', [['remarks', 'Reason', 'textarea']], async (v) => {
        need(v.remarks, 'Enter the reason');
        const [x] = await current([id], open);
        x.estimation.status = 'dropped'; x.estimation.remarks = v.remarks;
        W.log(x, 'Estimate request dropped', v.remarks);
        await W.store.save([x]);
      });
    }
    if (a === 'pedit' && p && p.status === 'Draft') {
      resetProposal(); editing = p;
      FIELDS.forEach((k) => { F[k].value = p[k]; });
      $('gadNow').textContent = p.gad ? 'Attached: ' + p.gad.name + ' (choose a file to replace)' : '';
      reqs.filter((x) => x.proposition && x.proposition.id === p.id).forEach((x) => basket.add(x.uid));
      tab = 'collation'; chip = 'all'; return render();
    }
    if ((a === 'pstatus' || a === 'pdrop') && p && !closed(p) && (a === 'pstatus' || editableProp(p))) {
      const drop = a === 'pdrop';
      const list = M.proposalStatuses.filter((s) => s !== p.status && s !== 'Draft' && !(p.status === 'Draft' && ['Sanctioned', 'Not Sanctioned'].includes(s)));
      const next = M.proposalStatuses[M.proposalStatuses.indexOf(p.status) + 1];
      ask(drop ? 'Dissolve proposal' : 'Change status', p.no + ' · ' + p.name + (drop ? '. All its requisitions return to In-Queue.' : ''),
        drop ? [['remarks', 'Reason', 'textarea']] : [['status', 'New status', 'select', next, list], ['pid', 'PID number (format ' + M.pid.example + ')', 'text'], ['on', 'Sanctioned on', 'date', W.today()], ['remarks', 'Remarks (required for Not Sanctioned). Sanctioned and Not Sanctioned are final.', 'textarea']],
        async (v) => {
          const rejected = !drop && v.status === 'Not Sanctioned';
          if (drop || rejected) need(v.remarks, 'Enter the reason');
          const x = await W.store.getProp(id);
          if (!x || x.updatedAt !== p.updatedAt) throw new Error('This proposal changed elsewhere. Close and try again.');
          if (!drop && v.status !== 'Draft' && ['name', 'description', 'location', 'planHead', 'allocation', 'workType', 'year'].some((k) => !x[k])) throw new Error('Complete the draft first (Edit, then Create Proposal)');
          x.status = drop ? 'Dropped' : v.status;
          if (x.status === 'Sanctioned') {
            x.pid = W.checkPid(v.pid, await W.store.listProps(), x.id);
            checkDate(v.on);
            x.sanctionedOn = v.on;
            x.sanctionedAt = new Date().toISOString();
          }
          plog(x, drop ? 'Dissolved' : 'Status: ' + x.status, [x.status === 'Sanctioned' ? 'PID ' + x.pid : '', v.remarks].filter(Boolean).join(', '));
          const items = (await W.store.list()).filter((y) => y.proposition && y.proposition.id === id);
          items.forEach((y) => {
            if (drop || rejected) {
              y.status = 'queue'; y.proposition = null;
              W.log(y, drop ? 'Released from proposition' : 'Not Sanctioned', x.no + ': ' + v.remarks);
              if (rejected) y.notes.push(W.makeNote(`Not Sanctioned in ${x.no}: ${v.remarks}`));
            }
            else { y.proposition.status = x.status; W.log(y, 'Proposition ' + x.no, x.status); }
          });
          if (editing && editing.id === id) resetProposal();
          await W.store.save(items, [], [], [], [x]);
        });
      if (!drop) {
        const f = dlg.querySelector('form');
        const toggle = () => ['pid', 'on'].forEach((n) => { f.elements[n].closest('label').hidden = f.elements.status.value !== 'Sanctioned'; });
        f.elements.status.addEventListener('change', toggle);
        toggle();
      }
    }
  }

  /* refresh the list after a signed copy or document is attached */
  ['woto:prop', 'woto:req'].forEach((n) => document.addEventListener(n, () => { if (!window.WOTO_AE.isOpen()) load().catch((x) => W.toast(x.message, true)); }));

  /* ---------- events ---------- */
  $('tabs').addEventListener('click', (e) => { if (e.target.dataset.tab) { tab = e.target.dataset.tab; chip = 'all'; picked.clear(); load(); } });
  $('chips').addEventListener('click', (e) => { if (e.target.dataset.chip) { chip = e.target.dataset.chip; picked.clear(); render(); } });
  ['q', 'fDept'].forEach((id) => $(id).addEventListener('input', () => { picked.clear(); render(); }));
  $('bulk').addEventListener('click', (e) => {
    if (e.target.dataset.bulk === 'seek') seek([...picked]);
    if (e.target.dataset.bulk === 'remind') remind([...picked]);
  });
  document.querySelector('main').addEventListener('click', (e) => {
    if (e.target.dataset.file) return W.openFile(e.target.dataset.file);
    if (window.WOTO_AE.isOpen()) return;
    const b = e.target.closest('[data-act]'), row = e.target.closest('tr[data-open]');
    if (b) act(b.dataset.act, b.dataset.id).catch((x) => W.toast(x.message, true));
    else if (row) act('pview', row.dataset.open).catch((x) => W.toast(x.message, true));
  });
  $('rows').addEventListener('change', (e) => {
    const id = e.target.dataset.pick;
    if (!id) return;
    const sel = tab === 'collation' ? basket : picked;
    if (e.target.checked) sel.add(id); else sel.delete(id);
    render();
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); saveProposal(true); });
  $('draftBtn').addEventListener('click', () => saveProposal(false));
  $('clearBtn').addEventListener('click', () => { resetProposal(); render(); });
  dlg.addEventListener('click', async (e) => {
    if (e.target.dataset.addnote) {
      const kind = e.target.dataset.addnote, id = e.target.dataset.id;
      try {
        await W.addNote(kind, id, e.target.previousElementSibling.value);
        await act(kind === 'req' ? 'view' : 'pview', id);
      } catch (x) { W.toast(x.message, true); }
      return;
    }
    if (e.target.hasAttribute('data-close')) dlg.close();
    if (e.target.hasAttribute('data-print')) printIt().catch((x) => W.toast(x.message, true));
    if (e.target.dataset.file) W.openFile(e.target.dataset.file);
  });

  /* a letter asks for its letterhead first; the proposal summary prints as it is */
  async function printIt() {
    const el = dlg.querySelector('.letter'), LH = window.WOTO_LH;
    const pick = el && LH ? await LH.choose({ space: W.M.authLetter && W.M.authLetter.headerSpaceMM }) : undefined;
    if (pick === null) return;
    if (pick) { LH.apply(el, pick); await LH.ready(el); }
    if (LH) LH.armPrint(!!(pick && !pick.none));
    window.print();
  }

  W.header('Proposition', () => { resetProposal(); picked.clear(); load(); });
  load().catch((e) => W.toast('Storage unavailable: ' + e.message, true));
})();
