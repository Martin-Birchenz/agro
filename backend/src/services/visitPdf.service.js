/**
 * Informe de recorrida en PDF (A4), generado con pdfkit.
 * Usa las fuentes estándar Helvetica (soportan acentos y ñ del español).
 */
import PDFDocument from "pdfkit";
import { SECTION_LABELS, SECTION_ORDER, KIND_LABELS } from "../config/visitLabels.js";

const COLORS = { forest: "#132116", green: "#356844", muted: "#5a665d", border: "#e2e0d8", band: "#f3f7f4" };
const TZ = "America/Argentina/Cordoba";

const fmtNumber = (n, decimals = 0) =>
  n === null || n === undefined || n === ""
    ? ""
    : Number(n).toLocaleString("es-AR", { maximumFractionDigits: decimals });
const fmtDate = (d) => {
  if (!d) return "";
  const [y, m, day] = String(d).slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
};
const kind = (k) => (k ? (KIND_LABELS[k] ?? k) : "");
const join = (...parts) => parts.filter(Boolean).join(" · ");

/** Columnas de la tabla de cada sección: [título, ancho relativo, valor]. */
const SECTION_COLUMNS = {
  STOCK: [
    ["Categoría", 3, (i) => i.category_name],
    ["Lote", 3, (i) => i.group_name ?? "—"],
    ["Cabezas", 1.2, (i) => fmtNumber(i.quantity)],
    ["Observaciones", 4, (i) => i.notes],
  ],
  PASTOREO: [
    ["Recurso", 2, (i) => kind(i.kind)],
    ["Potrero", 3, (i) => i.paddock_name ?? i.label ?? "—"],
    ["Superficie", 1.4, (i) => (i.surface_ha ? `${fmtNumber(i.surface_ha, 1)} ha` : "")],
    ["Cabezas", 1.2, (i) => fmtNumber(i.quantity)],
    ["Observaciones", 3.5, (i) => i.notes],
  ],
  FEEDLOT: [
    ["Corral", 2.5, (i) => i.label],
    ["Categoría", 3, (i) => i.category_name ?? "—"],
    ["Cabezas", 1.2, (i) => fmtNumber(i.quantity)],
    ["Observaciones", 4, (i) => i.notes],
  ],
  RESERVAS: [
    ["Tipo", 1.8, (i) => kind(i.kind)],
    ["Detalle", 3.5, (i) => i.label],
    ["Cantidad", 2, (i) => `${fmtNumber(i.quantity, 2)} ${i.unit ?? ""}`],
    ["Observaciones", 3.5, (i) => i.notes],
  ],
  TRABAJO_GANADERO: [
    ["Trabajo", 2, (i) => kind(i.kind)],
    ["Detalle", 3, (i) => i.label],
    ["Hacienda", 3, (i) => join(i.group_name, i.category_name) || "—"],
    ["Fecha prevista", 1.6, (i) => fmtDate(i.planned_date)],
    ["Observaciones", 3, (i) => i.notes],
  ],
  TRABAJO_AGRICOLA: [
    ["Labor", 1.8, (i) => kind(i.kind)],
    ["Cultivo / variedad", 3, (i) => i.label],
    ["Lote", 2.5, (i) => i.plot_name ?? i.paddock_name ?? "—"],
    ["Superficie", 1.4, (i) => (i.surface_ha ? `${fmtNumber(i.surface_ha, 1)} ha` : "")],
    ["Fecha prevista", 1.6, (i) => fmtDate(i.planned_date)],
    ["Observaciones", 2.5, (i) => i.notes],
  ],
  VENTAS: [
    ["Categoría", 3, (i) => i.category_name],
    ["Cabezas", 1.2, (i) => fmtNumber(i.quantity)],
    ["Período", 2, (i) => join(kind(i.kind), i.label)],
    ["Fecha estimada", 1.6, (i) => fmtDate(i.planned_date)],
    ["Observaciones", 3.5, (i) => i.notes],
  ],
  NOVEDADES: [
    ["Área", 2, (i) => kind(i.kind)],
    ["Detalle", 9, (i) => i.notes],
  ],
};

