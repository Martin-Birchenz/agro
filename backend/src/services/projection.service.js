/**
 * Proyección del rodeo: simula mes a mes la evolución del stock a partir del
 * stock real de hoy y de los parámetros de un escenario (servicio, preñez,
 * pariciones, destete, reposición, refugo, mortandad, ventas y compras).
 *
 * Trabaja con cohortes (grupo, sexo, edad, cabezas, meses a parir, meses a
 * vender). Las cabezas se llevan con decimales y se redondean al mostrar.
 * Todo resultado es una estimación: la pantalla lo distingue de los datos reales.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { STOCK_GROUPS, monthlyEvolution, localToday } from "./summary.service.js";

export const DEFAULT_PARAMS = {
  horizonMonths: 24,
  serviceStartMonth: 11, // noviembre
  serviceMonths: 3,
  pregnancyRate: 85, // % de preñez al tacto
  gestationLoss: 4, // % de pérdidas entre tacto y parto
  calfMortality: 5, // % de mortandad de terneros hasta el destete
  weaningAgeMonths: 6,
  cowCullRate: 8, // % de vacas preñadas que pasan a CUT (último ternero) en cada tacto
  sellEmptyCows: true,
  emptySaleDelayMonths: 2, // meses entre el fin del servicio y la venta de las vacías
  replacementRate: 25, // vaquillonas retenidas por año, en % de las vacas
  heiferServiceAgeMonths: 24, // edad a la primera entorada
  maleSaleAgeMonths: 7,
  heiferSaleAgeMonths: 7,
  fatteningSaleMonths: 4, // meses hasta vender la hacienda de engorde actual
  adultMortality: 2, // % anual
  youngMortality: 3, // % anual (recría y reposición)
  bullRatio: 3, // toros cada 100 vientres en servicio
  purchases: [], // [{ month: 'YYYY-MM', group: 'RECRIA'|'VACA_MADRE'|..., sex: 'MACHO'|'HEMBRA', ageMonths, heads }]
  extraSales: [], // [{ month: 'YYYY-MM', group, heads }]
};

/** EV por grupo (mismos coeficientes que las categorías de referencia). */
const EV = {
  VACA_MADRE: 1.0,
  CUT: 0.85,
  REPOSICION: 0.75,
  CRIA_AL_PIE: 0, // incluido en la vaca
  RECRIA: 0.65,
  ENGORDE: 0.8,
  TORO: 1.3,
  OTRO: 0.8,
};

const YOUNG = new Set(["RECRIA", "REPOSICION"]);
const monthlyRate = (annualPct, months = 12) => 1 - (1 - annualPct / 100) ** (1 / months);
const addMonths = (ym, n) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const calMonth = (ym) => Number(ym.slice(5, 7));
const r1 = (n) => Math.round(n * 10) / 10;

/** Meses desde `fromCm` hasta el mes calendario `toCm` (1 a 12, 0 si es el mismo). */
const monthsUntil = (fromCm, toCm) => (toCm - fromCm + 12) % 12;

/**
 * Cohortes iniciales a partir del stock real por categoría.
 * stock: [{ categoryName, stockGroup, sex, heads }]
 */
