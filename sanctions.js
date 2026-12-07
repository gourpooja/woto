/* Sanctions module: list of sanctioned proposals, their summary, and entry to DE preparation. */
(function () {
  'use strict';
  const W = window.WOTO, P = window.WOTO_PRINT, D = window.WOTO_DE, UI = window.WOTO_DEUI, esc = W.esc;
  const $ = (id) => document.getElementById(id);
  const dlg = $('dlg');
  let props = [], reqs = [];

  async function load() {
    const [all, r] = await Promise.all([W.store.listProps(), W.store.list()]);
    props = all.filter((p) => p.status === 'Sanctioned'); reqs = r;
    render();
  }
  const abstractTotal = (p) => D.compute(D.aeItems(p, reqs), [], (p.de && p.de.charges) || (p.ae && p.ae.charges) || {}, {}).ae;
  function render() {
    const q = $('q').value.trim().toLowerCase(), rv = W.isReviewer(), T = window.WOTO_TRACK;
    const list = props.slice().sort((a, b) => String(a.sanctionedOn || a.sanctionedAt).localeCompare(String(b.sanctionedOn || b.sanctionedAt)) || a.no.localeCompare(b.no))
      .filter((p) => !q || [p.pid, p.no, p.name, p.location].join(' ').toLowerCase().includes(q));
    const count = (s) => props.filter((p) => T.stage(p) === s).length;
    $('kpis').innerHTML = Object.entries(T.STAGE).map(([k, label]) => `<div class="kpi k-${k}"><span>${label}</span><b>${count(k)}</b></div>`).join('');
    $('rows').innerHTML = list.map((p, i) => {
      const btn = (a, t, c) => `<button class="sm ${c || ''}" data-act="${a}" data-id="${esc(p.id)}">${t}</button>`;
      const s = T.stage(p);
      const de = p.de ? `${W.money(p.de.totals.de)}<div class="mute">${s === 'ready' ? 'Vetted ' + W.fmtDate(p.vet.vettedOn) : 'Saved ' + W.fmtDate(p.de.savedAt)}</div>` : '<span class="mute">Not prepared</span>';
      let acts = btn('view', 'Summary') + btn('docs', 'Documents');
      if (rv && !p.pid) acts += btn('pid', 'Add PID', 'pri');
      else if (rv) {
        if (s !== 'ready') acts += btn('de', s === 'sanctioned' ? 'Prepare DE' : s === 'vetting' ? 'Vet / change DE' : 'Edit DE', 'pri');
        if (p.de) acts += btn('gd', 'GD Form');
        if (s === 'de') acts += btn('send', 'Send for vetting', 'pri');
        if (s === 'vetting') acts += btn('vetted', 'Record GD vetting', 'go');
      }
      return `<tr><td>${i + 1}</td><td><b>${p.pid ? esc(p.pid) : '<span class="over">Not recorded</span>'}</b><div class="mute">${W.fmtDate(p.sanctionedOn || p.sanctionedAt)}</div></td><td><button class="link" data-act="view" data-id="${esc(p.id)}">${esc(p.name)}</button><div class="mute">${esc(p.no)} · ${esc(p.location)} · ${(p.de ? p.de.items : p.items).length} item(s)</div><span class="st stage-${s}">${T.STAGE[s]}</span>${W.noteLine(p)}</td><td>${esc(p.allocation)}<div class="mute">${esc(p.planHead)}<br>${esc(p.year)}</div></td><td class="num">${W.money(p.de ? p.de.totals.ae : abstractTotal(p))}</td><td class="num">${de}</td><td><div class="actions">${acts}</div></td></tr><tr class="trackrow"><td colspan="7">${T.proposal(p)}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="mute">No sanctioned proposals yet. Mark a proposal "Sanctioned" with its PID in Proposition.</td></tr>';
  }
  function view(id) {
    const p = props.find((x) => x.id === id);
    if (!p) return;
    dlg.innerHTML = P.proposal(p) + window.WOTO_DOCS.slot(p, 'proposal') + W.notesBlock('prop', p) + '<div class="actions"><button class="pri" data-print>Print</button><button data-close>Close</button></div>';
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }
  /* For proposals sanctioned before the PID became compulsory. */
  async function addPid(id) {
    const pid = (prompt('PID number, format ' + W.M.pid.example) || '').trim();
    if (!pid) return;
    const p = await W.store.getProp(id);
    p.pid = W.checkPid(pid, await W.store.listProps(), id);
    p.updatedAt = new Date().toISOString();
    p.history.push({ at: p.updatedAt, by: W.currentUser().name, action: 'PID set', note: pid });
    await W.store.save([], [], [], [], [p]);
    await load();
  }
  function reqView(id) {
    const r = UI.reqs().find((x) => x.uid === id);
    if (!r) return;
    const row = (k, v) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`;
    dlg.innerHTML = `<h2>${esc(r.name)}</h2><div class="mute">${esc(r.no)} · ${esc(W.statusText(r))}</div><dl>` + row('Raised by', r.ownerName + ' (' + r.depot + ')') + row('Department', r.department) + row('Description', r.description) + row('Quantity', r.quantity + ' ' + r.unit) + row('Specification', r.specification) + row('Justification', r.justification) +
      `<dt>Latest estimate</dt><dd>${W.estimateLink(r)} ${r.estimate ? W.money(r.estimate.amount) : ''}</dd>` + row('Rate reference name', W.rateName(r)) + row('Earlier estimates', r.estimateHistory.map((e) => `${e.no}: ${W.money(e.amount)}`).join('\n')) + '</dl>' + W.notesBlock('req', r, true) + '<div class="actions"><button data-close>Close</button></div>';
    dlg.showModal();
  }

  $('q').addEventListener('input', render);
  document.querySelector('main').addEventListener('click', async (e) => {
    const t = e.target;
    if (t.dataset.file) return W.openFile(t.dataset.file);
    const { act, id } = t.dataset;
    if (!act) return;
    try {
      if (UI.isOpen()) { if (act === 'view') reqView(id); return; }
      if (act === 'view') view(id);
      if (act === 'de') await UI.open(id, load);
      if (act === 'docs') await window.WOTO_DOCS.panel(id);
      if (act === 'gd') await window.WOTO_GD.open(id, load);
      if (act === 'send') window.WOTO_VET.send(id, load);
      if (act === 'vetted') await window.WOTO_VET.record(id, load);
      if (act === 'pid' && W.isReviewer()) await addPid(id);
    } catch (x) { W.toast(x.message, true); }
  });
  dlg.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.hasAttribute('data-close')) dlg.close();
    if (t.hasAttribute('data-print')) window.print();
    if (t.dataset.file) W.openFile(t.dataset.file);
    if (t.dataset.addnote) {
      try { await W.addNote('prop', t.dataset.id, t.previousElementSibling.value); await load(); view(t.dataset.id); }
      catch (x) { W.toast(x.message, true); }
    }
  });
  document.addEventListener('woto:prop', () => { if (!UI.isOpen()) load().catch((x) => W.toast(x.message, true)); });
  W.header('Sanctions');
  load().catch((e) => W.toast('Storage unavailable: ' + e.message, true));
})();
