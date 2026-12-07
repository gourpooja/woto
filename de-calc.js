/* Detailed Estimate arithmetic and default texts (no screen code here). */
window.WOTO_DE = (function () {
  'use strict';
  const M = window.WOTO_MASTERS;
  const dmy = (iso) => iso ? iso.slice(0, 10).split('-').reverse().join('.') : '';

  /* "Others" holds extra costs: they are added to the estimate cost as they are, without contingency or charges. */
  const PLAIN = 'Others';
  function defaultCharges(dept) {
    const c = dept === PLAIN ? { contingency: 0, lines: [] } : M.de.charges[dept] || { contingency: 1, lines: [] };
    return { contAE: c.contingency, contDE: c.contingency, lines: c.lines.map((l) => ({ name: l.name, basis: l.basis || 'sub', ae: l.rate, de: l.rate })) };
  }
  const label = (line, side) => line.basis === 'prev' ? line.name : `${line.name} @ ${line[side]}%`;
  const reference = (no, on) => `As per Estimate No. ${no}` + (on ? `, Dated: ${dmy(on)}` : '');

  /* Extra costs typed directly into an estimate (no requisition behind them). */
  const extraItems = (list) => (list || []).map((x) => ({ uid: x.id, no: 'Extra cost', dept: PLAIN, extra: true, amount: Number(x.amount) || 0, quantity: Number(x.qty) || 0, desc: x.desc || '', qty: [x.qty, x.unit].filter(Boolean).join(' '), ref: x.ref || '', fileId: '', docName: '' }));

  /* Abstract Estimate lines: the figures frozen at sanction. */
  function aeItems(p, reqs) {
    return p.items.map((x) => {
      const r = reqs.find((y) => y.uid === x.uid);
      const old = r && [r.estimate].concat(r.estimateHistory).find((e) => e && e.no === x.estNo && e.fileId === x.fileId);
      const docName = x.refName || (old && old.docName) || '';
      return { uid: x.uid, no: x.no, dept: x.department, amount: Number(x.amount), quantity: Number(x.quantity) || 0, desc: x.name, qty: `${x.quantity} ${x.unit}`, ref: docName || reference(x.estNo, x.estOn || (old && old.on)), fileId: x.fileId, docName };
    }).concat(extraItems(p.ae && p.ae.extras));
  }
  /* Detailed Estimate lines: the latest estimates of the chosen requisitions, in Abstract order, additions last. */
  function deItems(p, chosen) {
    const at = (r) => { const i = p.items.findIndex((x) => x.uid === r.uid); return i < 0 ? 1e6 : i; };
    return chosen.slice().sort((a, b) => at(a) - at(b) || a.no.localeCompare(b.no))
      .map((r) => ({ uid: r.uid, no: r.no, dept: r.department, amount: Number(r.estimate.amount), quantity: Number(r.quantity) || 0, desc: r.name, qty: `${r.quantity} ${r.unit}`, ref: r.estimate.docName || reference(r.estimate.no, r.estimate.on), fileId: r.estimate.fileId, docName: r.estimate.docName || '' }));
  }
  /* Applies the user's own wording (kept separately for Abstract and Detailed). */
  const worded = (items, side, text) => items.map((x) => {
    const t = text[x.uid] || {};
    return { ...x, desc: t[side + 'Desc'] || x.desc, qty: t[side + 'Qty'] || x.qty, ref: t[side + 'Ref'] || x.ref };
  });

  function department(items, c, side) {
    const total = items.reduce((s, x) => s + x.amount, 0);
    const cont = total * c[side === 'ae' ? 'contAE' : 'contDE'] / 100;
    const sub = total + cont;
    let prev = 0;
    const lines = c.lines.map((l) => { prev = (l.basis === 'prev' ? prev : sub) * l[side] / 100; return prev; });
    return { total, cont, sub, lines, grand: sub + lines.reduce((s, v) => s + v, 0) };
  }

  /* How much of a line's change is change of scope; the rest is cost escalation.
     Added or dropped item: all scope. Same item: the change in quantity, valued at the Abstract unit rate, is scope. */
  function scopeDelta(a, d) {
    if (!a) return d.amount;
    if (!d) return -a.amount;
    return a.quantity > 0 && d.quantity > 0 ? a.amount * (d.quantity / a.quantity) - a.amount : 0;
  }

  /* One block per department present on either side; "Others" comes last. */
  function compute(ae, de, charges, text) {
    const present = new Set(ae.concat(de).map((x) => x.dept));
    const known = M.de.order.concat(M.departments.filter((d) => !M.de.order.includes(d)));
    const order = known.filter((d) => present.has(d)).concat([...present].filter((d) => !known.includes(d)))
      .sort((a, b) => (a === PLAIN) - (b === PLAIN));
    const A = worded(ae, 'ae', text), D = worded(de, 'de', text);
    const blocks = order.map((dept) => {
      const plain = dept === PLAIN;
      const c = plain ? defaultCharges(dept) : charges[dept] || defaultCharges(dept);
      const a = A.filter((x) => x.dept === dept), d = D.filter((x) => x.dept === dept);
      const ids = [...new Set(a.concat(d).map((x) => x.uid))];
      const rows = ids.map((id) => {
        const x = a.find((y) => y.uid === id), y = d.find((z) => z.uid === id);
        const auto = !y ? (D.length ? 'Dropped from Detailed Estimate' : '') : !x ? (A.length ? 'Added in Detailed Estimate' : '') : '';
        const scope = scopeDelta(x, y);
        return { uid: id, ae: x, de: y, auto, remark: (text[id] && text[id].remark) || auto, scope, escalation: (y ? y.amount : 0) - (x ? x.amount : 0) - scope };
      });
      const va = department(a, c, 'ae'), vd = department(d, c, 'de');
      /* loading of contingency and charges, at the Abstract rates (Detailed rates for a department new in the DE) */
      const side = a.length ? 'ae' : 'de';
      const factor = department([{ amount: 100 }], c, side).grand / 100;
      const scope = factor * rows.reduce((s, x) => s + x.scope, 0);
      const escalation = factor * rows.reduce((s, x) => s + x.escalation, 0);
      return { dept, plain, charges: c, rows, aeItems: a, deItems: d, ae: va, de: vd, side, factor, scope, escalation };
    });
    const sum = (pick) => blocks.reduce((t, b) => t + pick(b), 0);
    const m = { blocks, ae: sum((b) => b.ae.grand), de: sum((b) => b.de.grand) };
    const scope = sum((b) => b.scope), escalation = sum((b) => b.escalation);
    m.variation = { total: m.de - m.ae, scope, escalation, rates: m.de - m.ae - scope - escalation };
    return m;
  }

  /* A charge appears in a document only if it has a rate there. */
  const used = (l, side) => Number(l[side]) !== 0;
  const inMemo = (l) => used(l, 'ae') || used(l, 'de');
  const rates = (x, y) => x === y ? `${x}%` : `${x}% / ${y}%`;

  /* Rows of the Memorandum of Difference, used alike by the screen, the Excel sheet and the PDF.
     Remarks of non-item rows are kept in text under their key. */
  function memo(model, text) {
    const out = [];
    let no = 0;
    const note = (key) => (text[key] && text[key].remark) || '';
    const push = (kind, b, desc, a, d, o = {}) => {
      const key = o.key || `row:${b ? b.dept : 'all'}:${kind}`;
      out.push({ kind, dept: b && b.dept, no: kind === 'head' || kind === 'estimate' ? '' : ++no, desc, a, d, diff: !!o.diff, key, auto: o.auto || '', remark: o.auto !== undefined ? o.remark : note(key), i: o.i, uid: o.uid });
    };
    model.blocks.forEach((b) => {
      const c = b.charges;
      push('head', b, b.plain ? 'Others (extra costs)' : b.dept + ' Estimate', '', '');
      b.rows.forEach((x) => push('item', b, (x.de || x.ae).desc, x.ae ? x.ae.amount : 0, x.de ? x.de.amount : 0, { diff: true, key: x.uid, auto: x.auto, remark: x.remark, uid: x.uid }));
      if (!b.plain) {
        push('total', b, `Total ${b.dept} Estimate`, b.ae.total, b.de.total, { diff: true });
        push('cont', b, `Contingency @ ${rates(c.contAE, c.contDE)}`, b.ae.cont, b.de.cont);
        push('sub', b, 'Sub Total', b.ae.sub, b.de.sub);
        c.lines.forEach((l, i) => { if (inMemo(l)) push('line', b, l.basis === 'prev' ? l.name : `${l.name} @ ${rates(l.ae, l.de)}`, b.ae.lines[i], b.de.lines[i], { key: `row:${b.dept}:line:${l.name}`, i }); });
      }
      push('grand', b, b.plain ? 'Total of Others' : `Grand Total of ${b.dept} Estimate`, b.ae.grand, b.de.grand, { diff: true });
    });
    push('estimate', null, 'Estimate Cost', model.ae, model.de, { diff: true });
    return out;
  }

  /* The four or five lines under "SUMMARY" in the Memorandum. */
  function variation(model) {
    const v = model.variation, pct = (x) => model.ae ? x / model.ae : 0;
    const list = [
      ['total', 'Total variation from Abstract to Detailed Estimate', v.total],
      ['escalation', 'Variation due to cost escalation (change in rates)', v.escalation],
      ['scope', 'Variation due to change in scope of work (items / quantities)', v.scope]
    ];
    if (Math.abs(v.rates) >= 0.005) list.push(['rates', 'Variation due to change in contingency / charge percentages', v.rates]);
    return list.map(([key, text, value]) => ({ key, text, value, pct: pct(value) }));
  }

  /* Estimates to be bundled as "Rate References": in printed order, each named estimate once. */
  function references(model, side) {
    const seen = new Set(), out = [];
    model.blocks.forEach((b) => (side === 'ae' ? b.aeItems : b.deItems).forEach((x) => {
      if (x.extra) return;
      const keys = [x.docName ? 'n:' + x.docName.replace(/\s+/g, ' ').trim().toLowerCase() : '', x.fileId ? 'f:' + x.fileId : ''].filter(Boolean);
      if (keys.some((k) => seen.has(k))) return;
      keys.forEach((k) => seen.add(k));
      out.push({ no: x.no, desc: x.desc, fileId: x.fileId, name: x.docName || x.ref });
    }));
    return out;
  }

  return { PLAIN, defaultCharges, label, aeItems, deItems, extraItems, compute, memo, variation, references, used, dmy };
})();