export function initialCohorts(stock, params, currentYm) {
  const p = { ...DEFAULT_PARAMS, ...params };
  const cm = calMonth(currentYm);
  const cohorts = [];
  const add = (c) => c.heads > 0 && cohorts.push({ preg: null, saleIn: null, sex: null, age: 0, ...c });
  // Próxima parición: 9 meses después del inicio del servicio, repartida en los meses de servicio
  const calvingStartCm = ((p.serviceStartMonth + 9 - 1) % 12) + 1;
  const pregnantSplit = (heads, group, extra = {}) => {
    // Si ya empezó la parición (faltan más de 9 meses para la próxima), son las que paren ahora
    let first = monthsUntil(cm, calvingStartCm);
    if (first === 0 || first > 9) first = 1;
    for (let k = 0; k < p.serviceMonths; k += 1) {
      add({ group, sex: "HEMBRA", age: 60, heads: heads / p.serviceMonths, preg: Math.min(9, first + k), ...extra });
    }
  };

  for (const s of stock) {
    const name = s.categoryName.toLowerCase();
    const sexes = s.sex === "MACHO" ? ["MACHO"] : s.sex === "HEMBRA" ? ["HEMBRA"] : ["MACHO", "HEMBRA"];
    const share = s.heads / sexes.length;
    switch (s.stockGroup) {
      case "VACA_MADRE":
        if (name.includes("preñada")) pregnantSplit(s.heads, "VACA_MADRE");
        else if (name.includes("servida")) {
          const pregnant = (s.heads * p.pregnancyRate) / 100;
          pregnantSplit(pregnant, "VACA_MADRE");
          const empty = s.heads - pregnant;
          if (p.sellEmptyCows) add({ group: "CUT", sex: "HEMBRA", age: 60, heads: empty, saleIn: p.emptySaleDelayMonths });
          else add({ group: "VACA_MADRE", sex: "HEMBRA", age: 60, heads: empty });
        } else if (name.includes("vacía") && p.sellEmptyCows) {
          add({ group: "CUT", sex: "HEMBRA", age: 60, heads: s.heads, saleIn: p.emptySaleDelayMonths });
        } else add({ group: "VACA_MADRE", sex: "HEMBRA", age: 60, heads: s.heads });
        break;
      case "CUT":
        add({ group: "CUT", sex: "HEMBRA", age: 84, heads: s.heads, saleIn: p.emptySaleDelayMonths });
        break;
      case "REPOSICION":
        add({ group: "REPOSICION", sex: "HEMBRA", age: name.includes("2-3") ? 27 : 15, heads: s.heads });
        break;
      case "CRIA_AL_PIE":
        for (const sex of sexes) add({ group: "CRIA_AL_PIE", sex, age: 3, heads: share });
        break;
      case "RECRIA":
        for (const sex of sexes) add({ group: "RECRIA", sex, age: name.includes("1-2") ? 18 : 8, heads: share });
        break;
      case "ENGORDE":
        for (const sex of sexes) add({ group: "ENGORDE", sex, age: 26, heads: share, saleIn: p.fatteningSaleMonths });
        break;
      case "TORO":
        add({ group: "TORO", sex: "MACHO", age: 48, heads: s.heads });
        break;
      default:
        for (const sex of sexes) add({ group: "OTRO", sex, age: 36, heads: share });
    }
  }
  return cohorts;
}

const sumGroups = (cohorts) => {
  const out = Object.fromEntries(STOCK_GROUPS.map((g) => [g, 0]));
  for (const c of cohorts) out[c.group] += c.heads;
  return out;
};
const evOf = (groups) => Object.entries(groups).reduce((a, [g, h]) => a + h * EV[g], 0);

