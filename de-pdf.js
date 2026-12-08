/* PDF downloads: Abstract Estimate, Detailed Estimate with Memorandum of Difference, and the
   bundle of rate references (estimate documents). Needs jsPDF, jsPDF-AutoTable and pdf-lib in "vendor". */
window.WOTO_PDF = (function () {
  'use strict';
  const W = window.WOTO, D = window.WOTO_DE;
  const BLUE = [219, 229, 241], PINK = [242, 219, 219];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const money = (v) => v === '' || v == null ? '' : (Math.abs(v) < 0.005 ? 0 : Number(v)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /* The built-in PDF fonts cover Latin text only. */
  let lost = false;
  const clean = (s) => String(s == null ? '' : s).replace(/₹\s?/g, 'Rs. ').replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/•/g, '-').replace(/\r/g, '').replace(/\t/g, ' ')
    .replace(/[^\n\x20-\x7e\xa0-\xff]/g, () => { lost = true; return '?'; });

  function start(orientation) {
    if (!window.jspdf || !window.PDFLib) { W.libs('pdf').catch(() => {}); throw new Error('The PDF tools are still loading. Try again in a moment.'); }
    lost = false;
    return new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation });
  }
  const width = (doc) => doc.internal.pageSize.getWidth();
  const height = (doc) => doc.internal.pageSize.getHeight();
  function write(doc, text, x, y, o = {}) {
    doc.setFont('times', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 10.5);
    const lines = doc.splitTextToSize(clean(text), o.max || width(doc) - 16);
    doc.text(lines, x, y, { align: o.align || 'left' });
    return y + lines.length * (o.size || 10.5) * 0.42;
  }
  function table(doc, options) {
    const o = Object.assign({ theme: 'grid', margin: { left: 8, right: 8, top: 10, bottom: 10 }, rowPageBreak: 'avoid' }, options);
    o.styles = Object.assign({ font: 'times', fontSize: 9.5, textColor: 0, lineColor: 0, lineWidth: 0.15, cellPadding: 1.4, valign: 'middle', overflow: 'linebreak' }, options.styles);
    o.headStyles = { fillColor: [255, 255, 255], textColor: 0, fontStyle: 'bold', halign: 'center' };
    if (doc.autoTable) doc.autoTable(o); else (window.autoTable || window.jspdfAutoTable.autoTable)(doc, o);
    return doc.lastAutoTable.finalY;
  }
  const cell = (content, styles) => ({ content: typeof content === 'number' ? String(content) : clean(content), styles: styles || {} });

  /* Signatories under the table: same placing as in the Excel sheets. */
  function footer(doc, y, signs) {
    const list = window.WOTO_SIGN.placed(signs), line = signs.layout === 'line';
    const max = (width(doc) - 24) / (line ? list.length : 2.2);
    doc.setFont('times', 'bold'); doc.setFontSize(10.5);
    const blocks = list.map((x) => ({ pos: x.pos, lines: doc.splitTextToSize(clean(x.text), max) }));
    const tall = (b) => b.lines.length * 4.6;
    const need = line ? 18 + Math.max(...blocks.map(tall)) : 12 + blocks.reduce((s, b) => s + tall(b) + 7, 0);
    if (y + need > height(doc) - 8) { doc.addPage(); y = 14; }
    y += line ? 20 : 15;
    blocks.forEach((b) => {
      const x = b.pos === 'left' ? 16 : b.pos === 'right' ? width(doc) - 16 : width(doc) / 2;
      doc.text(b.lines, x, y, { align: b.pos === 'left' ? 'left' : b.pos === 'right' ? 'right' : 'center' });
      if (!line) y += tall(b) + 7;
    });
  }

  function estimatePages(doc, side, model, h) {
    const detail = side === 'de', name = detail ? 'Detailed' : 'Abstract', mid = width(doc) / 2, right = width(doc) - 8;
    let y = write(doc, `${name} Estimate cost for the Work "${h.title}"`, mid, 13, { bold: true, size: 13, align: 'center' }) + 2;
    if (detail) { write(doc, 'Date: ' + D.dmy(h.date), right, y, { bold: true, align: 'right' }); y += 5; }
    y = write(doc, `${name} Estimate No: ${detail ? h.deNo : h.aeNo}`, 8, y, { bold: true }) + 1;
    if (detail) write(doc, 'WID: ' + h.wid, right, y, { bold: true, align: 'right' });
    y = write(doc, 'Allocation: ' + h.allocation, 8, y, { bold: true, max: 130 }) + 1;
    if (detail) y = write(doc, 'PID: ' + h.pid, 8, y, { bold: true }) + 1;

    const body = [], grands = [];
    let sl = 0, sec = 0;
    const add = (no, desc, value, o = {}) => {
      const s = o.fill ? { fillColor: o.fill } : {}, b = o.bold ? { ...s, fontStyle: 'bold' } : s;
      body.push([cell(no, { ...s, halign: 'center' }), cell(desc, b), cell(o.qty || '', s), cell(value === '' ? '' : money(value), { ...s, halign: 'right', fontStyle: 'bold' }), cell(o.ref || '', s)]);
    };
    model.blocks.forEach((b) => {
      const items = detail ? b.deItems : b.aeItems, v = b[side], c = b.charges;
      if (!items.length) return;
      add(ROMAN[sec++] || sec, b.plain ? 'Others (extra costs)' : b.dept + ' Estimate', '', { bold: true, fill: BLUE });
      items.forEach((x) => add(++sl, x.desc, x.amount, { qty: x.qty, ref: x.ref }));
      if (!b.plain) {
        add(++sl, `Total ${b.dept} Estimate`, v.total, { bold: true });
        add(++sl, `Contingency @ ${c[detail ? 'contDE' : 'contAE']}%`, v.cont);
        add(++sl, 'Sub Total', v.sub, { bold: true });
        c.lines.forEach((l, i) => { if (D.used(l, side)) add(++sl, D.label(l, side), v.lines[i]); });
      }
      add(++sl, b.plain ? 'Total of Others' : `Grand Total of ${b.dept} Estimate`, v.grand, { bold: true, fill: PINK });
      grands.push({ label: b.plain ? 'Others' : b.dept + ' Estimate', value: v.grand });
    });
    y = table(doc, { startY: y, head: [['Sl.No', 'Description', 'Qty', 'Total', 'Rate Ref.']], body, columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 74 }, 2: { cellWidth: 21 }, 3: { cellWidth: 29 }, 4: { cellWidth: 57 } } });
    const sum = grands.map((g, i) => [cell(i + 1, { halign: 'center' }), cell(g.label), cell(money(g.value), { halign: 'right' }), cell(money(g.value / 1000), { halign: 'right' })]);
    const bold = { fontStyle: 'bold', halign: 'right' };
    sum.push([cell(grands.length + 1, { halign: 'center', fontStyle: 'bold' }), cell('ESTIMATE COST', { fontStyle: 'bold' }), cell(money(model[side]), bold), cell(money(model[side] / 1000), bold)]);
    if (y + 20 + sum.length * 6 > height(doc) - 10) { doc.addPage(); y = 6; }
    y = table(doc, { startY: y + 6, head: [[{ content: 'SUMMARY', colSpan: 4 }], ['Sl.No', 'Description', 'Amount in Rs', "Amount in 000's"]], body: sum, columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 95 }, 2: { cellWidth: 43 }, 3: { cellWidth: 43 } } });
    footer(doc, y, h.signs);
  }

  function memorandumPages(doc, model, h, text) {
    const mid = width(doc) / 2, right = width(doc) - 8;
    let y = write(doc, `MEMORANDUM OF DIFFERENCE FOR SANCTIONED WORK "${h.title}"`, mid, 12, { bold: true, size: 12, align: 'center' }) + 1;
    y = write(doc, 'DETAILED ESTIMATE NO: ' + h.deNo, mid, y, { bold: true, size: 12, align: 'center' }) + 3;
    write(doc, 'WID: ' + h.wid, right, y, { bold: true, align: 'right' });
    y = write(doc, 'PID : ' + h.pid, 8, y) + 1;
    y = write(doc, 'Allocation : ' + h.allocation, 8, y, { max: 190 }) + 1;
    const body = D.memo(model, text).map((r) => {
      const fill = r.kind === 'head' ? BLUE : r.kind === 'grand' ? PINK : null;
      const s = fill ? { fillColor: fill } : {};
      const b = ['head', 'total', 'sub', 'grand', 'estimate'].includes(r.kind) ? { ...s, fontStyle: 'bold' } : s;
      const num = (v) => cell(r.kind === 'head' ? '' : money(v), { ...b, halign: 'right' });
      return [cell(r.no, { ...s, halign: 'center' }), cell(r.desc, { ...b, halign: r.kind === 'grand' || r.kind === 'estimate' ? 'right' : 'left' }), num(r.a), num(r.d), r.diff ? num(r.d - r.a) : cell('', s), cell(r.remark || '', s)];
    });
    y = table(doc, { startY: y, styles: { fontSize: 9 }, head: [['Work No', 'Work Description', 'Abstract Estimate', 'Detailed Estimate', 'Saving (-) / Increase (+)', 'Remarks']], body, columnStyles: { 0: { cellWidth: 13 }, 1: { cellWidth: 90 }, 2: { cellWidth: 31 }, 3: { cellWidth: 31 }, 4: { cellWidth: 31 }, 5: { cellWidth: 85 } } });
    const r = { halign: 'right' };
    const sum = [[cell('Abstract Sanctioned Estimate total value'), cell(''), cell(money(model.ae), r)], [cell('Detailed Estimate total value'), cell(''), cell(money(model.de), r)]]
      .concat(D.variation(model).map((v) => [cell('% ' + v.text), cell((v.pct * 100).toFixed(2) + '%', r), cell(money(v.value), r)]));
    if (y + 20 + sum.length * 6 > height(doc) - 10) { doc.addPage(); y = 6; }
    y = table(doc, { startY: y + 5, styles: { fontSize: 9 }, head: [[{ content: 'SUMMARY', colSpan: 3 }], ['Particulars', 'Percentage', 'Amount (Rs)']], body: sum, columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 30 }, 2: { cellWidth: 40 } }, tableWidth: 190 });
    footer(doc, y, h.signs);
  }

  function finish(doc, filename) {
    doc.save(filename);
    W.toast(lost ? 'PDF downloaded. Some characters are not available in PDF and show as "?": please check it.' : 'PDF downloaded', lost);
  }
  function abstract(model, header, filename) {
    const doc = start('portrait');
    estimatePages(doc, 'ae', model, header);
    finish(doc, filename);
  }
  function detailed(model, header, text, filename) {
    const doc = start('portrait');
    estimatePages(doc, 'de', model, header);
    doc.addPage('a4', 'landscape');
    memorandumPages(doc, model, header, text);
    finish(doc, filename);
  }

  /* One PDF holding the estimate documents in the order given. A document that cannot be
     merged (password protected or damaged) gets a page saying so, so that the sequence stays complete. */
  async function rateReferences(list, filename) {
    await W.libs('pdf');
    if (!list.length) throw new Error('There are no estimate documents in this list');
    /* fetch the documents four at a time first, so that the merge below finds them ready */
    if (W.store.prefetch) await W.store.prefetch(list.map((x) => x.fileId).filter(Boolean));
    const L = window.PDFLib, out = await L.PDFDocument.create(), failed = [];
    const font = await out.embedFont(L.StandardFonts.Helvetica);
    for (const x of list) {
      try {
        const f = x.fileId && await W.store.getFile(x.fileId);
        if (!f) throw new Error('document not found in this browser');
        const bytes = await f.blob.arrayBuffer();
        if (f.type === 'application/pdf') {
          const src = await L.PDFDocument.load(bytes);
          (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
        } else {
          const img = f.type === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
          const wide = img.width > img.height, size = wide ? [842, 595] : [595, 842];
          const k = Math.min((size[0] - 48) / img.width, (size[1] - 48) / img.height);
          out.addPage(size).drawImage(img, { x: (size[0] - img.width * k) / 2, y: (size[1] - img.height * k) / 2, width: img.width * k, height: img.height * k });
        }
      } catch (e) {
        const why = /encrypt/i.test(e.message) ? 'the PDF is password protected' : e.message === 'document not found in this browser' ? e.message : 'the file could not be read';
        failed.push(`${x.no} ${x.name}`);
        const pg = out.addPage([595, 842]);
        [`${x.no}  ${x.desc}`, x.name, `Not included: ${why}.`, 'Attach this estimate separately.'].forEach((t, i) => pg.drawText(clean(t).replace(/\n/g, ' ').slice(0, 85), { x: 50, y: 760 - i * 24, size: 12, font }));
      }
    }
    out.setTitle(filename.replace(/\.pdf$/, ''));
    W.download(filename, await out.save(), 'application/pdf');
    W.toast(failed.length ? `Downloaded, but ${failed.length} estimate(s) could not be merged: ${failed.join('; ')}` : `${list.length} estimate document(s) combined`, failed.length > 0);
  }

  function proposal(p, filename) {
    const doc = start('portrait'), mid = width(doc) / 2;
    let y = write(doc, `Proposal ${p.no}: ${p.name}`, mid, 14, { bold: true, size: 13, align: 'center' }) + 3;
    const rows = [['Status', p.status]].concat(p.pid ? [['PID', p.pid], ['Sanctioned on', D.dmy(p.sanctionedOn || p.sanctionedAt)]] : [], [['Description', p.description], ['Location', p.location], ['Plan Head', p.planHead], ['Allocation', p.allocation], ['Work Type', p.workType], ['Year', p.year], ['Proposed cost (Rs)', money(p.total)]]);
    y = table(doc, { startY: y, body: rows.map((r) => [cell(r[0], { fontStyle: 'bold' }), cell(r[1] || '-')]), columnStyles: { 0: { cellWidth: 45 }, 1: { cellWidth: 149 } } });
    y = table(doc, { startY: y + 6, head: [['Sl.No', 'Requisition', 'Name', 'Department', 'Depot', 'Qty', 'Estimate No', 'Amount (Rs)']], body: p.items.map((x, i) => [cell(i + 1), cell(x.no), cell(x.name), cell(x.department), cell(x.depot), cell(x.quantity + ' ' + x.unit), cell(x.estNo), cell(money(x.amount), { halign: 'right' })]), styles: { fontSize: 8.5 }, columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 17 }, 2: { cellWidth: 52 }, 3: { cellWidth: 23 }, 4: { cellWidth: 17 }, 5: { cellWidth: 17 }, 6: { cellWidth: 31 }, 7: { cellWidth: 26 } } });
    footer(doc, y, window.WOTO_SIGN.from((p.ae || p.de || {}).header));
    finish(doc, filename);
  }

  /* the first PDF of a visit waits for the PDF tools to load; after that the call is immediate */
  const ready = () => !!(window.jspdf && window.PDFLib);
  const lazy = (fn) => (...a) => ready() ? fn(...a) : W.libs('pdf').then(() => fn(...a)).catch((e) => W.toast(e.message, true));
  return { abstract: lazy(abstract), detailed: lazy(detailed), rateReferences, proposal: lazy(proposal), start, finish, clean };
})();
