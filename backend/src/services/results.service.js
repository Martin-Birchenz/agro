/**
 * Resultado económico de un período.
 *
 * - Caja: ingresos y egresos registrados (en USD), por categoría, actividad y mes.
 * - Margen ganadero: ventas − compras de hacienda − gastos de ganadería
 *   + diferencia de inventario (stock final − inicial, valuado por cabeza).
 * - Cuentas corrientes: lo que se debe y lo que falta cobrar.
 *
 * Es un resultado por lo percibido y pagado: un gasto cuenta cuando se registra,
 * no cuando se consume el insumo.
 */
import pool from "../config/db.js";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../config/finance.js";
import { localDayStart } from "./summary.service.js";
import { getGrossMargins } from "./agriculture.service.js";

const r2 = (n) => Math.round(n * 100) / 100;
const addDays = (d, n) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

async function stockByCategory(farmId, before) {
  const [rows] = await pool.query(
    `SELECT hm.category_id, CAST(SUM(hm.quantity_delta) AS SIGNED) AS heads
     FROM herd_movements hm
     JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
     JOIN herd_groups g ON g.id = hm.group_id
     WHERE g.farm_id = ? AND e.occurred_at < ?
     GROUP BY hm.category_id HAVING heads <> 0`,
    [farmId, before],
  );
  return new Map(rows.map((r) => [r.category_id, Number(r.heads)]));
}

export async function getValuations(farmId) {
  const [rows] = await pool.query(
    `SELECT c.id AS category_id, c.name, c.stock_group, c.sort_order, v.usd_per_head
     FROM animal_categories c LEFT JOIN livestock_valuations v ON v.category_id = c.id AND v.farm_id = ?
     WHERE c.is_active = 1 ORDER BY c.sort_order`,
    [farmId],
  );
  return rows.map((r) => ({ categoryId: r.category_id, name: r.name, stockGroup: r.stock_group, usdPerHead: r.usd_per_head === null ? null : Number(r.usd_per_head) }));
}

export async function saveValuations(farmId, values) {
  for (const v of values) {
    await pool.query(
      `INSERT INTO livestock_valuations (farm_id, category_id, usd_per_head) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE usd_per_head = VALUES(usd_per_head)`,
      [farmId, v.categoryId, v.usdPerHead],
    );
  }
}

/** Margen ganadero. Función pura. */
export function livestockMargin({ salesUsd, purchasesUsd, expensesUsd, stockStart, stockEnd, valuation }) {
  let startValue = 0;
  let endValue = 0;
  const missing = new Set();
  const rows = [];
  for (const id of new Set([...stockStart.keys(), ...stockEnd.keys()])) {
    const value = valuation.get(id);
    const a = stockStart.get(id) ?? 0;
    const b = stockEnd.get(id) ?? 0;
    if (value === null || value === undefined) {
      if (a !== 0 || b !== 0) missing.add(id);
      continue;
    }
    startValue += a * value;
    endValue += b * value;
    rows.push({ categoryId: id, start: a, end: b, usdPerHead: value });
  }
  const inventoryChange = endValue - startValue;
  return {
    salesUsd: r2(salesUsd),
    purchasesUsd: r2(purchasesUsd),
    expensesUsd: r2(expensesUsd),
    inventoryStartUsd: r2(startValue),
    inventoryEndUsd: r2(endValue),
    inventoryChangeUsd: r2(inventoryChange),
    marginUsd: r2(salesUsd - purchasesUsd - expensesUsd + inventoryChange),
    missingValuations: [...missing],
    rows,
  };
}