/** Simula `horizonMonths` meses desde `startYm` (el mes actual, que es "hoy"). Función pura. */
export function projectHerd(cohortsIn, params, startYm) {
  const p = { ...DEFAULT_PARAMS, ...params };
  let cohorts = cohortsIn.map((c) => ({ ...c }));
  const serviceEndCm = ((p.serviceStartMonth + p.serviceMonths - 2) % 12) + 1;
  const adultRate = monthlyRate(p.adultMortality);
  const youngRate = monthlyRate(p.youngMortality);
  const calfRate = monthlyRate(p.calfMortality, p.weaningAgeMonths);
  let replacementQuota = (sumGroups(cohorts).VACA_MADRE * p.replacementRate) / 100;

  const initialGroups = sumGroups(cohorts);
  const months = [];
  for (let i = 1; i <= p.horizonMonths; i += 1) {
    const ym = addMonths(startYm, i);
    const cm = calMonth(ym);
    const ev = { births: 0, weaned: 0, deaths: 0, sales: 0, purchases: 0, toReplacement: 0, toCows: 0, toCut: 0, pregnant: 0, empty: 0 };
    const salesByGroup = {};
    const sell = (c, heads) => {
      ev.sales += heads;
      salesByGroup[c.group] = (salesByGroup[c.group] ?? 0) + heads;
      c.heads -= heads;
    };

    // 1. Edad, mortandad y cuentas regresivas
    for (const c of cohorts) {
      c.age += 1;
      const rate = c.group === "CRIA_AL_PIE" ? calfRate : YOUNG.has(c.group) ? youngRate : adultRate;
      const dead = c.heads * rate;
      c.heads -= dead;
      ev.deaths += dead;
      if (c.saleIn !== null) c.saleIn -= 1;
    }

    // 2. Pariciones
    const born = [];
    for (const c of cohorts) {
      if (c.preg === null) continue;
      c.preg -= 1;
      if (c.preg === 0) {
        c.preg = null;
        ev.births += c.heads;
        born.push({ group: "CRIA_AL_PIE", sex: "MACHO", age: 0, heads: c.heads / 2, preg: null, saleIn: null });
        born.push({ group: "CRIA_AL_PIE", sex: "HEMBRA", age: 0, heads: c.heads / 2, preg: null, saleIn: null });
      }
    }
    cohorts.push(...born);

    // 3. Destete: machos a recría; hembras a reposición hasta cubrir el cupo, el resto a recría
    const weanedOut = [];
    for (const c of cohorts) {
      if (c.group !== "CRIA_AL_PIE" || c.age < p.weaningAgeMonths || c.heads <= 0) continue;
      ev.weaned += c.heads;
      if (c.sex === "HEMBRA") {
        const keep = Math.min(c.heads, Math.max(0, replacementQuota));
        replacementQuota -= keep;
        ev.toReplacement += keep;
        if (keep > 0) weanedOut.push({ group: "REPOSICION", sex: "HEMBRA", age: c.age, heads: keep, preg: null, saleIn: null });
        if (c.heads - keep > 0) weanedOut.push({ group: "RECRIA", sex: "HEMBRA", age: c.age, heads: c.heads - keep, preg: null, saleIn: null });
      } else weanedOut.push({ group: "RECRIA", sex: c.sex, age: c.age, heads: c.heads, preg: null, saleIn: null });
      c.heads = 0;
    }
    cohorts.push(...weanedOut);

    // 4. Inicio del servicio: cupo de reposición del año y toros necesarios
    if (cm === p.serviceStartMonth) {
      const groups = sumGroups(cohorts);
      replacementQuota = (groups.VACA_MADRE * p.replacementRate) / 100;
      const heifers = cohorts.filter((c) => c.group === "REPOSICION" && c.age >= p.heiferServiceAgeMonths).reduce((a, c) => a + c.heads, 0);
      const needed = ((groups.VACA_MADRE + heifers) * p.bullRatio) / 100;
      if (groups.TORO < needed) {
        const buy = Math.ceil(needed - groups.TORO);
        cohorts.push({ group: "TORO", sex: "MACHO", age: 30, heads: buy, preg: null, saleIn: null });
        ev.purchases += buy;
      }
    }

    // 5. Fin del servicio (diagnóstico): preñadas, vacías y refugo
    if (cm === serviceEndCm) {
      const exposedCows = cohorts.filter((c) => c.group === "VACA_MADRE" && c.preg === null);
      const exposedHeifers = cohorts.filter((c) => c.group === "REPOSICION" && c.age >= p.heiferServiceAgeMonths);
      const exposed = [...exposedCows, ...exposedHeifers].reduce((a, c) => a + c.heads, 0);
      ev.toCows += exposedHeifers.reduce((a, c) => a + c.heads, 0);
      for (const c of [...exposedCows, ...exposedHeifers]) c.heads = 0;
      if (exposed > 0) {
        const pregnant = (exposed * p.pregnancyRate * (1 - p.gestationLoss / 100)) / 100;
        const empty = exposed - pregnant;
        ev.pregnant += pregnant;
        ev.empty += empty;
        // Refugo: una parte de las preñadas pasa a CUT y se vende cuando desteta su ternero
        const culled = (pregnant * p.cowCullRate) / 100;
        ev.toCut += culled;
        for (let k = 0; k < p.serviceMonths; k += 1) {
          const preg = k + 10 - p.serviceMonths;
          cohorts.push({ group: "VACA_MADRE", sex: "HEMBRA", age: 60, heads: (pregnant - culled) / p.serviceMonths, preg, saleIn: null });
          cohorts.push({ group: "CUT", sex: "HEMBRA", age: 84, heads: culled / p.serviceMonths, preg, saleIn: preg + p.weaningAgeMonths });
        }
        if (p.sellEmptyCows) {
          ev.toCut += empty;
          cohorts.push({ group: "CUT", sex: "HEMBRA", age: 60, heads: empty, preg: null, saleIn: p.emptySaleDelayMonths });
        } else cohorts.push({ group: "VACA_MADRE", sex: "HEMBRA", age: 60, heads: empty, preg: null, saleIn: null });
      }
    }

    // 6. Ventas programadas por edad o plazo
    for (const c of cohorts) {
      if (c.heads <= 0) continue;
      if (c.saleIn !== null && c.saleIn <= 0) sell(c, c.heads);
      else if (c.group === "RECRIA" && c.sex === "MACHO" && c.age >= p.maleSaleAgeMonths) sell(c, c.heads);
      else if (c.group === "RECRIA" && c.sex === "HEMBRA" && c.age >= p.heiferSaleAgeMonths) sell(c, c.heads);
    }

    // 7. Compras y ventas adicionales del escenario
    for (const b of p.purchases.filter((x) => x.month === ym)) {
      const group = b.group;
      const isCow = group === "VACA_MADRE";
      cohorts.push({ group, sex: b.sex ?? (isCow || group === "REPOSICION" ? "HEMBRA" : "MACHO"), age: b.ageMonths ?? (isCow ? 48 : 8), heads: b.heads, preg: null, saleIn: group === "ENGORDE" ? p.fatteningSaleMonths : null });
      ev.purchases += b.heads;
    }
    for (const s of p.extraSales.filter((x) => x.month === ym)) {
      let left = s.heads;
      for (const c of cohorts.filter((x) => x.group === s.group && x.heads > 0).sort((a, b) => b.age - a.age)) {
        const take = Math.min(left, c.heads);
        sell(c, take);
        left -= take;
        if (left <= 0) break;
      }
    }

    cohorts = cohorts.filter((c) => c.heads > 1e-6);
    const groups = sumGroups(cohorts);
    months.push({
      month: ym,
      groups: Object.fromEntries(Object.entries(groups).map(([g, h]) => [g, r1(h)])),
      total: r1(Object.values(groups).reduce((a, b) => a + b, 0)),
      ev: r1(evOf(groups)),
      events: Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, r1(v)])),
      salesByGroup: Object.fromEntries(Object.entries(salesByGroup).map(([k, v]) => [k, r1(v)])),
    });
  }

  const totals = {};
  for (const m of months) for (const [k, v] of Object.entries(m.events)) totals[k] = r1((totals[k] ?? 0) + v);
  return {
    start: { month: startYm, groups: Object.fromEntries(Object.entries(initialGroups).map(([g, h]) => [g, r1(h)])), total: r1(Object.values(initialGroups).reduce((a, b) => a + b, 0)), ev: r1(evOf(initialGroups)) },
    months,
    totals,
  };
}

