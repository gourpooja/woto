/* Where a requisition and a proposal stand, drawn as dotted progress tracks. */
window.WOTO_TRACK = (function () {
  'use strict';
  const W = window.WOTO, esc = W.esc;
  const day = (s) => s ? W.fmtDate(s) : '';

  /* Stage of a sanctioned proposal. */
  const stage = (p) => p.vet && p.vet.vettedOn ? 'ready' : p.vet && p.vet.sentOn ? 'vetting' : p.de ? 'de' : 'sanctioned';
  const STAGE = { sanctioned: 'Sanctioned', de: 'DE prepared', vetting: 'Under DE vetting', ready: 'Ready for execution' };
  const statusOf = (p) => p.status === 'Sanctioned' ? STAGE[stage(p)] : p.status;

  /* steps: [{label, sub}], at: index of the present step, kind: 'now' | 'bad' | 'all' */
  function draw(steps, at, kind) {
    return '<ol class="track">' + steps.map((s, i) => {
      const state = kind === 'all' || i < at ? 'done' : i === at ? (kind === 'bad' ? 'bad' : kind === 'off' ? 'todo' : 'now') : 'todo';
      const mark = state === 'done' ? '✓' : state === 'bad' ? '!' : i + 1;
      return `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}><i>${mark}</i><b>${esc(s.label)}</b><small>${esc(s.sub || '')}</small></li>`;
    }).join('') + '</ol>';
  }

  function requisition(r) {
    const e = r.estimation, seeking = e && e.status === 'requested';
    const steps = [
      { label: 'Draft', sub: day(r.createdAt) },
      { label: r.status === 'returned' ? 'Returned' : r.status === 'withdrawn' ? 'Withdrawn' : 'Submitted', sub: day(r.firstSubmittedAt) },
      { label: 'Estimate', sub: r.estimate ? day(r.estimate.on) : seeking ? W.estimationText(e).split(',')[0] : r.status === 'queue' ? 'Awaited' : '' },
      { label: 'In proposal', sub: r.proposition ? r.proposition.no : r.status === 'queue' && r.estimate ? 'Awaiting collation' : '' }
    ];
    if (r.status === 'draft') return draw(steps, 0, 'now');
    if (r.status === 'returned' || r.status === 'withdrawn') return draw(steps, 1, 'bad');
    if (r.status === 'propositioned') return draw(steps, 3, 'all');
    return draw(steps, r.estimate ? 3 : 2, 'now');
  }

  /* the stages between Created and Sanctioned come from Settings */
  const SHORT = { 'Under Admin Approval': 'Admin approval', 'Under Finance Concurrence': 'Finance concurrence', 'Awaiting Sanction': 'Awaiting sanction' };
  const between = () => W.M.proposalStatuses.filter((s) => !['Draft', 'Created', 'Sanctioned', 'Not Sanctioned'].includes(s));
  function proposal(p) {
    const when = (action) => { const h = (p.history || []).filter((x) => x.action === action).pop(); return h ? day(h.at) : ''; };
    const v = p.vet || {};
    const mid = between(), at = mid.length + 1;      /* position of "Sanctioned" */
    const steps = [{ label: p.status === 'Draft' ? 'Draft' : 'Created', sub: when('Proposal created') || day(p.createdAt) }]
      .concat(mid.map((s) => ({ label: SHORT[s] || s, sub: when('Status: ' + s) })), [
        { label: 'Sanctioned', sub: p.status === 'Sanctioned' ? day(p.sanctionedOn || p.sanctionedAt) : '' },
        { label: 'DE prepared', sub: p.de ? day(p.de.savedAt) : '' },
        { label: 'DE vetting', sub: day(v.sentOn) },
        { label: 'Ready to execute', sub: day(v.vettedOn) }
      ]);
    if (p.status === 'Not Sanctioned' || p.status === 'Dropped') { steps[at].label = p.status; return draw(steps.slice(0, at + 1), at, 'bad'); }
    if (p.status === 'Draft') return draw(steps, 0, 'now');
    if (p.status !== 'Sanctioned') return draw(steps, mid.indexOf(p.status) + 1, 'now');
    const s = stage(p);
    return s === 'ready' ? draw(steps, at + 3, 'all') : draw(steps, at + { sanctioned: 0, de: 1, vetting: 2 }[s], 'now');
  }
  /* shown while a requisition is not in any proposal */
  const none = () => draw(['Proposal', 'Approvals', 'Sanction', 'DE and vetting', 'Execution'].map((label) => ({ label })), 0, 'off');

  return { stage, STAGE, statusOf, requisition, proposal, none };
})();
