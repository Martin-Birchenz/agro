/**
 * Resumen del establecimiento: stock actual, indicadores productivos y
 * reproductivos, movimientos del período comparados con el período anterior
 * y evolución mensual del stock.
 *
 * Fuentes:
 *  - Lotes: libro de hacienda (herd_movements de eventos no anulados), que
 *    permite reconstruir el stock en cualquier fecha.
 *  - Hacienda caravaneada (animals activos): suma al stock ACTUAL. No tiene
 *    historial de bajas, por eso no participa de la evolución ni de las
 *    variaciones del período.
 *
 * Fechas: el período llega como días locales (AAAA-MM-DD) y se convierte a
 * instantes UTC con el huso del establecimiento (APP_TZ_OFFSET, -03:00).
 */
import pool from "../config/db.js";
import { WEIGHING_LIMITS } from "./zootechnics.service.js";

export const TZ_OFFSET = process.env.APP_TZ_OFFSET || "-03:00";
export const OFFSET_MINUTES =
  (TZ_OFFSET.startsWith("-") ? -1 : 1) * (Number(TZ_OFFSET.slice(1, 3)) * 60 + Number(TZ_OFFSET.slice(4, 6)));

export const STOCK_GROUPS = ["VACA_MADRE", "CUT", "REPOSICION", "CRIA_AL_PIE", "RECRIA", "ENGORDE", "TORO", "OTRO"];

/** Inicio del día local `date` como instante UTC. */
export const localDayStart = (date) => new Date(`${date}T00:00:00${TZ_OFFSET}`);

const addDays = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000);
const pct = (num, den) => (den > 0 ? Number(((num / den) * 100).toFixed(1)) : null);

/** Stock de los lotes por categoría al instante `before` (exclusivo). */
async function ledgerStockByCategory(farmId, before) {
  const [rows] = await pool.query(
    `SELECT hm.category_id, CAST(SUM(hm.quantity_delta) AS SIGNED) AS heads
     FROM herd_movements hm
     JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
     JOIN herd_groups g ON g.id = hm.group_id
     WHERE g.farm_id = ? AND e.occurred_at < ?
     GROUP BY hm.category_id
     HAVING heads <> 0`,
    [farmId, before],
  );
  return new Map(rows.map((r) => [r.category_id, Number(r.heads)]));
}

/** Movimientos (sumas de cabezas por tipo) entre dos instantes. */
async function flowsBetween(farmId, from, to) {
  const [rows] = await pool.query(
    `SELECT e.event_type,
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.reason')), '') AS reason,
            COALESCE(c.stock_group, '') AS stock_group,
            c.name AS category_name, tc.name AS to_category_name,
            CAST(SUM(COALESCE(e.quantity, 0)) AS SIGNED) AS heads
     FROM events e
     LEFT JOIN animal_categories c ON c.id = e.category_id
     LEFT JOIN animal_categories tc ON tc.id = e.to_category_id
     WHERE e.farm_id = ? AND e.is_voided = 0 AND e.occurred_at >= ? AND e.occurred_at < ?
       AND e.event_type IN ('NACIMIENTO','MUERTE','DESTETE','INGRESO','EGRESO','CAMBIO_CATEGORIA')
     GROUP BY e.event_type, reason, stock_group, c.name, tc.name`,
    [farmId, from, to],
  );
  const sum = (filter) => rows.filter(filter).reduce((acc, r) => acc + Number(r.heads), 0);
  return {
    nacimientos: sum((r) => r.event_type === "NACIMIENTO"),
    destetes: sum((r) => r.event_type === "DESTETE"),
    muertes: sum((r) => r.event_type === "MUERTE"),
    muertesCrias: sum((r) => r.event_type === "MUERTE" && r.stock_group === "CRIA_AL_PIE"),
    ingresos: sum((r) => r.event_type === "INGRESO"),
    egresos: sum((r) => r.event_type === "EGRESO"),
    ventas: sum((r) => r.event_type === "EGRESO" && r.reason === "VENTA"),
    tactoPrenadas: sum((r) => r.event_type === "CAMBIO_CATEGORIA" && r.to_category_name === "Vaca preñada"),
    tactoVacias: sum((r) => r.event_type === "CAMBIO_CATEGORIA" && r.to_category_name === "Vaca vacía"),
  };
}

