(function () {
  'use strict';
  const W = window.WOTO, $ = (id) => document.getElementById(id);
  async function render() {
    const all = await W.store.list();
    const n = (s) => all.filter((r) => r.status === s).length;
    const u = W.currentUser();
    const mine = u ? all.filter((r) => r.ownerId === u.id).length : 0;
    const props = await W.store.listProps();
    const open = props.filter((p) => !['Dropped', 'Sanctioned', 'Not Sanctioned'].includes(p.status));
    const done = props.filter((p) => p.status === 'Sanctioned');
    const sum = (list) => W.money(list.reduce((s, p) => s + p.total, 0));
    const seeking = all.filter((r) => r.estimation && r.estimation.status === 'requested' && r.status !== 'withdrawn').length;
    $('tiles').innerHTML =
      `<a class="card tile" href="requisition.html"><h2>Requisition</h2><div class="big">${n('queue')}</div><div>In-Queue</div><div class="mute">${n('propositioned')} propositioned · ${mine} under your name</div></a>` +
      `<a class="card tile" href="proposition.html"><h2>Proposition</h2><div class="big">${open.length}</div><div>Proposals in progress</div><div class="mute">${seeking} estimate(s) awaited · ${sum(open)} proposed</div></a>` +
      `<a class="card tile" href="sanctions.html"><h2>Sanctions</h2><div class="big">${done.length}</div><div>Sanctioned proposals</div><div class="mute">${done.filter((p) => p.vet && p.vet.vettedOn).length} ready for execution · ${sum(done)} proposed cost</div></a>` +
      `<a class="card tile" href="settings.html"><h2>Settings</h2><div class="big">⚙</div><div>Profile and signatories</div><div class="mute">${W.isReviewer() ? 'Departments, charges, lists, documents, rules and users' : 'Your name, designation, depot and signing levels'}</div></a>`;
  }
  $('exp').addEventListener('click', () => W.exportJSON().catch((e) => W.toast(e.message, true)));
  $('imp').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const got = await W.importJSON(await f.text());
      W.toast(got.records + ' record(s) added or updated' + (got.settings ? ', ' + got.settings + ' setting(s) taken in' : ''));
      await render();
      if (got.settings) setTimeout(() => location.reload(), 1500);
    }
    catch (err) { W.toast('Import failed: ' + err.message, true); }
    e.target.value = '';
  });
  if (window.WOTO_REMOTE) {
    $('dataNote').textContent = 'Data is in the shared database; documents are in Google Drive. Export makes a copy on this PC. Import (reviewer) brings in a file from another WOTO.';
    $('imp').closest('label').hidden = !W.isReviewer();
  }
  W.header('Hub', render);
  render().catch((e) => W.toast('Storage unavailable: ' + e.message, true));
})();
