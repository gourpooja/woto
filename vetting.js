/* DE vetting: sending the Detailed Estimate, what changed during vetting, and recording the vetted GD Form. */
window.WOTO_VET = (function () {
  'use strict';
  const W = window.WOTO, D = window.WOTO_DE, esc = W.esc;
  let box = null;
  const dmy = (s) => s.split('-').reverse().join('-');

  function ask(heading, note, body, onSave) {
    if (!box) { box = document.createElement('dialog'); box.id = 'vetbox'; document.body.appendChild(box); }
    box.innerHTML = `<form novalidate><h2>${heading}</h2><p class="mute">${note}</p><div class="grid">${body}</div><p class="over" data-err></p><div class="actions"><button class="pri" type="submit">Save</button><button type="button" data-x>Cancel</button></div></form>`;
    const f = box.querySelector('form');
    let busy = false;
    f.querySelector('[data-x]').addEventListener('click', () => box.close());
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      try { await onSave(f.elements); box.close(); } catch (x) { f.querySelector('[data-err]').textContent = x.message; } finally { busy = false; }
    });
    box.showModal();
  }
  const date = (label) => `<label class="f c4"><span>${label}</span><input type="date" name="on" max="${W.today()}" value="${W.today()}"></label>`;
  const checkDate = (v, from) => {
    if (!v || v > W.today()) throw new Error('Enter a date that is not in the future');
    if (from && v < from) throw new Error('The date cannot be before ' + dmy(from));
  };

  function send(id, after) {
    ask('Send Detailed Estimate for vetting', 'The DE as saved now is kept as "sent". It can still be changed while under vetting.',
      date('Sent on') + '<label class="f c4"><span>Letter / reference No.</span><input name="ref" maxlength="150"></label>',
      async (f) => {
        checkDate(f.on.value);
        const ref = f.ref.value.trim();
        if (!ref) throw new Error('Enter the letter or reference number');
        await window.WOTO_DOCS.change(id, 'DE sent for vetting', ref, (p) => {
          if (!p.de) throw new Error('Save the Detailed Estimate first');
          if (p.vet && p.vet.sentOn) throw new Error('Already sent for vetting');
          p.vet = { sentOn: f.on.value, ref, sent: JSON.parse(JSON.stringify(p.de)) };
        });
        W.toast('Detailed Estimate is under vetting');
        await after();
      });
  }

  async function record(id, after) {
    const p = await W.store.getProp(id);
    if (!p || !p.vet || p.vet.vettedOn) return;
    const have = p.signed && p.signed.gd && p.signed.gd.at > p.de.savedAt;
    ask('Record GD Form vetting', `Vetted cost: <b>${W.money(p.de.totals.de)}</b> (DE as last saved; sent at ${W.money(p.vet.sent.totals.de)}). If Finance changed any item or rate, change the DE and save it first. After this, the DE is locked and the work is ready for execution.`,
      date('Vetted by Sr.DFM on') + '<label class="f c4"><span>Sr.DFM remarks</span><textarea name="remarks" rows="4" maxlength="700"></textarea></label>' +
      `<label class="f c4"><span>Signed and vetted GD Form${have ? ' (already attached; choose a file only to replace it)' : ''}</span><input type="file" name="file" data-mb="signed" accept=".pdf,.jpg,.jpeg,.png"></label>`,
      async (f) => {
        checkDate(f.on.value, p.vet.sentOn);
        const remarks = f.remarks.value.trim(), file = f.file.files[0];
        if (!remarks) throw new Error('Enter the remarks of Sr.DFM');
        if (!file && !have) throw new Error('Attach the signed GD Form');
        const rec = file ? window.WOTO_DOCS.record(file) : null;
        const done = await window.WOTO_DOCS.change(id, 'GD Form vetted: ready for execution', W.money(p.de.totals.de), (x, at) => {
          if (x.updatedAt !== p.updatedAt) throw new Error('This proposal changed elsewhere. Close and try again.');
          if (!x.gd || x.gd.cost !== x.de.totals.de) throw new Error('Save the GD Form again: it must show the present DE amount');
          x.vet.vettedOn = f.on.value; x.vet.dfmRemarks = remarks; x.vet.cost = x.de.totals.de; x.vet.by = W.currentUser().name;
          if (rec) {
            x.signed = x.signed || {};
            const old = x.signed.gd;
            x.signed.gd = { id: rec.id, name: rec.name, at, by: W.currentUser().name, older: old ? (old.older || []).concat({ id: old.id, name: old.name, at: old.at }) : [] };
          }
        }, rec ? [rec] : []);
        const reqs = (await W.store.list()).filter((r) => r.proposition && r.proposition.id === id);
        reqs.forEach((r) => W.log(r, 'Ready for execution', done.no + ': GD Form vetted'));
        await W.store.save(reqs);
        W.toast(done.no + ' is ready for execution');
        await after();
      });
  }

  /* sent: the saved DE as sent; now: the present detailed lines and total */
  function changes(sent, now, total) {
    const before = sent.items.concat(D.extraItems(sent.extras));
    const ids = [...new Set(before.concat(now).map((x) => x.uid))];
    const rows = ids.map((id) => {
      const a = before.find((x) => x.uid === id), b = now.find((x) => x.uid === id), what = [];
      if (!b) what.push('Dropped');
      else if (!a) what.push('Added');
      else {
        const qa = a.quantity !== undefined ? a.quantity : parseFloat(a.qty), qb = b.quantity;
        if (qb < qa) what.push('Quantity reduced'); if (qb > qa) what.push('Quantity increased');
        const ra = qa ? a.amount / qa : a.amount, rb = qb ? b.amount / qb : b.amount;
        if (Math.abs(ra - rb) >= 0.005) what.push(rb < ra ? 'Rate lowered' : 'Rate raised');
      }
      if (!what.length) return '';
      const show = (x) => x ? `${W.money(x.amount)}<div class="mute">${esc(x.qty)}</div>` : '—';
      return `<tr><td><b>${esc((b || a).desc)}</b></td><td><span class="tag">${what.join('</span> <span class="tag">')}</span></td><td class="num">${show(a)}</td><td class="num">${show(b)}</td></tr>`;
    }).join('');
    const diff = total - sent.totals.de;
    return (rows ? `<div class="tw"><table><thead><tr><th>Item</th><th>Change</th><th class="num">As sent</th><th class="num">Now</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="mute">No item, quantity or rate has changed.</p>') +
      `<p><b>Estimate cost as sent ${W.money(sent.totals.de)} → now ${W.money(total)}</b> (${diff > 0 ? '+' : ''}${W.money(diff)})</p>`;
  }

  return { send, record, changes };
})();
