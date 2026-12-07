(function () {
  'use strict';
  const W = window.WOTO, M = W.M, L = M.limits, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const form = $('form'), F = form.elements;
  const FILES = { rate: 'Rate reference', sketch: 'Sketch', auth: 'Signed Authorization' };
  const FIELDS = ['department', 'name', 'description', 'quantity', 'unit', 'estCost', 'specification', 'justification'];
  const OPTIONAL = ['name', 'estCost'];
  const LABEL = { department: 'Department', description: 'Description', quantity: 'Quantity', unit: 'Unit', specification: 'Specification', justification: 'Justification', estCost: 'Estimated cost' };
  const EDITABLE = ['draft', 'withdrawn', 'returned'];
  const MATERIAL = ['department', 'name', 'quantity', 'unit', 'specification'];
  const picked = new Set();
  const T = window.WOTO_TRACK;
  let props = [], all = [], tab = 'mine', chip = 'all', editing = null, shown = [], busy = false;

  const opts = (list, first) => `<option value="">${first}</option>` + list.map((x) => `<option>${esc(x)}</option>`).join('');
  F.department.innerHTML = opts(M.departments.filter((d) => !M.hiddenDepartments.includes(d)), 'Select…');
  F.unit.innerHTML = opts(M.units, 'Select…');
  $('fDept').innerHTML = opts(M.departments, 'All departments');
  F.name.maxLength = L.name; F.description.maxLength = L.description;
  form.querySelectorAll('[data-lim]').forEach((el) => { el.textContent = L[el.dataset.lim]; });

  async function load() {
    [all, props] = await Promise.all([W.store.list(), W.store.listProps()]);
    const depots = [...new Set(M.depots.concat(all.map((r) => r.depot)))];
    const keep = $('fDepot').value;
    $('fDepot').innerHTML = opts(depots, 'All depots');
    $('fDepot').value = keep;
    render();
  }

  function show(t) {
    if (t !== tab) picked.clear();
    tab = t;
    const u = W.currentUser();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('noUser').hidden = !!u || t === 'all';
    $('listPane').hidden = t === 'form' || (!u && t === 'mine');
    form.hidden = t !== 'form' || !u;
    render();
  }

  /* ---------- list ---------- */
  function render() {
    const u = W.currentUser(), mine = tab === 'mine';
    const base = all.filter((r) => mine ? u && r.ownerId === u.id : r.status !== 'draft' || (u && r.ownerId === u.id));
    const keys = ['all'].concat(Object.keys(W.STATUS));
    $('chips').innerHTML = keys.map((k) => `<button class="sm ${chip === k ? 'on' : ''}" data-chip="${k}">${k === 'all' ? 'All' : W.STATUS[k]} (${base.filter((r) => k === 'all' || r.status === k).length})</button>`).join('');
    const q = $('q').value.trim().toLowerCase(), d = $('fDepot').value, b = $('fDept').value;
    $('fDepot').hidden = mine;
    shown = base.filter((r) => (chip === 'all' || r.status === chip) && (mine || !d || r.depot === d) && (!b || r.department === b) &&
      (!q || [r.no, r.name, r.description].join(' ').toLowerCase().includes(q)))
      .sort((x, y) => mine ? (x.priority || 1e9) - (y.priority || 1e9) || y.updatedAt.localeCompare(x.updatedAt) : W.ageDays(y) - W.ageDays(x));
    const liveCount = u ? all.filter((r) => r.ownerId === u.id && W.LIVE.includes(r.status)).length : 0;
    $('hint').textContent = mine ? 'Priority 1 is highest. Type a new number or use the arrows; the other items shift automatically.' : 'Requests of all users, oldest first. You can edit only your own, from My Requisitions.';
    kpis(base, mine);
    $('rows').innerHTML = shown.map((r) => {
      const own = mine && W.LIVE.includes(r.status);
      const pr = own
        ? `<div class="pr"><span class="mute">Priority</span><input type="number" min="1" max="${liveCount}" value="${r.priority}" data-pri="${r.uid}" aria-label="Priority of ${esc(r.name)}"><button class="sm" data-act="up" data-id="${r.uid}" ${r.priority === 1 ? 'disabled' : ''} aria-label="Raise priority">▲</button><button class="sm" data-act="down" data-id="${r.uid}" ${r.priority === liveCount ? 'disabled' : ''} aria-label="Lower priority">▼</button></div>`
        : (W.LIVE.includes(r.status) && r.priority ? `<span class="mute">Priority <b>${r.priority}</b></span>` : '');
      const btn = (a, t, c) => `<button class="sm ${c || ''}" data-act="${a}" data-id="${r.uid}">${t}</button>`;
      let acts = btn('view', 'View details');
      if (mine) {
        if (r.status === 'draft') acts += btn('edit', 'Edit', 'pri') + btn('delete', 'Delete', 'danger');
        if (r.status === 'queue') acts += btn('withdraw', 'Withdraw', 'danger');
        if (r.status === 'returned') acts += btn('edit', 'Correct & Resubmit', 'pri') + btn('withdraw', 'Withdraw', 'danger');
        if (r.status === 'withdrawn') acts += btn('edit', 'Edit & Resubmit', 'pri');
      }
      const days = W.ageDays(r), cls = !['queue', 'returned'].includes(r.status) ? '' : days >= M.ageing.redDays ? 'red' : days >= M.ageing.amberDays ? 'amber' : '';
      const p = r.proposition && props.find((x) => x.id === r.proposition.id);
      const fact = (k, v, extra) => `<div><span>${k}</span><b>${v}</b>${extra || ''}</div>`;
      const cost = r.estimate ? fact('Estimate', W.money(r.estimate.amount), `<small>${W.estimateLink(r)}</small>`) : fact('Estimated cost', r.estCost ? W.money(r.estCost) : '—', r.estCost ? '<small>indicative</small>' : '');
      return `<article class="req-card s-${r.status}${picked.has(r.uid) ? ' sel' : ''}">
        <div class="head">${u ? `<input type="checkbox" data-pick="${r.uid}" ${picked.has(r.uid) ? 'checked' : ''} aria-label="Select ${esc(r.no)}">` : ''}
          <div class="title"><h3>${esc(r.name || '(no name)')}</h3><div class="mute">${esc(r.no)}${r.revision > 1 ? ' · Rev ' + r.revision : ''} · ${esc(r.department || '—')}</div></div>
          ${pr}<span class="st ${r.status}">${esc(p && p.status === 'Sanctioned' ? T.statusOf(p) : W.statusText(r))}</span></div>
        ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
        <div class="facts">${fact('Quantity', esc(r.quantity || '—') + ' ' + esc(r.unit))}${cost}${fact('Raised by', esc(r.ownerName), `<small>${esc(r.depot)}</small>`)}${fact('Age', `<span class="age ${cls}">${days} day${days === 1 ? '' : 's'}</span>`)}</div>
        ${r.status === 'returned' && r.returned ? `<div class="warn">Returned by ${esc(r.returned.by)}: ${esc(r.returned.remarks)}</div>` : ''}
        <div class="lane"><span class="lane-name">Requisition</span>${T.requisition(r)}</div>
        <div class="lane${p ? '' : ' idle'}"><span class="lane-name">${p ? `Proposal <button class="link" data-act="prop" data-id="${r.uid}">${esc(p.no)} · ${esc(p.name)}</button><em>${esc(T.statusOf(p))}</em>` : 'Proposal: not yet included'}</span>${p ? T.proposal(p) : T.none()}</div>
        ${W.noteLine(r)}
        <div class="actions foot">${acts}</div></article>`;
    }).join('') || '<div class="card mute">No requisitions here yet.</div>';
    /* only rows that are visible stay selected */
    [...picked].forEach((id) => { if (!u || !shown.some((r) => r.uid === id)) picked.delete(id); });
    $('allBox').checked = shown.length > 0 && shown.every((r) => picked.has(r.uid));
    $('allBox').disabled = !u || !shown.length;
    $('dupBtn').disabled = !picked.size;
    $('dupBtn').textContent = `Duplicate (${picked.size})`;
    const forLetter = shown.filter((r) => picked.has(r.uid));
    const okLetter = mine && forLetter.length > 0 && forLetter.every((r) => EDITABLE.includes(r.status));
    $('letterBtn').hidden = !mine;
    $('letterBtn').disabled = !okLetter;
    $('letterBtn').textContent = `Authorisation Letter (${picked.size})`;
    $('letterBtn').title = okLetter ? '' : 'Tick your draft requisitions (returned or withdrawn ones also qualify)';
  }

  function kpis(base, mine) {
    const propOf = (r) => r.proposition && props.find((p) => p.id === r.proposition.id);
    const ready = (r) => { const p = propOf(r); return !!p && p.status === 'Sanctioned' && T.stage(p) === 'ready'; };
    const sanctioned = (r) => { const p = propOf(r); return !!p && p.status === 'Sanctioned' && !ready(r); };
    const value = (list) => W.money(list.reduce((s, r) => s + Number(r.estimate ? r.estimate.amount : r.estCost || 0), 0));
    const tiles = [
      ['all', mine ? 'My requisitions' : 'All requisitions', () => true],
      ['draft', 'Drafts', (r) => r.status === 'draft'],
      ['queue', 'In-Queue', (r) => r.status === 'queue'],
      ['returned', 'Returned', (r) => r.status === 'returned'],
      ['propositioned', 'In proposals', (r) => r.status === 'propositioned' && !sanctioned(r) && !ready(r)],
      ['sanctioned', 'Sanctioned', sanctioned],
      ['ready', 'Ready to execute', ready]
    ];
    $('kpis').innerHTML = tiles.map(([k, label, test]) => {
      const list = base.filter(test), click = k !== 'sanctioned' && k !== 'ready';
      return `<${click ? 'button type="button" data-chip="' + k + '"' : 'div'} class="kpi k-${k}${chip === k && k !== 'all' ? ' on' : ''}"><span>${label}</span><b>${list.length}</b><small>${value(list)}</small></${click ? 'button' : 'div'}>`;
    }).join('');
  }

  /* ---------- form ---------- */
  function openForm(rec) {
    editing = rec || null;
    form.reset();
    /* drop the options added for an earlier record, then keep this record's own value selectable */
    form.querySelectorAll('option[data-kept]').forEach((o) => o.remove());
    ['department', 'unit'].forEach((k) => {
      const v = rec && rec[k];
      if (!v || [...F[k].options].some((o) => o.value === v)) return;
      const o = new Option(v, v); o.dataset.kept = '1'; F[k].add(o);
    });
    FIELDS.forEach((k) => { F[k].value = rec ? rec[k] : ''; });
    $('formTitle').textContent = !rec ? 'New Requisition' : (rec.status === 'draft' ? 'Edit draft ' : 'Revise ') + rec.no;
    const re = rec && rec.status !== 'draft';
    $('submitBtn').textContent = re ? 'Resubmit' : 'Save & Submit';
    $('draftBtn').textContent = re ? 'Save changes (do not resubmit)' : 'Save as Draft';
    $('estShow').innerHTML = rec && rec.estimate ? W.estimateLink(rec) + ' · ' + W.money(rec.estimate.amount) : 'Not yet assigned';
    $('retNote').hidden = !(rec && rec.status === 'returned' && rec.returned);
    $('retNote').textContent = rec && rec.returned ? `Returned by ${rec.returned.by}: ${rec.returned.remarks}` : '';
    form.querySelectorAll('[data-cur]').forEach((el) => {
      const f = rec && rec.files[el.dataset.cur];
      el.textContent = f ? 'Attached: ' + f.name + ' (choose a file to replace)' : '';
    });
    form.querySelectorAll('.err').forEach((e) => e.classList.remove('err'));
    /* an estimate document is named by the Reviewer, so the owner cannot rename it */
    const byReviewer = !!(rec && rec.estimate && rec.files.rate && rec.files.rate.id === rec.estimate.fileId && rec.estimate.docName && !rec.estimate.sameAsRate);
    F.rateName.value = rec ? (rec.files.rate && rec.files.rate.title) || rec.rateName || '' : '';
    F.rateName.readOnly = byReviewer;
    form.querySelector('[data-rn]').textContent = byReviewer ? 'Name given by the Reviewer with the estimate. Choose a new file to change it.' : 'Saved as the PDF file name and shown as the rate reference.';
    counts(); dupCheck(); show('form');
  }
  function counts() {
    const set = (k, n, max, unit) => {
      const el = form.querySelector(`[data-for="${k}"]`);
      el.textContent = `${n} / ${max} ${unit}`; el.classList.toggle('over', n > max);
    };
    set('name', F.name.value.length, L.name, 'characters');
    set('description', F.description.value.length, L.description, 'characters');
    set('specification', W.words(F.specification.value), L.specWords, 'words');
    set('justification', W.words(F.justification.value), L.justWords, 'words');
  }
  function dupCheck() {
    const tokens = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{3,}/g) || []);
    const t = tokens(F.name.value);
    const hits = t.size ? all.filter((r) => W.LIVE.includes(r.status) && (!editing || r.uid !== editing.uid)).filter((r) => {
      const o = tokens(r.name), common = [...t].filter((x) => o.has(x)).length;
      return common / Math.max(t.size, o.size) >= 0.6;
    }).slice(0, 3) : [];
    $('dup').hidden = !hits.length;
    $('dup').textContent = 'Possible similar requests: ' + hits.map((r) => `${r.no} "${r.name}" (${r.depot})`).join('; ');
  }

  async function save(submit) {
    const u = W.currentUser();
    if (!u || busy) return;
    const old = editing ? await W.store.get(editing.uid) : null;
    if (editing && (!old || old.ownerId !== u.id || !EDITABLE.includes(old.status))) {
      return W.toast('This item changed elsewhere or belongs to another user. Reopen it from the list.', true);
    }
    const now = new Date().toISOString();
    const r = old || { uid: W.uid('req'), no: '', notes: [], ownerId: u.id, ownerName: u.name, depot: u.depot, status: 'draft', revision: 1, priority: null, proposition: null, files: {}, history: [], createdAt: now, firstSubmittedAt: null, submitted: null, estimate: null, estimateHistory: [], estimation: null, estimationPast: [], returned: null };
    FIELDS.forEach((k) => { r[k] = F[k].value.trim(); });
    r.justification = r.justification.replace(/\s*\n+\s*/g, ' ');

    const bad = [], newFiles = [], chosen = {};
    const typedName = F.rateName.value.trim();
    if (F.estCost.validity.badInput || (r.estCost && !(Number(r.estCost) >= 0))) bad.push(['estCost', 'Estimated cost must be a number']);
    for (const k of Object.keys(FILES)) {
      const f = F[k].files[0];
      if (!f) continue;
      if (!W.ALLOWED.includes(f.type)) bad.push([k, FILES[k] + ' must be PDF, JPG or PNG']);
      else if (f.size > L.fileMB * 1048576) bad.push([k, FILES[k] + ' is larger than ' + L.fileMB + ' MB']);
      else chosen[k] = f;
    }
    const hasRate = !!(chosen.rate || r.files.rate);
    if (!r.name) bad.push(['name', 'Name is required']);
    if (r.name.length > L.name) bad.push(['name', 'Name is too long']);
    if (r.description.length > L.description) bad.push(['description', 'Description is too long']);
    if (W.words(r.specification) > L.specWords) bad.push(['specification', 'Specification exceeds ' + L.specWords + ' words']);
    if (W.words(r.justification) > L.justWords) bad.push(['justification', 'Justification exceeds ' + L.justWords + ' words']);
    if (r.quantity && !(Number(r.quantity) > 0)) bad.push(['quantity', 'Quantity must be more than zero']);
    if (submit) {
      FIELDS.forEach((k) => { if (!r[k] && !OPTIONAL.includes(k)) bad.push([k, LABEL[k] + ' is required']); });
      if (!r.files.auth && !chosen.auth) bad.push(['auth', 'Signed Authorization is required']);
      else if (M.freshAuthOnChange && !chosen.auth && r.submitted && r.files.auth && r.submitted.auth === r.files.auth.id && MATERIAL.some((k) => r.submitted[k] !== r[k])) {
        bad.push(['auth', 'Department, name, quantity, unit or specification changed: attach a fresh Signed Authorization']);
      }
    }
    form.querySelectorAll('.err').forEach((e) => e.classList.remove('err'));
    if (bad.length) {
      bad.forEach((b) => F[b[0]].classList.add('err'));
      F[bad[0][0]].focus();
      return W.toast(bad[0][1] + (bad.length > 1 ? ` (and ${bad.length - 1} more)` : ''), true);
    }

    busy = true;
    try {
      for (const k of Object.keys(chosen)) {
        const id = W.uid('file');
        if (k === 'rate') {
          const title = (!F.rateName.readOnly && typedName) || W.baseName(chosen[k].name);
          const rec = await W.namedFile(chosen[k], title);
          newFiles.push(rec); r.files.rate = { id: rec.id, name: rec.name, title }; r.rateName = title;
        } else {
          const f = chosen[k];
          newFiles.push({ id, name: f.name, type: f.type, size: f.size, blob: f });
          r.files[k] = { id, name: f.name };
        }
      }
      if (!chosen.rate && !F.rateName.readOnly) {
        r.rateName = typedName;
        const cur = r.files.rate;
        if (hasRate && typedName && cur.title !== typedName) {
          const rec = await W.renamedFile(cur.id, typedName);
          newFiles.push(rec); r.files.rate = { id: cur.id, name: rec.name, title: typedName };
        }
      }
      if (!r.no) r.no = await W.nextNo('R', r.createdAt);
    } catch (e) { busy = false; return W.toast(e.message, true); }
    if (F.note.value.trim()) r.notes.push(W.makeNote(F.note.value.trim()));
    let changed = [];
    if (submit) {
      const again = old && old.status !== 'draft';
      const diff = r.submitted ? FIELDS.filter((k) => r.submitted[k] !== r[k]) : [];
      if (again) r.revision += 1;
      /* An estimate no longer holds if what was estimated has changed. */
      const stale = r.submitted && (MATERIAL.some((k) => r.submitted[k] !== r[k]) || (r.estimate && r.files.rate && r.files.rate.id !== r.estimate.fileId));
      if (stale && (r.estimate || r.estimation)) {
        if (r.estimate) {
          r.estimateHistory.push(r.estimate);
          if (r.files.rate && r.files.rate.id === r.estimate.fileId && !r.estimate.sameAsRate) delete r.files.rate;
        }
        if (r.estimation) r.estimationPast.push(r.estimation);
        r.estimate = null; r.estimation = null;
        W.log(r, 'Earlier estimate set aside', 'Requisition changed');
      }
      if (!old || old.status !== 'returned') r.priority = null;
      r.status = 'queue';
      r.returned = null;
      r.firstSubmittedAt = r.firstSubmittedAt || now;
      r.submitted = { auth: r.files.auth.id };
      FIELDS.forEach((k) => { r.submitted[k] = r[k]; });
      W.log(r, again ? 'Resubmitted' : 'Submitted', diff.length ? 'Changed: ' + diff.join(', ') : '');
      changed = W.sequence(all.filter((x) => x.uid !== r.uid).concat(r), u.id).filter((x) => x.uid !== r.uid);
    } else {
      W.log(r, old ? 'Edited' : 'Draft created');
    }
    try {
      await W.store.save(changed.concat(r), newFiles);
      W.toast(submit ? `${r.no} is In-Queue at priority ${r.priority}` : `${r.no} saved`);
      editing = null; chip = 'all'; show('mine'); await load();
    } catch (e) {
      W.toast('Could not save: ' + (e ? e.message : 'storage error'), true);
    } finally { busy = false; }
  }

  /* ---------- actions ---------- */
  async function act(a, id) {
    const u = W.currentUser(), r = await W.store.get(id);
    if (!r) return load();
    if (a === 'view') return view(r);
    if (a === 'prop' && r.proposition) {
      const p = await W.store.getProp(r.proposition.id);
      if (!p) return;
      $('view').innerHTML = '<div class="lane">' + T.proposal(p) + '</div>' + window.WOTO_PRINT.proposal(p) + '<div class="actions"><button data-print class="pri">Print</button><button data-close>Close</button></div>';
      return $('view').showModal();
    }
    if (!u || r.ownerId !== u.id) return W.toast('Only the owner can change this request', true);
    all = await W.store.list();
    const cur = all.find((x) => x.uid === id);
    if (a === 'up' || a === 'down') await W.store.save(W.sequence(all, u.id, id, cur.priority + (a === 'up' ? -1 : 1)));
    if (a === 'edit' && EDITABLE.includes(cur.status)) return openForm(cur);
    if (a === 'delete' && cur.status === 'draft' && confirm(`Delete draft "${cur.name}"?`)) {
      /* a document that another requisition (for example the same signed letter) still uses is kept */
      const used = new Set(all.filter((x) => x.uid !== id).flatMap((x) => Object.values(x.files).map((f) => f.id)));
      await W.store.save([], [], [id], Object.values(cur.files).map((f) => f.id).filter((f) => !used.has(f)));
    }
    if (a === 'withdraw' && ['queue', 'returned'].includes(cur.status)) {
      const why = (prompt('Reason for withdrawal') || '').trim();
      if (!why) return W.toast('Not withdrawn: a reason is needed', true);
      cur.status = 'withdrawn'; cur.priority = null; cur.returned = null; W.log(cur, 'Withdrawn', why);
      await W.store.save([cur].concat(W.sequence(all, u.id)));
    }
    await load();
  }

  /* Copies the details (not the attachments) into new drafts under the current user. */
  async function duplicate() {
    const u = W.currentUser();
    if (!u || busy || !picked.size) return;
    busy = true;
    const made = [];
    try {
      const list = (await W.store.list()).filter((r) => picked.has(r.uid) && (r.status !== 'draft' || r.ownerId === u.id))
        .sort((a, b) => a.no.localeCompare(b.no));
      for (const src of list) {
        const now = new Date().toISOString();
        const c = { uid: W.uid('req'), no: await W.nextNo('R', now), ownerId: u.id, ownerName: u.name, depot: u.depot, status: 'draft', revision: 1, priority: null, proposition: null, files: {}, history: [], notes: [], createdAt: now, firstSubmittedAt: null, submitted: null, estimate: null, estimateHistory: [], estimation: null, estimationPast: [], returned: null };
        FIELDS.forEach((k) => { c[k] = src[k]; });
        c.rateName = (src.files.rate && src.files.rate.title) || src.rateName || '';
        c.notes.push(W.makeNote('Clone-' + src.no, { cloneOf: src.uid }));
        W.log(c, 'Draft created', 'Clone-' + src.no);
        await W.store.save([c]);
        made.push(c.no);
      }
      if (made.length) W.toast(`Created draft(s) ${made.join(', ')}. Attach the Signed Authorization and submit.`);
      picked.clear(); chip = 'draft'; show('mine');
    } catch (e) {
      W.toast(e.message, true);
    } finally { busy = false; await load(); }
  }

  function view(r) {
    const row = (k, v) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`;
    $('view').innerHTML = `<h2>${esc(r.name)}</h2><span class="st ${r.status}">${esc(W.statusText(r))}</span> <span class="mute">${esc(r.no)} · Rev ${esc(r.revision)}</span><div class="lane">${T.requisition(r)}</div><dl>` +
      row('Raised by', r.ownerName + ' (' + r.depot + ')') + row('Department', r.department) + row('Description', r.description) + row('Quantity', r.quantity + ' ' + r.unit) +
      row('Estimated cost (indicative)', r.estCost ? W.money(r.estCost) : '') + `<dt>Estimate Number</dt><dd>${W.estimateLink(r)}${r.estimate ? ' · ' + W.money(r.estimate.amount) : ''}</dd>` + row('Rate reference name', W.rateName(r)) + row('Estimation', W.estimationText(r.estimation)) + row('Review remarks', r.returned && r.returned.remarks) +
      row('Specification', r.specification) + row('Justification', r.justification) + row('Priority', r.priority) + row('First submitted', W.fmtDate(r.firstSubmittedAt)) + row('Age', W.ageDays(r) + ' days') +
      Object.keys(FILES).map((k) => `<dt>${FILES[k]}</dt><dd>${r.files[k] ? `<button class="sm" data-file="${esc(r.files[k].id)}">${esc(r.files[k].name)}</button>` : '—'}</dd>`).join('') +
      '</dl><b>History</b><ul>' + r.history.map((h) => `<li>${esc(W.fmtDateTime(h.at))}: <b>${esc(h.action)}</b> by ${esc(h.by)} ${h.note ? '(' + esc(h.note) + ')' : ''}</li>`).join('') +
      '</ul>' + W.notesBlock('req', r) + '<div class="actions"><button data-print class="pri">Print</button><button data-close>Close</button></div>';
    if (!$('view').open) $('view').showModal();
  }

  function csv() {
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const head = ['Req No', 'Depot', 'Raised By', 'Priority', 'Department', 'Name', 'Description', 'Quantity', 'Unit', 'Estimated Cost', 'Estimate No', 'Estimate Amount', 'Specification', 'Justification', 'Status', 'Age (days)', 'First Submitted', 'Notes', 'Rate Reference'];
    const rows = shown.map((r) => [r.no, r.depot, r.ownerName, r.priority, r.department, r.name, r.description, r.quantity, r.unit, r.estCost, r.estimate && r.estimate.no, r.estimate && r.estimate.amount, r.specification, r.justification, W.statusText(r), W.ageDays(r), W.fmtDate(r.firstSubmittedAt), r.notes.map((n) => n.text).join(' | '), W.rateName(r)]);
    W.download('WOTO_requisitions.csv', '\ufeff' + [head].concat(rows).map((x) => x.map(cell).join(',')).join('\r\n'), 'text/csv');
  }

  /* ---------- events ---------- */
  $('tabs').addEventListener('click', (e) => {
    const t = e.target.dataset.tab;
    if (!t) return;
    chip = 'all';
    if (t === 'form') openForm(null); else show(t);
  });
  ['chips', 'kpis'].forEach((id) => $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-chip]'); if (b) { chip = b.dataset.chip; render(); } }));
  ['q', 'fDepot', 'fDept'].forEach((id) => $(id).addEventListener('input', render));
  $('csv').addEventListener('click', csv);
  $('rows').addEventListener('click', (e) => {
    if (e.target.dataset.file) return W.openFile(e.target.dataset.file);
    const b = e.target.closest('[data-act]');
    if (b) act(b.dataset.act, b.dataset.id).catch((x) => W.toast(x.message, true));
  });
  $('dupBtn').addEventListener('click', duplicate);
  $('letterBtn').addEventListener('click', () => window.WOTO_AUTH.open([...picked], EDITABLE, load).catch((x) => W.toast(x.message, true)));
  $('allBox').addEventListener('change', (e) => { shown.forEach((r) => e.target.checked ? picked.add(r.uid) : picked.delete(r.uid)); render(); });
  $('rows').addEventListener('change', async (e) => {
    const pick = e.target.dataset.pick;
    if (pick) { if (e.target.checked) picked.add(pick); else picked.delete(pick); return render(); }
    const id = e.target.dataset.pri, u = W.currentUser();
    if (!id || !u) return;
    const n = parseInt(e.target.value, 10);
    all = await W.store.list();
    if (n > 0) await W.store.save(W.sequence(all, u.id, id, n));
    await load();
  });
  form.addEventListener('input', (e) => { counts(); if (e.target.name === 'name') dupCheck(); });
  $('estShow').addEventListener('click', (e) => { if (e.target.dataset.file) W.openFile(e.target.dataset.file); });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(true); });
  $('draftBtn').addEventListener('click', () => save(false));
  $('cancelBtn').addEventListener('click', () => { editing = null; show('mine'); });
  $('view').addEventListener('click', async (e) => {
    if (e.target.hasAttribute('data-close')) $('view').close();
    if (e.target.hasAttribute('data-print')) window.print();
    if (e.target.dataset.file) await W.openFile(e.target.dataset.file);
    if (e.target.dataset.addnote) {
      try {
        const r = await W.addNote('req', e.target.dataset.id, e.target.previousElementSibling.value);
        view(r); await load();
      } catch (x) { W.toast(x.message, true); }
    }
  });

  W.header('Requisition', () => { editing = null; picked.clear(); chip = 'all'; show('mine'); });
  show('mine');
  load().catch((e) => W.toast('Storage unavailable: ' + e.message, true));
})();