function drawTable(doc, columns, rows) {
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const totalWeight = columns.reduce((acc, c) => acc + c[1], 0);
  const widths = columns.map((c) => (c[1] / totalWeight) * width);
  const pad = 4;

  const rowHeight = (cells, font) => {
    doc.font(font).fontSize(8.5);
    return Math.max(...cells.map((text, idx) => doc.heightOfString(String(text ?? ""), { width: widths[idx] - pad * 2 }))) + pad * 2;
  };
  const drawRow = (cells, { header = false } = {}) => {
    const font = header ? "Helvetica-Bold" : "Helvetica";
    const h = rowHeight(cells, font);
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      if (!header) drawRow(columns.map((c) => c[0]), { header: true });
    }
    const y = doc.y;
    if (header) doc.rect(left, y, width, h).fill(COLORS.band);
    let x = left;
    cells.forEach((text, idx) => {
      doc
        .fillColor(header ? COLORS.muted : COLORS.forest)
        .font(font)
        .fontSize(8.5)
        .text(String(text ?? ""), x + pad, y + pad, { width: widths[idx] - pad * 2 });
      x += widths[idx];
    });
    doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(COLORS.border).stroke();
    doc.x = left;
    doc.y = y + h;
  };

  drawRow(columns.map((c) => c[0]), { header: true });
  for (const row of rows) drawRow(columns.map((c) => c[2](row)));
}

/** Escribe el PDF de la recorrida en `stream` (por ejemplo, la respuesta HTTP). */
export function writeVisitPdf(visit, stream) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 48, bottom: 48, left: 44, right: 44 },
    info: { Title: `Recorrida ${visit.farm_name}`, Author: "Agro Gestión" },
    bufferPages: true,
  });
  doc.pipe(stream);

  const visitedAt = new Date(visit.visited_at);
  const dateText = visitedAt.toLocaleString("es-AR", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });

  // Encabezado
  doc.fillColor(COLORS.green).font("Helvetica-Bold").fontSize(9).text("AGRO GESTIÓN · INFORME DE RECORRIDA");
  doc.moveDown(0.3);
  doc.fillColor(COLORS.forest).font("Helvetica-Bold").fontSize(18).text(visit.farm_name);
  doc.font("Helvetica").fontSize(10).fillColor(COLORS.muted);
  doc.text(join(visit.farm_location, dateText));
  doc.text(
    join(
      visit.visitor_name && `Recorrida por ${visit.visitor_name}`,
      visit.status === "BORRADOR" ? "Borrador" : "Finalizada",
    ),
  );
  doc.moveDown(0.8);

  // Resumen de stock
  const stock = visit.items.filter((i) => i.section === "STOCK");
  if (stock.length) {
    const total = stock.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    doc.fillColor(COLORS.forest).font("Helvetica-Bold").fontSize(11).text(`Total de hacienda contada: ${fmtNumber(total)} cabezas`);
    doc.moveDown(0.6);
  }

  for (const section of SECTION_ORDER) {
    const rows = visit.items.filter((i) => i.section === section);
    if (rows.length === 0) continue;
    if (doc.y > doc.page.height - doc.page.margins.bottom - 70) doc.addPage();
    doc.fillColor(COLORS.green).font("Helvetica-Bold").fontSize(12).text(SECTION_LABELS[section]);
    doc.moveDown(0.3);
    drawTable(doc, SECTION_COLUMNS[section], rows);
    doc.moveDown(0.9);
  }

  if (visit.general_notes) {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 60) doc.addPage();
    doc.fillColor(COLORS.green).font("Helvetica-Bold").fontSize(12).text("Comentarios generales");
    doc.moveDown(0.3);
    doc.fillColor(COLORS.forest).font("Helvetica").fontSize(9.5).text(visit.general_notes, { align: "left" });
  }

  // Pie con numeración
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .fillColor(COLORS.muted)
      .font("Helvetica")
      .fontSize(7.5)
      .text(
        `${visit.farm_name} · Recorrida del ${visitedAt.toLocaleDateString("es-AR", { timeZone: TZ })} · Página ${i + 1} de ${range.count}`,
        doc.page.margins.left,
        doc.page.height - 30,
        { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, align: "center" },
      );
    doc.page.margins.bottom = bottom;
  }

  doc.end();
}
