/* Printable estimate letters and proposal summary. Edit wording here. */
window.WOTO_PRINT = (function () {
  'use strict';
  const W = window.WOTO, esc = W.esc;
  const d = (s) => s ? W.fmtDate(s) : '—';

  /* reminderIndex: -1 for the original request, 0.. for a reminder */
  function letter(items, reminderIndex) {
    const e = items[0].estimation, rem = reminderIndex >= 0 ? e.reminders[reminderIndex] : null;
    const dept = items[0].department;
    return `<div class="letter"><div data-lhslot><p style="text-align:center"><b>${esc(W.M.letter.office)}</b></p></div>
      <p>No: ${esc(rem ? rem.letterNo : e.letterNo)}<span style="float:right">Date: ${d(rem ? rem.on : e.requestedOn)}</span></p>
      <p>To,<br>${esc(e.requestedTo)}<br>${esc(dept)} Department</p>
      <p><b>Sub:</b> ${rem ? 'Reminder-' + (reminderIndex + 1) + ': ' : ''}Request for estimate for new works requisition(s).</p>
      ${rem ? `<p><b>Ref:</b> This office letter No. ${esc(e.letterNo)} dated ${d(e.requestedOn)}${reminderIndex > 0 ? ' and earlier reminder(s) dated ' + e.reminders.slice(0, reminderIndex).map((x) => d(x.on)).join(', ') : ''}.</p>
      <p>The estimate sought under the above reference is still awaited. It is requested to arrange it early.</p>`
      : '<p>It is requested to furnish the estimate for the following requisition(s) to enable processing of the proposal.</p>'}
      <table><thead><tr><th>SN</th><th>Requisition No</th><th>Name and specification</th><th>Depot</th><th>Qty</th></tr></thead><tbody>
      ${items.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.no)}</td><td><b>${esc(r.name)}</b><br>${esc(r.specification)}</td><td>${esc(r.depot)}</td><td>${esc(r.quantity)} ${esc(r.unit)}</td></tr>`).join('')}
      </tbody></table><div class="sign">${esc((W.currentUser() && W.SET.signPreset(W.currentUser().id, 'est')) || W.M.letter.signatory)}</div></div>`;
  }

  function deptTable(items) {
    const m = new Map();
    items.forEach((x) => { const v = m.get(x.department) || { n: 0, sum: 0 }; v.n += 1; v.sum += Number(x.amount); m.set(x.department, v); });
    const total = items.reduce((s, x) => s + Number(x.amount), 0);
    return '<table><thead><tr><th>Department</th><th class="num">Items</th><th class="num">Cost</th></tr></thead><tbody>' +
      [...m].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v.n}</td><td class="num">${W.money(v.sum)}</td></tr>`).join('') +
      `<tr><td><b>Total</b></td><td class="num"><b>${items.length}</b></td><td class="num"><b>${W.money(total)}</b></td></tr></tbody></table>`;
  }

  function inclusions(items) {
    return '<table><thead><tr><th>SN</th><th>Requisition</th><th>Department</th><th>Depot</th><th class="num">Qty</th><th>Estimate No</th><th class="num">Amount</th></tr></thead><tbody>' +
      items.map((x, i) => `<tr><td>${i + 1}</td><td><b>${esc(x.name)}</b><div class="mute">${esc(x.no)}</div></td><td>${esc(x.department)}</td><td>${esc(x.depot)}</td><td class="num">${esc(x.quantity)} ${esc(x.unit)}</td><td><button type="button" class="link" data-file="${esc(x.fileId)}">${esc(x.estNo)}</button></td><td class="num">${W.money(x.amount)}</td></tr>`).join('') +
      '</tbody></table>';
  }

  function proposal(p) {
    const row = (k, v) => `<dt>${k}</dt><dd>${esc(v || '—')}</dd>`;
    return `<h2>${esc(p.name || '(unnamed draft)')}</h2><div class="mute">${esc(p.no)} · ${esc(p.status)}</div><dl>` +
      (p.status === 'Sanctioned' ? row('PID', p.pid) + row('Sanctioned on', d(p.sanctionedOn || p.sanctionedAt)) : '') +
      row('Description', p.description) + row('Location', p.location) + row('Plan Head', p.planHead) + row('Allocation', p.allocation) +
      row('Work Type', p.workType) + row('Year', p.year) + row('Total cost', W.money(p.total)) + `<dt>GAD</dt><dd>${p.gad ? `<button type="button" class="sm" data-file="${esc(p.gad.id)}">${esc(p.gad.name)}</button>` : '—'}</dd>` +
      `</dl><h3>Department-wise cost</h3>${deptTable(p.items)}<h3>List of inclusions</h3>${inclusions(p.items)}` +
      '<h3>History</h3><ul>' + p.history.map((h) => `<li>${esc(W.fmtDateTime(h.at))}: <b>${esc(h.action)}</b> by ${esc(h.by)} ${h.note ? '(' + esc(h.note) + ')' : ''}</li>`).join('') + '</ul>';
  }

  return { letter, deptTable, inclusions, proposal };
})();