// ---------------------------------------------------------------------------
// Datos reales y escenarios
// ---------------------------------------------------------------------------

/** Stock real de hoy por categoría: lotes (libro de hacienda) + hacienda con caravana. */
export async function currentStock(farmId) {
  const [rows] = await pool.query(
    `SELECT c.id, c.name, c.stock_group, c.sex, SUM(x.heads) AS heads FROM (
       SELECT hm.category_id, SUM(hm.quantity_delta) AS heads
       FROM herd_movements hm
       JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
       JOIN herd_groups g ON g.id = hm.group_id AND g.farm_id = ?
       GROUP BY hm.category_id
       UNION ALL
       SELECT category_id, COUNT(*) FROM animals WHERE farm_id = ? AND is_active = 1 GROUP BY category_id
     ) x JOIN animal_categories c ON c.id = x.category_id
     GROUP BY c.id, c.name, c.stock_group, c.sex
     HAVING heads > 0
     ORDER BY c.sort_order`,
    [farmId, farmId],
  );
  return rows.map((r) => ({ categoryId: r.id, categoryName: r.name, stockGroup: r.stock_group, sex: r.sex, heads: Number(r.heads) }));
}

const parseParams = (v) => (typeof v === "string" ? JSON.parse(v) : v);

export async function listScenarios(farmId) {
  const [rows] = await pool.query(
    "SELECT id, name, params, is_default, updated_at FROM herd_scenarios WHERE farm_id = ? ORDER BY is_default DESC, name",
    [farmId],
  );
  return rows.map((r) => ({ ...r, is_default: Boolean(r.is_default), params: { ...DEFAULT_PARAMS, ...parseParams(r.params) } }));
}