export async function getEconomicResult(farmId, { from, to }) {
  const [txs] = await pool.query(
    `SELECT direction, category, activity, DATE_FORMAT(tx_date, '%Y-%m') AS month, SUM(amount_usd) AS usd
     FROM financial_transactions
     WHERE farm_id = ? AND is_voided = 0 AND tx_date BETWEEN ? AND ?
     GROUP BY direction, category, activity, month`,
    [farmId, from, to],
  );
  const sum = (f) => r2(txs.filter(f).reduce((a, r) => a + Number(r.usd), 0));

  // Meses del período, con ingresos, egresos y saldo acumulado
  const months = [];
  let cursor = from.slice(0, 7);
  const last = to.slice(0, 7);
  let running = 0;
  while (cursor <= last) {
    const income = sum((r) => r.month === cursor && r.direction === "INGRESO");
    const expense = sum((r) => r.month === cursor && r.direction === "EGRESO");
    running += income - expense;
    months.push({ month: cursor, incomeUsd: income, expenseUsd: expense, netUsd: r2(income - expense), cumulativeUsd: r2(running) });
    const [y, m] = cursor.split("-").map(Number);
    cursor = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    if (months.length > 120) break;
  }

  const labels = { ...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES };
  const byCategory = {};
  for (const r of txs) {
    const key = `${r.direction}:${r.category}`;
    byCategory[key] ??= { direction: r.direction, category: r.category, label: labels[r.category]?.label ?? r.category, usd: 0 };
    byCategory[key].usd = r2(byCategory[key].usd + Number(r.usd));
  }
  const byActivity = Object.fromEntries(
    ["GANADERIA", "AGRICULTURA", "GENERAL"].map((a) => [
      a,
      { incomeUsd: sum((r) => r.activity === a && r.direction === "INGRESO"), expenseUsd: sum((r) => r.activity === a && r.direction === "EGRESO") },
    ]),
  );

  // Margen ganadero con diferencia de inventario
  const valuations = await getValuations(farmId);
  const valuation = new Map(valuations.map((v) => [v.categoryId, v.usdPerHead]));
  const [stockStart, stockEnd] = await Promise.all([
    stockByCategory(farmId, localDayStart(from)),
    stockByCategory(farmId, localDayStart(addDays(to, 1))),
  ]);
  const livestock = livestockMargin({
    salesUsd: sum((r) => r.category === "VENTA_HACIENDA"),
    purchasesUsd: sum((r) => r.category === "COMPRA_HACIENDA"),
    expensesUsd: sum((r) => r.activity === "GANADERIA" && r.direction === "EGRESO" && r.category !== "COMPRA_HACIENDA"),
    stockStart,
    stockEnd,
    valuation,
  });
  const names = new Map(valuations.map((v) => [v.categoryId, v.name]));
  livestock.missingValuations = livestock.missingValuations.map((id) => names.get(id));
  livestock.rows = livestock.rows.map((r) => ({ ...r, name: names.get(r.categoryId) }));
  const [[area]] = await pool.query(
    "SELECT COALESCE(SUM(surface_ha), 0) AS ha FROM paddocks WHERE farm_id = ? AND is_active = 1 AND paddock_type <> 'PARCELA'",
    [farmId],
  );
  livestock.surfaceHa = Number(area.ha);
  livestock.marginPerHaUsd = area.ha > 0 ? r2(livestock.marginUsd / Number(area.ha)) : null;

  const [pending] = await pool.query(
    `SELECT direction, SUM(amount_usd) AS usd, SUM(CASE WHEN due_date < CURDATE() THEN amount_usd ELSE 0 END) AS overdue
     FROM financial_transactions WHERE farm_id = ? AND is_voided = 0 AND status = 'PENDIENTE' GROUP BY direction`,
    [farmId],
  );
  const pend = (d) => pending.find((p) => p.direction === d);

  return {
    period: { from, to },
    totals: { incomeUsd: sum((r) => r.direction === "INGRESO"), expenseUsd: sum((r) => r.direction === "EGRESO"), netUsd: r2(sum((r) => r.direction === "INGRESO") - sum((r) => r.direction === "EGRESO")) },
    months,
    byCategory: Object.values(byCategory).sort((a, b) => b.usd - a.usd),
    byActivity,
    livestock,
    agriculture: await getGrossMargins(farmId),
    pending: {
      payableUsd: r2(Number(pend("EGRESO")?.usd ?? 0)),
      payableOverdueUsd: r2(Number(pend("EGRESO")?.overdue ?? 0)),
      receivableUsd: r2(Number(pend("INGRESO")?.usd ?? 0)),
      receivableOverdueUsd: r2(Number(pend("INGRESO")?.overdue ?? 0)),
    },
  };
}
