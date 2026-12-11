// PDF (jsPDF + jspdf-autotable) and Excel (SheetJS) export of any report object from engine.js.
//
// Notes:
//  * jsPDF's built-in fonts are Latin-only. Names in Devanagari or other scripts will not render
//    correctly in the PDF; the Excel file keeps them intact (UTF-8).
//  * SheetJS writes strings as text cells, so a name like "=1+1" is never evaluated as a formula.
import { slug } from "../utils/csv.js";

const cellText = (c, v) => (v === null || v === undefined ? "" : c.type === "pct" ? `${v}%` : String(v));

export function exportPdf(report, meta) {
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) throw new Error("The PDF library failed to load. Check your connection and reload the page.");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  if (typeof doc.autoTable !== "function") throw new Error("The PDF table plugin failed to load. Reload the page.");

  const M = 40;
  const pageH = doc.internal.pageSize.getHeight();
  let y = 44;
  doc.setFont("helvetica", "bold").setFontSize(16).text(report.title, M, y);
  y += 18;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(90);
  doc.text(`${meta.college ? `${meta.college} · ` : ""}${report.subtitle}`, M, y);
  y += 14;
  doc.text(`Generated ${meta.generatedAt} by ${meta.generatedBy}`, M, y);
  y += 18;
  doc.setTextColor(0).setFont("helvetica", "bold").setFontSize(10);
  doc.text(report.summary.map((s) => `${s.label}: ${s.value}`).join("   |   "), M, y);
  y += 10;
  report.notes.forEach((n) => { y += 14; doc.setFont("helvetica", "italic").setTextColor(160, 80, 0).text(n, M, y); });
  doc.setTextColor(0);

  for (const t of report.tables.filter((x) => !x.excelOnly && x.rows.length)) {
    y += 26;
    if (y > pageH - 110) { doc.addPage(); y = 50; }
    doc.setFont("helvetica", "bold").setFontSize(12).text(t.title, M, y);
    doc.autoTable({
      startY: y + 6,
      head: [t.columns.map((c) => c.label)],
      body: t.rows.map((r) => t.columns.map((c) => cellText(c, r[c.key]))),
      styles: { fontSize: 9, cellPadding: 4 },
      headStyles: { fillColor: [63, 81, 216] },
      columnStyles: Object.fromEntries(t.columns.map((c, i) => [i, { halign: c.type === "text" ? "left" : "right" }])),
      margin: { left: M, right: M },
      didParseCell: (d) => {
        if (d.section === "body" && t.rows[d.row.index]?._total) d.cell.styles.fontStyle = "bold";
      },
    });
    y = doc.lastAutoTable.finalY;
  }

  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFont("helvetica", "normal").setFontSize(8).setTextColor(120);
    doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() - M, pageH - 20, { align: "right" });
  }
  doc.save(`${slug(report.stem)}.pdf`);
}

function sheetName(title, used) {
  let base = String(title || "Sheet").replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 28) || "Sheet";
  let name = base, i = 2;
  while (used.has(name.toLowerCase())) name = `${base.slice(0, 26)} ${i++}`;
  used.add(name.toLowerCase());
  return name;
}

export function exportExcel(report, meta) {
  const XLSX = window.XLSX;
  if (!XLSX) throw new Error("The Excel library failed to load. Check your connection and reload the page.");
  const wb = XLSX.utils.book_new();
  const used = new Set();

  const head = [
    [report.title], [`${meta.college ? `${meta.college} · ` : ""}${report.subtitle}`],
    [`Generated ${meta.generatedAt} by ${meta.generatedBy}`], [],
    ...report.summary.map((s) => [s.label, s.value]),
    ...(report.notes.length ? [[], ...report.notes.map((n) => [n])] : []),
  ];
  const summary = XLSX.utils.aoa_to_sheet(head);
  summary["!cols"] = [{ wch: 28 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, summary, sheetName("Summary", used));

  report.tables.forEach((t, i) => {
    const aoa = [t.columns.map((c) => c.label), ...t.rows.map((r) => t.columns.map((c) => r[c.key] ?? ""))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = t.columns.map((c, ci) => ({ wch: Math.min(40, Math.max(c.label.length, ...aoa.slice(1).map((row) => String(row[ci]).length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName(t.title || `Table ${i + 1}`, used));
  });
  XLSX.writeFile(wb, `${slug(report.stem)}.xlsx`);
}
