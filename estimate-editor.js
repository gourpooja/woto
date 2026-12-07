/* Line wording and contingency/charge editors, shared by the Abstract and Detailed Estimate screens. */
window.WOTO_EDIT = (function () {
  'use strict';
  const W = window.WOTO, D = window.WOTO_DE, esc = W.esc;

  /* sides: [['ae', 'Abstract Estimate'], ...]; raw: automatic lines for each side */
  function lines(model, raw, text, sides) {
    const box = (uid, key, label, auto) => `<label class="f"><span>${label}</span><input data-text="${esc(uid)}" data-key="${key}" maxlength="400" value="${esc((text[uid] || {})[key] || auto)}" data-auto="${esc(auto)}"></label>`;
    return model.blocks.map((b) => ({ dept: b.dept, rows: b.rows.filter((x) => !(x.de || x.ae).extra) })).filter((b) => b.rows.length).map((b) => `<h3>${esc(b.dept)}</h3>` + b.rows.map((x) => {
      const part = ([side, title]) => {
        const o = raw[side].find((y) => y.uid === x.uid);
        return o ? `<div class="mute"><b>${title}</b> · ${W.money(o.amount)}</div><div class="grid">${box(x.uid, side + 'Desc', 'Description', o.desc)}${box(x.uid, side + 'Qty', 'Qty', o.qty)}${box(x.uid, side + 'Ref', 'Rate Ref.', o.ref)}</div>` : '';
      };
      const first = x.de || x.ae;
      return `<div class="items"><h4>${esc(first.no)} · ${esc(first.desc)}</h4>${sides.map(part).join('')}</div>`;
    }).join('')).join('');
  }

  /* cols: [['ae', 'contAE', 'Abstract %'], ...] */
  function charges(model, cols) {
    return model.blocks.filter((b) => !b.plain).map((b) => {
      const c = b.charges, d = esc(b.dept);
      const missing = c.lines.some((l) => /D&G/i.test(l.name) && cols.some((x) => !Number(l[x[0]])));
      const num = (attrs, v) => `<input type="number" step="any" ${attrs} value="${esc(v)}">`;
      return `<h3>${d}</h3>${missing ? '<div class="warn">The D&amp;G rate for this department is 0. Enter it if it applies.</div>' : ''}<div class="tw"><table class="charges"><thead><tr><th>Charge</th><th>Applied on</th>${cols.map((x) => `<th>${x[2]}</th>`).join('')}<th></th></tr></thead><tbody>
        <tr><td>Contingency</td><td class="mute">Estimate total</td>${cols.map((x) => `<td>${num(`data-cont="${x[1]}" data-dept="${d}" aria-label="Contingency"`, c[x[1]])}</td>`).join('')}<td></td></tr>` +
        c.lines.map((l, i) => `<tr><td><input class="nm" data-line="${i}" data-dept="${d}" data-key="name" maxlength="200" value="${esc(l.name)}" aria-label="Charge name"></td><td><select data-line="${i}" data-dept="${d}" data-key="basis" aria-label="Applied on"><option value="sub" ${l.basis === 'sub' ? 'selected' : ''}>Sub Total</option><option value="prev" ${l.basis === 'prev' ? 'selected' : ''}>Charge above</option></select></td>${cols.map((x) => `<td>${num(`data-line="${i}" data-dept="${d}" data-key="${x[0]}" aria-label="Rate"`, l[x[0]])}</td>`).join('')}<td><button type="button" class="sm danger" data-remove="${i}" data-dept="${d}">Remove</button></td></tr>`).join('') +
        `</tbody></table></div><button type="button" class="sm" data-addline="${d}">+ Add charge</button>`;
    }).join('') + '<p class="mute">Total + Contingency = Sub Total; the charges are applied on the Sub Total. A charge at 0% is left out of the documents. A negative % gives a deduction. "Others" costs are added as they are.</p>';
  }

  /* Extra costs under "Others". get() returns the live list. */
  function extras(el, get, typed, rebuilt) {
    const draw = () => {
      const list = get();
      const cell = (i, k, v, label, type) => `<input ${type === 'number' ? 'type="number" step="any" min="0"' : 'maxlength="200"'} data-x="${i}" data-k="${k}" value="${esc(v)}" aria-label="${label}">`;
      el.innerHTML = (list.length ? `<div class="tw"><table class="extras"><thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total amount (₹)</th><th>Rate Ref.</th><th></th></tr></thead><tbody>${list.map((x, i) => `<tr><td>${cell(i, 'desc', x.desc, 'Description')}</td><td>${cell(i, 'qty', x.qty, 'Quantity', 'number')}</td><td>${cell(i, 'unit', x.unit, 'Unit')}</td><td>${cell(i, 'amount', x.amount, 'Amount', 'number')}</td><td>${cell(i, 'ref', x.ref, 'Rate reference')}</td><td><button type="button" class="sm danger" data-xdel="${i}">Remove</button></td></tr>`).join('')}</tbody></table></div>` : '') +
        '<button type="button" class="sm" data-xadd>+ Add extra cost</button>';
    };
    el.oninput = (e) => {
      const t = e.target.dataset;
      if (t.x === undefined) return;
      get()[t.x][t.k] = e.target.value;
      typed();
    };
    el.onclick = (e) => {
      const t = e.target;
      if (t.hasAttribute('data-xadd')) get().push({ id: W.uid('x'), desc: '', qty: 1, unit: 'LS', amount: '', ref: '' });
      else if (t.dataset.xdel !== undefined) get().splice(Number(t.dataset.xdel), 1);
      else return;
      draw(); rebuilt();
    };
    draw();
  }
  const checkExtras = (list) => { if (list.some((x) => !String(x.desc).trim() || !(Number(x.amount) > 0))) throw new Error('Each extra cost needs a description and an amount'); };

  /* get() returns the live state { text, charges }; typed() after typing; rebuilt() after rows change */
  function bind(linesEl, chargesEl, get, typed, rebuilt) {
    linesEl.addEventListener('input', (e) => {
      const { text: id, key, auto } = e.target.dataset, v = e.target.value.trim(), text = get().text;
      if (!id) return;
      text[id] = text[id] || {};
      if (!v || v === auto) delete text[id][key]; else text[id][key] = v;
      typed();
    });
    linesEl.addEventListener('change', (e) => { if (!e.target.value.trim()) e.target.value = e.target.dataset.auto || ''; });
    chargesEl.addEventListener('input', (e) => {
      const t = e.target.dataset, c = get().charges[t.dept];
      if (!c) return;
      if (t.cont) c[t.cont] = Number(e.target.value) || 0;
      else if (t.line !== undefined) c.lines[t.line][t.key] = ['ae', 'de'].includes(t.key) ? Number(e.target.value) || 0 : e.target.value;
      typed();
    });
    chargesEl.addEventListener('click', (e) => {
      const t = e.target.dataset;
      if (t.addline) get().charges[t.addline].lines.push({ name: 'New charge', basis: 'sub', ae: 0, de: 0 });
      else if (t.remove !== undefined) get().charges[t.dept].lines.splice(Number(t.remove), 1);
      else return;
      rebuilt();
    });
  }
  const ensure = (store, items) => items.forEach((x) => { if (!store[x.dept]) store[x.dept] = D.defaultCharges(x.dept); });
  return { lines, charges, bind, ensure, extras, checkExtras };
})();