export async function saveScenario(farmId, { name, params, isDefault }, userId, scenarioId = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (isDefault) await conn.query("UPDATE herd_scenarios SET is_default = 0 WHERE farm_id = ?", [farmId]);
    let id = scenarioId;
    if (scenarioId) {
      await conn.query("UPDATE herd_scenarios SET name = ?, params = ?, is_default = ? WHERE id = ?", [name, JSON.stringify(params), isDefault ? 1 : 0, scenarioId]);
    } else {
      const [[count]] = await conn.query("SELECT COUNT(*) AS n FROM herd_scenarios WHERE farm_id = ?", [farmId]);
      const [r] = await conn.query(
        "INSERT INTO herd_scenarios (farm_id, name, params, is_default, created_by) VALUES (?, ?, ?, ?, ?)",
        [farmId, name, JSON.stringify(params), isDefault || count.n === 0 ? 1 : 0, userId],
      );
      id = r.insertId;
    }
    await conn.commit();
    return id;
  } catch (error) {
    await conn.rollback();
    if (error.code === "ER_DUP_ENTRY") throw new DomainError("Ya existe un escenario con ese nombre", 409);
    throw error;
  } finally {
    conn.release();
  }
}

export async function deleteScenario(scenarioId) {
  await pool.query("DELETE FROM herd_scenarios WHERE id = ?", [scenarioId]);
}

export async function scenarioParams(farmId, scenarioId) {
  if (!scenarioId) {
    const [[row]] = await pool.query("SELECT params FROM herd_scenarios WHERE farm_id = ? AND is_default = 1 LIMIT 1", [farmId]);
    return { ...DEFAULT_PARAMS, ...(row ? parseParams(row.params) : {}) };
  }
  const [[row]] = await pool.query("SELECT params FROM herd_scenarios WHERE id = ? AND farm_id = ?", [scenarioId, farmId]);
  if (!row) throw new DomainError("Escenario no encontrado", 404);
  return { ...DEFAULT_PARAMS, ...parseParams(row.params) };
}

/** Proyección completa: historia real (12 meses), stock inicial y meses proyectados. */
export async function getProjection(farmId, params) {
  const today = localToday();
  const currentYm = today.slice(0, 7);
  const stock = await currentStock(farmId);
  const result = projectHerd(initialCohorts(stock, params, currentYm), params, currentYm);
  const [catRows] = await pool.query("SELECT id, name, stock_group, ev_coefficient, sort_order FROM animal_categories");
  const history = await monthlyEvolution(farmId, today, new Map(catRows.map((c) => [c.id, c])), 12);
  return {
    params: { ...DEFAULT_PARAMS, ...params },
    stock,
    history: history.map((h) => ({ month: h.month, groups: h.groups, total: h.total, ev: r1(evOf(h.groups)) })),
    ...result,
  };
}
