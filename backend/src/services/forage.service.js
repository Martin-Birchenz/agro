/**
 * Cadena forrajera: oferta mensual de forraje (potreros × curva de crecimiento
 * × eficiencia de cosecha), reservas (galpón y planificadas), demanda según la
 * proyección del rodeo y balance mes a mes.
 *
 * Todo es estimación: las curvas son de referencia y cada campo las ajusta.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { kgPerUnit } from "./feeding.service.js";
import { getProjection } from "./projection.service.js";
import { localToday } from "./summary.service.js";

export const EV_INTAKE_KG_MS_DAY = 10; // mismo criterio que pastoreo y franja diaria
const parseJson = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const r0 = (n) => Math.round(n);
const addMonths = (ym, n) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const daysIn = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// ---------------------------------------------------------------------------
// Curvas
// ---------------------------------------------------------------------------

export async function listCurves(farmId) {
  const [rows] = await pool.query(
    `SELECT id, farm_id, name, resource_type, monthly_growth, notes
     FROM forage_curves WHERE is_active = 1 AND (farm_id IS NULL OR farm_id = ?)
     ORDER BY farm_id IS NULL, resource_type, name`,
    [farmId],
  );
  return rows.map((r) => ({ ...r, isReference: r.farm_id === null, monthly_growth: parseJson(r.monthly_growth).map(Number) }));
}

export async function saveCurve(farmId, data, userId, curveId = null) {
  if (curveId) {
    const [[c]] = await pool.query("SELECT farm_id FROM forage_curves WHERE id = ? AND is_active = 1", [curveId]);
    if (!c) throw new DomainError("Curva no encontrada", 404);
    if (c.farm_id !== farmId) throw new DomainError("Las curvas de referencia no se editan: creá una copia", 422);
    await pool.query("UPDATE forage_curves SET name = ?, resource_type = ?, monthly_growth = ?, notes = ? WHERE id = ?", [
      data.name,
      data.resourceType,
      JSON.stringify(data.monthlyGrowth),
      data.notes ?? null,
      curveId,
    ]);
    return curveId;
  }
  const [r] = await pool.query(
    "INSERT INTO forage_curves (farm_id, name, resource_type, monthly_growth, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)",
    [farmId, data.name, data.resourceType, JSON.stringify(data.monthlyGrowth), data.notes ?? null, userId],
  );
  return r.insertId;
}

export async function deleteCurve(farmId, curveId) {
  const [[c]] = await pool.query("SELECT farm_id FROM forage_curves WHERE id = ? AND is_active = 1", [curveId]);
  if (!c || c.farm_id !== farmId) throw new DomainError("Curva no encontrada", 404);
  // Los potreros que la usaban vuelven a la curva de referencia de su recurso
  await pool.query("UPDATE paddocks SET forage_curve_id = NULL WHERE forage_curve_id = ?", [curveId]);
  await pool.query("UPDATE forage_curves SET is_active = 0 WHERE id = ?", [curveId]);
}

/** Una curva es asignable a un potrero si es de referencia o del mismo campo. */
export async function assertCurveUsable(farmId, curveId, conn = pool) {
  if (!curveId) return;
  const [[c]] = await conn.query("SELECT farm_id FROM forage_curves WHERE id = ? AND is_active = 1", [curveId]);
  if (!c || (c.farm_id !== null && c.farm_id !== farmId)) throw new DomainError("Curva de crecimiento inexistente", 422);
}

// ---------------------------------------------------------------------------
// Reservas planificadas
// ---------------------------------------------------------------------------

export async function listReservePlans(farmId) {
  const [rows] = await pool.query(
    `SELECT rp.id, rp.name, rp.reserve_type, rp.available_month, rp.dm_kg, rp.plot_id, p.name AS plot_name, rp.notes
     FROM forage_reserve_plans rp LEFT JOIN agricultural_plots p ON p.id = rp.plot_id
     WHERE rp.farm_id = ? AND rp.is_active = 1 ORDER BY rp.available_month, rp.name`,
    [farmId],
  );
  return rows.map((r) => ({ ...r, dm_kg: Number(r.dm_kg) }));
}