const byStockGroup = (stockMap, categories) => {
  const out = Object.fromEntries(STOCK_GROUPS.map((g) => [g, 0]));
  for (const [categoryId, heads] of stockMap) {
    const cat = categories.get(categoryId);
    out[cat?.stock_group ?? "OTRO"] += heads;
  }
  return out;
};

/** Evolución mensual del stock de los lotes (último día de cada mes). */
export async function monthlyEvolution(farmId, toDate, categories, months = 12) {
  const [y, m] = toDate.split("-").map(Number);
  const firstMonth = new Date(Date.UTC(y, m - 1 - (months - 1), 1));
  const firstDay = firstMonth.toISOString().slice(0, 10);

  const baseline = byStockGroup(await ledgerStockByCategory(farmId, localDayStart(firstDay)), categories);

  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(DATE_ADD(e.occurred_at, INTERVAL ? MINUTE), '%Y-%m') AS month,
            hm.category_id, CAST(SUM(hm.quantity_delta) AS SIGNED) AS delta
     FROM herd_movements hm
     JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
     JOIN herd_groups g ON g.id = hm.group_id
     WHERE g.farm_id = ? AND e.occurred_at >= ? AND e.occurred_at < ?
     GROUP BY month, hm.category_id`,
    [OFFSET_MINUTES, farmId, localDayStart(firstDay), localDayStart(addDays(toDate, 1))],
  );

  const running = { ...baseline };
  const series = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + i, 1));
    const key = d.toISOString().slice(0, 7);
    for (const r of rows.filter((row) => row.month === key)) {
      const group = categories.get(r.category_id)?.stock_group ?? "OTRO";
      running[group] += Number(r.delta);
    }
    series.push({
      month: key,
      groups: { ...running },
      total: Object.values(running).reduce((a, b) => a + b, 0),
    });
  }
  return series;
}

export async function getFarmSummary(farmId, { from, to }) {
  const fromAt = localDayStart(from);
  const toAt = localDayStart(addDays(to, 1)); // exclusivo
  const periodDays = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(periodDays - 1));

  const [catRows] = await pool.query(
    "SELECT id, name, stock_group, ev_coefficient, sort_order FROM animal_categories",
  );
  const categories = new Map(catRows.map((c) => [c.id, c]));

  const [ledgerNow, ledgerAtFrom, flows, previousFlows] = await Promise.all([
    ledgerStockByCategory(farmId, toAt),
    ledgerStockByCategory(farmId, fromAt),
    flowsBetween(farmId, fromAt, toAt),
    flowsBetween(farmId, localDayStart(prevFrom), fromAt),
  ]);

  const [taggedRows] = await pool.query(
    "SELECT category_id, COUNT(*) AS heads FROM animals WHERE farm_id = ? AND is_active = 1 GROUP BY category_id",
    [farmId],
  );
  const tagged = new Map(taggedRows.map((r) => [r.category_id, Number(r.heads)]));

  // Stock actual por categoría (lotes + caravaneados)
  const categoryIds = new Set([...ledgerNow.keys(), ...tagged.keys()]);
  const byCategory = [...categoryIds]
    .map((id) => {
      const c = categories.get(id);
      const inGroups = ledgerNow.get(id) ?? 0;
      const taggedHeads = tagged.get(id) ?? 0;
      const heads = inGroups + taggedHeads;
      return {
        categoryId: id,
        name: c.name,
        stockGroup: c.stock_group,
        heads,
        inGroups,
        tagged: taggedHeads,
        ev: Number((heads * Number(c.ev_coefficient)).toFixed(2)),
        sortOrder: c.sort_order,
      };
    })
    .filter((c) => c.heads !== 0)
    .sort((a, b) => b.heads - a.heads);

  const totals = Object.fromEntries(STOCK_GROUPS.map((g) => [g, 0]));
  for (const c of byCategory) totals[c.stockGroup] += c.heads;
  const totalHeads = byCategory.reduce((acc, c) => acc + c.heads, 0);
  const totalEv = Number(byCategory.reduce((acc, c) => acc + c.ev, 0).toFixed(2));

  const groupsNow = byStockGroup(ledgerNow, categories);
  const groupsAtFrom = byStockGroup(ledgerAtFrom, categories);
  const change = Object.fromEntries(STOCK_GROUPS.map((g) => [g, groupsNow[g] - groupsAtFrom[g]]));
  const nameHeads = (name) => byCategory.find((c) => c.name === name)?.heads ?? 0;

  const [[surface]] = await pool.query(
    "SELECT COALESCE(SUM(surface_ha), 0) AS ha FROM paddocks WHERE farm_id = ?",
    [farmId],
  );
  // Solo intervalos de 7 días o más y dentro de los límites biológicos: un
  // pesaje erróneo sin anular no debe distorsionar el promedio.
  const [[gdpv]] = await pool.query(
    `SELECT AVG(w.gdpv_real) AS avg_gdpv, COUNT(*) AS n
     FROM weighings w JOIN animals a ON a.id = w.animal_id
     WHERE a.farm_id = ? AND w.is_voided = 0 AND w.gdpv_real IS NOT NULL
       AND w.days_elapsed >= ? AND w.gdpv_real BETWEEN ? AND ?
       AND w.weighed_at >= ? AND w.weighed_at < ?`,
    [
      farmId,
      WEIGHING_LIMITS.shortIntervalDays,
      WEIGHING_LIMITS.minGdpvGramsDay,
      WEIGHING_LIMITS.maxGdpvGramsDay,
      fromAt,
      toAt,
    ],
  );

  const vacasMadreAtFrom = groupsAtFrom.VACA_MADRE;
  const vientres = totals.VACA_MADRE + totals.CUT;
  const ledgerTotal = (groups) => Object.values(groups).reduce((a, b) => a + b, 0);
  const averageStock = (ledgerTotal(groupsAtFrom) + ledgerTotal(groupsNow)) / 2;

  // Base de parición y destete: vacas entoradas (diagnosticadas al tacto en el
  // período); sin tacto registrado, las vacas madre al inicio del período.
  const diagnosed = flows.tactoPrenadas + flows.tactoVacias;
  const breedingBase = diagnosed > 0 ? diagnosed : vacasMadreAtFrom;
  const breedingBaseSource = diagnosed > 0 ? "TACTO" : "VACAS_AL_INICIO";
  const surfaceHa = Number(surface.ha);

  return {
    period: { from, to, days: periodDays },
    previousPeriod: { from: prevFrom, to: prevTo },
    stock: {
      totalHeads,
      totalEv,
      taggedHeads: [...tagged.values()].reduce((a, b) => a + b, 0),
      byStockGroup: totals,
      changeInPeriod: change,
      reproductive: {
        prenadas: nameHeads("Vaca preñada"),
        servidas: nameHeads("Vaca servida"),
        vacias: nameHeads("Vaca vacía"),
        enLactancia: nameHeads("Vaca lactancia"),
        secas: nameHeads("Vaca seca"),
      },
      byCategory,
    },
    indicators: {
      prenezSobreVacasMadre: pct(nameHeads("Vaca preñada"), totals.VACA_MADRE),
      prenezTacto: pct(flows.tactoPrenadas, flows.tactoPrenadas + flows.tactoVacias),
      tactoDiagnosticadas: flows.tactoPrenadas + flows.tactoVacias,
      paricion: pct(flows.nacimientos, breedingBase),
      destete: pct(flows.destetes, breedingBase),
      baseReproductiva: breedingBase,
      baseReproductivaOrigen: breedingBaseSource,
      vacasMadreAlInicio: vacasMadreAtFrom,
      mortandad: pct(flows.muertes, averageStock),
      mortandadCrias: pct(flows.muertesCrias, flows.nacimientos),
      reposicion: pct(totals.REPOSICION, totals.VACA_MADRE),
      torosCada100Vientres: vientres > 0 ? Number(((totals.TORO / vientres) * 100).toFixed(1)) : null,
      cargaEvHa: surfaceHa > 0 ? Number((totalEv / surfaceHa).toFixed(2)) : null,
      superficieGanaderaHa: surfaceHa,
      gdpvPromedioGramos: gdpv.avg_gdpv !== null ? Math.round(Number(gdpv.avg_gdpv)) : null,
      pesajesConGdpv: Number(gdpv.n),
    },
    flows: { current: flows, previous: previousFlows },
    evolution: await monthlyEvolution(farmId, to, categories),
  };
}

/** Fecha de hoy en el huso del establecimiento (AAAA-MM-DD). */
export const localToday = () => new Date(Date.now() + OFFSET_MINUTES * 60000).toISOString().slice(0, 10);
