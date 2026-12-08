/* Writes the Abstract Estimate, Detailed Estimate and Memorandum of Difference workbook,
   following the divisional sample layout. All totals are live Excel formulas. */
window.WOTO_EXCEL = (function () {
  'use strict';
  const D = window.WOTO_DE;
  const FONT = 'Book Antiqua';
  const BLUE = 'FFDBE5F1', PINK = 'FFF2DBDB';
  const thin = { style: 'thin' }, BOX = { top: thin, left: thin, bottom: thin, right: thin };
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const f = (formula, result) => ({ formula, result });
  const sumOf = (col, a, b, result) => a > b ? 0 : f(`SUM(${col}${a}:${col}${b})`, result);

  function put(ws, ref, value, o = {}) {
    const c = ws.getCell(ref);
    c.value = value;
    c.font = { name: FONT, size: o.size || 11, bold: !!o.bold };
    c.alignment = { vertical: o.v || 'middle', horizontal: o.h, wrapText: o.wrap !== false };
    if (o.box) c.border = BOX;
    if (o.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
    if (o.fmt) c.numFmt = o.fmt;
    return c;
  }
  /* Excel does not size rows for wrapped text in generated files, so estimate it. */
  function fit(ws, row, pairs) {
    const lines = Math.max(1, ...pairs.map(([text, width]) => String(text || '').split('\n').reduce((n, s) => n + Math.max(1, Math.ceil(s.length / (width * 0.92))), 0)));
    ws.getRow(row).height = Math.max(17, lines * 16);
  }
  function page(ws, orientation, widths) {
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.pageSetup = { paperSize: 9, orientation, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  }

  /* Signatories below the table. Signatory 1 is the right-most (or top-most) one.
     "line": all on one row. "steps": each lower and further left, as in the divisional sample. */
  function footer(ws, n, signs, at, style) {
    const list = window.WOTO_SIGN.placed(signs);
    const block = (row, slot, text, h) => {
      const [a, b] = slot;
      if (a !== b) ws.mergeCells(`${a}${row}:${b}${row}`);
      put(ws, a + row, text, { ...style, h, v: 'top' });
      const lines = String(text).split('\n').reduce((s, t) => s + Math.max(1, Math.ceil(t.length / (at.width[a] * 0.9))), 0);
      ws.getRow(row).height = Math.max(ws.getRow(row).height || 0, lines * 17);
    };
    if (signs.layout === 'line') {
      list.forEach((x) => block(n + 5, at[x.pos], x.text, x.pos === 'left' ? 'left' : 'center'));
    } else {
      list.forEach((x, i) => block(n + 4 + i * 2, x.pos === 'middle' ? at.stepMiddle : at[x.pos], x.text, x.pos === 'right' ? 'center' : x.pos === 'middle' ? 'right' : 'left'));
    }
  }

  /* Returns the cell addresses (rows) that the Memorandum links to. */
  function estimateSheet(wb, name, side, model, h) {
    const ws = wb.addWorksheet(name), detail = side === 'de';
    const W = [3, 8, 66, 14, 19, 58];
    page(ws, 'portrait', W);
    ws.mergeCells('B3:F3');
    put(ws, 'B3', `${detail ? 'Detailed' : 'Abstract'} Estimate cost for the Work “${h.title}”`, { bold: true, size: 13, h: 'center' });
    fit(ws, 3, [[h.title + '                                        ', 150]]);
    if (detail) put(ws, 'F4', 'Date: ' + D.dmy(h.date), { bold: true, h: 'right' });
    ws.mergeCells('B5:E5');
    put(ws, 'B5', `${detail ? 'Detailed' : 'Abstract'} Estimate No: ${detail ? h.deNo : h.aeNo}`, { bold: true });
    ws.mergeCells('B6:E6'); put(ws, 'B6', 'Allocation: ' + h.allocation, { bold: true });
    if (detail) {
      put(ws, 'F6', 'WID: ' + h.wid, { bold: true, h: 'right' });
      ws.mergeCells('B7:E7'); put(ws, 'B7', 'PID: ' + h.pid, { bold: true });
    }
    ['Sl.No', 'Description', 'Qty', 'Total', 'Rate Ref.'].forEach((t, i) => put(ws, 'BCDEF'[i] + 9, t, { bold: true, box: true, h: 'center' }));

    let n = 10, sl = 0, sec = 0;
    const map = {}, grandRows = [];
    const line = (no, desc, value, o = {}) => {
      put(ws, 'B' + n, no, { box: true, h: 'center', fill: o.fill });
      put(ws, 'C' + n, desc, { box: true, bold: o.bold, fill: o.fill });
      put(ws, 'D' + n, o.qty || '', { box: true, fill: o.fill });
      put(ws, 'E' + n, value, { box: true, bold: true, fill: o.fill, fmt: '0.00', h: 'right' });
      put(ws, 'F' + n, o.ref || '', { box: true, fill: o.fill });
      fit(ws, n, [[desc, W[2]], [o.ref, W[5]], [o.qty, W[3]]]);
      return n++;
    };
    model.blocks.forEach((b) => {
      const items = detail ? b.deItems : b.aeItems, v = b[side], c = b.charges;
      if (!items.length) return;
      line(ROMAN[sec++] || sec, b.plain ? 'Others (extra costs)' : b.dept + ' Estimate', null, { bold: true, fill: BLUE });
      const m = { items: {} }, first = n;
      items.forEach((x) => { m.items[x.uid] = line(++sl, x.desc, x.amount, { qty: x.qty, ref: x.ref }); });
      if (b.plain) {
        m.grand = line(++sl, 'Total of Others', sumOf('E', first, n - 1, v.grand), { bold: true, fill: PINK });
      } else {
        m.total = line(++sl, `Total ${b.dept} Estimate`, sumOf('E', first, n - 1, v.total), { bold: true });
        const rate = c[detail ? 'contDE' : 'contAE'];
        m.cont = line(++sl, `Contingency @ ${rate}%`, f(`E${m.total}*${rate}%`, v.cont));
        m.sub = line(++sl, 'Sub Total', f(`E${m.total}+E${m.cont}`, v.sub), { bold: true });
        m.lines = [];
        c.lines.forEach((l, i) => {
          if (!D.used(l, side)) return;
          const base = l.basis === 'prev' ? (m.lines[i - 1] ? 'E' + m.lines[i - 1] : '0') : 'E' + m.sub;
          m.lines[i] = line(++sl, D.label(l, side), f(`${base}*(${l[side]}%)`, v.lines[i]));
        });
        m.grand = line(++sl, `Grand Total of ${b.dept} Estimate`, sumOf('E', m.sub, n - 1, v.grand), { bold: true, fill: PINK });
      }
      grandRows.push({ label: b.plain ? 'Others' : b.dept + ' Estimate', row: m.grand, value: v.grand });
      map[b.dept] = m;
    });

    n += 1;
    ws.mergeCells(`B${n}:F${n}`); put(ws, 'B' + n, 'SUMMARY', { bold: true, box: true, h: 'center' }); n++;
    const summary = (no, desc, amount, thousands, bold) => {
      put(ws, 'B' + n, no, { box: true, bold, h: 'center' });
      ws.mergeCells(`C${n}:D${n}`); put(ws, 'C' + n, desc, { box: true, bold });
      put(ws, 'E' + n, amount, { box: true, bold, fmt: '0.00', h: 'right' });
      put(ws, 'F' + n, thousands, { box: true, bold, fmt: '0.00', h: 'right' });
      return n++;
    };
    summary('Sl.No', 'Description', 'Amount in Rs', "Amount in 000's", true);
    const from = n;
    grandRows.forEach((g, i) => summary(i + 1, g.label, f('E' + g.row, g.value), f(`E${n}/1000`, g.value / 1000)));
    const all = model[side];
    map.grand = summary(grandRows.length + 1, 'ESTIMATE COST', sumOf('E', from, n - 1, all), f(`E${n}/1000`, all / 1000), true);

    footer(ws, n, h.signs, { left: ['C', 'C'], middle: ['D', 'E'], right: ['F', 'F'], stepMiddle: ['C', 'C'], width: { C: W[2], D: W[3] + W[4], F: W[5] } }, { bold: true });
    return map;
  }

  function memorandum(wb, model, h, ae, de, text) {
    const ws = wb.addWorksheet('Memorandum');
    const W = [3, 3, 10, 70, 19, 19, 19, 52];
    page(ws, 'landscape', W);
    ws.mergeCells('C2:H2'); put(ws, 'C2', `MEMORANDUM OF DIFFERENCE FOR SANCTIONED WORK “${h.title}”`, { bold: true, size: 12, h: 'center' });
    fit(ws, 2, [[h.title + '                                                  ', 165]]);
    ws.mergeCells('C3:H3'); put(ws, 'C3', 'DETAILED ESTIMATE NO: ' + h.deNo, { bold: true, size: 12, h: 'center' });
    ws.mergeCells('C5:F5'); put(ws, 'C5', 'PID : ' + h.pid, { size: 12 });
    ws.mergeCells('G5:H5'); put(ws, 'G5', 'WID: ' + h.wid, { bold: true, size: 12 });
    ws.mergeCells('C6:F6'); put(ws, 'C6', 'Allocation : ' + h.allocation, { size: 12 });
    ['Work No', 'Work Description', 'Abstract Estimate', 'Detailed Estimate', 'Saving (-) / Increase (+)', 'Remarks'].forEach((t, i) => put(ws, 'CDEFGH'[i] + 8, t, { bold: true, box: true, h: 'center', size: 12 }));
    ws.getRow(8).height = 34;

    let n = 9;
    const blocks = new Map(model.blocks.map((b) => [b.dept, b]));
    const at = {}, grands = [], items = [];
    D.memo(model, text).forEach((r) => {
      const b = blocks.get(r.dept), a = ae[r.dept], d = de[r.dept];
      const bold = ['head', 'total', 'sub', 'grand', 'estimate'].includes(r.kind);
      const fill = r.kind === 'head' ? BLUE : r.kind === 'grand' ? PINK : undefined;
      const base = { box: true, size: 12, bold, fill };
      const value = (m, side, col, v) => {
        if (r.kind === 'head') return '';
        if (r.kind === 'estimate') return grands.length ? f(grands.map((g) => col + g).join('+'), v) : 0;
        if (r.kind === 'total') return sumOf(col, at[r.dept], n - 1, v);
        if (r.kind === 'grand' && b.plain) return sumOf(col, at[r.dept], n - 1, v);
        const row = m && (r.kind === 'item' ? m.items[r.uid] : r.kind === 'line' ? m.lines[r.i] : m[r.kind]);
        return row ? f(`'${side}'!E${row}`, v) : 0;
      };
      put(ws, 'C' + n, r.no, { ...base, h: 'center' });
      put(ws, 'D' + n, r.desc, { ...base, h: r.kind === 'grand' || r.kind === 'estimate' ? 'right' : undefined });
      put(ws, 'E' + n, value(a, 'Abstract Estimate', 'E', r.a), { ...base, fmt: '0.00', h: 'right' });
      put(ws, 'F' + n, value(d, 'Detailed Estimate', 'F', r.d), { ...base, fmt: '0.00', h: 'right' });
      put(ws, 'G' + n, r.diff ? f(`F${n}-E${n}`, r.d - r.a) : '', { ...base, fmt: '0.00;-0.00;0.00', h: 'right' });
      put(ws, 'H' + n, r.remark || '', { ...base, bold: false });
      fit(ws, n, [[r.desc, W[3]], [r.remark, W[7]]]);
      if (r.kind === 'head') at[r.dept] = n + 1;
      if (r.kind === 'item') items.push({ row: n, uid: r.uid, dept: r.dept });
      if (r.kind === 'grand') { grands.push(n); at[r.dept + ':grand'] = n; }
      n++;
    });
    const g = n - 1;

    /* Working columns J (scope) and K (escalation), hidden: each line's change including contingency and charges. */
    items.forEach(({ row, uid, dept }) => {
      const b = blocks.get(dept), x = b.rows.find((y) => y.uid === uid);
      const sheet = b.side === 'ae' ? ae[dept] : de[dept], name = b.side === 'ae' ? "'Abstract Estimate'" : "'Detailed Estimate'";
      const k = b.plain ? '1' : `IF(${name}!E${sheet.total}=0,1,${name}!E${sheet.grand}/${name}!E${sheet.total})`;
      const scope = !x.ae ? `F${row}` : !x.de ? `-E${row}` : x.ae.quantity > 0 && x.de.quantity > 0 ? `(E${row}*${x.de.quantity}/${x.ae.quantity}-E${row})` : '0';
      put(ws, 'J' + row, f(`(${scope})*${k}`, x.scope * b.factor), { fmt: '0.00', wrap: false });
      put(ws, 'K' + row, f(`(F${row}-E${row}-(${scope}))*${k}`, x.escalation * b.factor), { fmt: '0.00', wrap: false });
    });
    ['J', 'K'].forEach((c) => { ws.getColumn(c).width = 14; ws.getColumn(c).hidden = true; });

    n += 1;
    ws.mergeCells(`D${n}:F${n}`); put(ws, 'D' + n, 'SUMMARY', { bold: true, box: true, size: 12, h: 'center' }); n++;
    const sum = (label, first, firstFmt, amount) => {
      put(ws, 'D' + n, label, { box: true, size: 12 });
      put(ws, 'E' + n, first, { box: true, size: 12, fmt: firstFmt, h: 'right' });
      put(ws, 'F' + n, amount === undefined ? '' : amount, { box: true, size: 12, fmt: '0.00;-0.00;0.00', h: 'right' });
      fit(ws, n, [[label, W[3]]]);
      return n++;
    };
    put(ws, 'E' + n, 'Percentage', { bold: true, box: true, size: 12, h: 'center' });
    put(ws, 'F' + n, 'Amount (Rs)', { bold: true, box: true, size: 12, h: 'center' });
    put(ws, 'D' + n, 'Particulars', { bold: true, box: true, size: 12 }); n++;
    const s1 = sum('Abstract Sanctioned Estimate total value', '', '0.00', f('E' + g, model.ae));
    const s2 = sum('Detailed Estimate total value', '', '0.00', f('F' + g, model.de));
    const pct = (row, v) => f(`IF(F${s1}=0,0,F${row}/F${s1})`, v);
    const added = (col) => items.length ? `SUM(${col}9:${col}${g})` : '0';
    D.variation(model).forEach((v) => {
      const formula = v.key === 'total' ? `F${s2}-F${s1}` : v.key === 'scope' ? added('J') : v.key === 'escalation' ? added('K') : `F${s2}-F${s1}-${added('J')}-${added('K')}`;
      sum('% ' + v.text, pct(n, v.pct), '0.00%;-0.00%;0.00%', f(formula, v.value));
    });

    footer(ws, n, h.signs, { left: ['D', 'D'], middle: ['E', 'G'], right: ['H', 'H'], stepMiddle: ['D', 'D'], width: { D: W[3], E: W[4] + W[5] + W[6], H: W[7] } }, { size: 12 });
    ws.pageSetup.printArea = `A1:H${ws.rowCount}`;
    /* keep the signatures with the table when the memorandum is short enough to shrink onto one page */
    if (ws.rowCount <= 60) ws.pageSetup.fitToHeight = 1;
  }

  function workbook() {
    if (!window.ExcelJS) throw new Error('Excel library missing: keep the "vendor" folder beside the WOTO files');
    const wb = new window.ExcelJS.Workbook();
    wb.creator = 'WOTO';
    wb.calcProperties.fullCalcOnLoad = true;
    return wb;
  }
  async function buildAbstract(model, header) {
    await window.WOTO.libs('excel');
    const wb = workbook();
    estimateSheet(wb, 'Abstract Estimate', 'ae', model, header);
    return wb.xlsx.writeBuffer();
  }
  async function build(model, header, text) {
    await window.WOTO.libs('excel');
    const wb = workbook();
    const ae = estimateSheet(wb, 'Abstract Estimate', 'ae', model, header);
    const de = estimateSheet(wb, 'Detailed Estimate', 'de', model, header);
    memorandum(wb, model, header, ae, de, text || {});
    return wb.xlsx.writeBuffer();
  }
  return { build, buildAbstract };
})();