export async function createReservePlan(data, userId) {
  if (data.plotId) {
    const [[plot]] = await pool.query("SELECT farm_id FROM agricultural_plots WHERE id = ?", [data.plotId]);
    if (!plot || plot.farm_id !== data.farmId) throw new DomainError("El lote no es de este establecimiento", 422);
  }
  const [r] = await pool.query(
    `INSERT INTO forage_reserve_plans (farm_id, name, reserve_type, available_month, dm_kg, plot_id, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.farmId, data.name, data.reserveType, data.availableMonth, data.dmKg, data.plotId ?? null, data.notes ?? null, userId],
  );
  return r.insertId;
}

export async function deleteReservePlan(planId) {
  await pool.query("UPDATE forage_reserve_plans SET is_active = 0 WHERE id = ?", [planId]);
}

// ---------------------------------------------------------------------------
// Balance
// ---------------------------------------------------------------------------

/** Reservas en el galpón hoy, en kg MS (insumos de alimento en kg o tn con % MS). */
async function currentReserves(farmId) {
  const [rows] = await pool.query(
    `SELECT id, name, category, unit_of_measure, current_quantity, dry_matter_percent
     FROM stock_items WHERE farm_id = ? AND category IN ('RACION','GRANO','FORRAJE') AND current_quantity > 0`,
    [farmId],
  );
  const items = [];
  const skipped = [];
  for (const r of rows) {
    const factor = kgPerUnit(r.unit_of_measure);
    if (factor === null || r.dry_matter_percent === null) {
      skipped.push(r.name);
      continue;
    }
    items.push({ id: r.id, name: r.name, category: r.category, dmKg: r0(Number(r.current_quantity) * factor * (Number(r.dry_matter_percent) / 100)) });
  }
  return { items, skipped, totalDmKg: items.reduce((a, i) => a + i.dmKg, 0) };
}

/**
 * Balance mensual. Función pura.
 * - paddocks: [{ id, name, surfaceHa, efficiency, curve: { name, resourceType, growth[12] } }]
 * - demandByMonth: Map 'YYYY-MM' → { ev, real }
 */
export function computeBudget({ startYm, months, paddocks, demandByMonth, reservesNowKg, plannedReserves }) {
  let pool = reservesNowKg;
  const out = [];
  for (let i = 0; i < months; i += 1) {
    const ym = addMonths(startYm, i);
    const cm = Number(ym.slice(5, 7));
    const days = daysIn(ym);
    const byResource = {};
    let supply = 0;
    for (const p of paddocks) {
      const kg = p.curve.growth[cm - 1] * days * p.surfaceHa * (p.efficiency / 100);
      byResource[p.curve.resourceType] = (byResource[p.curve.resourceType] ?? 0) + kg;
      supply += kg;
    }
    const planned = plannedReserves.filter((r) => r.available_month === ym).reduce((a, r) => a + r.dm_kg, 0);
    pool += planned;
    const d = demandByMonth.get(ym) ?? { ev: 0, estimated: true };
    const demand = d.ev * EV_INTAKE_KG_MS_DAY * days;
    const balance = supply - demand;
    let reservesUsed = 0;
    if (balance < 0) {
      reservesUsed = Math.min(pool, -balance);
      pool -= reservesUsed;
    }
    out.push({
      month: ym,
      days,
      supplyByResource: Object.fromEntries(Object.entries(byResource).map(([k, v]) => [k, r0(v)])),
      supply: r0(supply),
      plannedReserves: r0(planned),
      ev: Math.round(d.ev * 10) / 10,
      demand: r0(demand),
      balance: r0(balance),
      reservesUsed: r0(reservesUsed),
      reservesLeft: r0(pool),
      uncovered: r0(balance < 0 ? -balance - reservesUsed : 0),
    });
  }
  return out;
}

export async function getForageBudget(farmId, { months = 12, scenarioParams }) {
  const startYm = localToday().slice(0, 7);
  const curves = await listCurves(farmId);
  const byId = new Map(curves.map((c) => [c.id, c]));
  const reference = new Map();
  for (const c of curves.filter((x) => x.isReference)) if (!reference.has(c.resource_type)) reference.set(c.resource_type, c);

  const [rows] = await pool.query(
    `SELECT id, name, surface_ha, resource_type, resource_detail, forage_curve_id, grazing_efficiency_percent
     FROM paddocks
     WHERE farm_id = ? AND is_active = 1 AND paddock_type = 'POTRERO'
     ORDER BY name`,
    [farmId],
  );
  const paddocks = [];
  const excluded = [];
  for (const p of rows) {
    const curve = (p.forage_curve_id && byId.get(p.forage_curve_id)) || (p.resource_type && reference.get(p.resource_type));
    if (!curve) {
      excluded.push({ id: p.id, name: p.name, surfaceHa: Number(p.surface_ha) });
      continue;
    }
    paddocks.push({
      id: p.id,
      name: p.name,
      surfaceHa: Number(p.surface_ha),
      efficiency: Number(p.grazing_efficiency_percent),
      resourceType: p.resource_type,
      resourceDetail: p.resource_detail,
      curveId: curve.id,
      curveAssigned: Boolean(p.forage_curve_id),
      curve: { name: curve.name, resourceType: curve.resource_type, growth: curve.monthly_growth },
    });
  }

  // Demanda: EV de la proyección del rodeo, mes a mes; el mes actual con el stock de hoy
  const projection = await getProjection(farmId, { ...scenarioParams, horizonMonths: Math.max(months, scenarioParams.horizonMonths ?? 0) });
  const demandByMonth = new Map([[startYm, { ev: projection.start.ev, estimated: false }]]);
  for (const m of projection.months) demandByMonth.set(m.month, { ev: m.ev, estimated: true });

  const reserves = await currentReserves(farmId);
  const plannedReserves = await listReservePlans(farmId);
  const budget = computeBudget({ startYm, months, paddocks, demandByMonth, reservesNowKg: reserves.totalDmKg, plannedReserves });

  return {
    startMonth: startYm,
    months: budget,
    paddocks: paddocks.map((p) => ({
      ...p,
      monthly: budget.map((m) => {
        const cm = Number(m.month.slice(5, 7));
        return { month: m.month, growth: p.curve.growth[cm - 1], dmKg: r0(p.curve.growth[cm - 1] * m.days * p.surfaceHa * (p.efficiency / 100)) };
      }),
    })),
    excluded,
    reserves,
    plannedReserves,
    totals: {
      supply: budget.reduce((a, m) => a + m.supply, 0),
      demand: budget.reduce((a, m) => a + m.demand, 0),
      deficitMonths: budget.filter((m) => m.balance < 0).length,
      uncovered: budget.reduce((a, m) => a + m.uncovered, 0),
    },
    intakeKgMsPerEvDay: EV_INTAKE_KG_MS_DAY,
  };
}
