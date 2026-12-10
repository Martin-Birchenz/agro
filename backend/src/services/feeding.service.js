/**
 * Alimentación: dietas, cargas de mixer y reservas.
 *
 * - Una dieta es una mezcla de insumos del galpón en % tal cual (suma 100).
 * - Una carga de mixer descuenta cada ingrediente del galpón (movimiento
 *   MIXER), se reparte entre lotes (consumo por lote) y queda en la bitácora.
 *   El % de MS y el costo por kg se calculan y guardan al cargar, así los
 *   indicadores históricos no cambian si después cambia el precio.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { applyStockMovement } from "./admin.service.js";
import { insertEventRow } from "./event.service.js";

const fail = (message, status = 422) => new DomainError(message, status);
export const FEED_CATEGORIES = ["RACION", "GRANO", "FORRAJE"];

/** Kilos por unidad del insumo. Solo se aceptan insumos medidos en kg o tn. */
export function kgPerUnit(unit) {
  const u = String(unit).trim().toLowerCase();
  if (["kg", "kgs", "kilo", "kilos"].includes(u)) return 1;
  if (["tn", "t", "ton", "tonelada", "toneladas"].includes(u)) return 1000;
  return null;
}

/** % MS y costo por kg tal cual de una mezcla. Devuelve null si falta algún dato. */
export function mixComposition(parts) {
  const total = parts.reduce((acc, p) => acc + p.kg, 0);
  if (total <= 0) return { dryMatterPercent: null, costPerKgUsd: null };
  const allDm = parts.every((p) => p.dryMatterPercent !== null && p.dryMatterPercent !== undefined);
  const dm = allDm ? parts.reduce((acc, p) => acc + p.kg * p.dryMatterPercent, 0) / total : null;
  const cost = parts.reduce((acc, p) => acc + p.kg * (p.costPerKgUsd ?? 0), 0) / total;
  return {
    dryMatterPercent: dm === null ? null : Number(dm.toFixed(2)),
    costPerKgUsd: Number(cost.toFixed(4)),
  };
}

async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

/** Valida que los ingredientes sean insumos de alimentación del campo, en kg o tn, y sumen 100 %. */
async function validateIngredients(conn, farmId, ingredients) {
  const ids = ingredients.map((i) => i.stockItemId);
  if (new Set(ids).size !== ids.length) throw fail("Un insumo está repetido en la dieta");
  const sum = ingredients.reduce((acc, i) => acc + i.proportionPct, 0);
  if (Math.abs(sum - 100) > 0.05) {
    throw fail(`Las proporciones deben sumar 100 % (suman ${sum.toFixed(2)} %)`);
  }
  const [items] = await conn.query(
    "SELECT id, farm_id, name, category, unit_of_measure FROM stock_items WHERE id IN (?)",
    [ids],
  );
  for (const id of ids) {
    const item = items.find((x) => x.id === id);
    if (!item || item.farm_id !== farmId) throw fail("Un insumo no pertenece a este establecimiento");
    if (!FEED_CATEGORIES.includes(item.category)) {
      throw fail(`"${item.name}" no es un insumo de alimentación (ración, grano o forraje)`);
    }
    if (!kgPerUnit(item.unit_of_measure)) {
      throw fail(`"${item.name}" se mide en ${item.unit_of_measure}: para usarlo en dietas debe medirse en kg o tn`);
    }
  }
}

async function loadDietIngredients(conn, dietIds) {
  if (dietIds.length === 0) return [];
  const [rows] = await conn.query(
    `SELECT di.diet_id, di.stock_item_id, di.proportion_pct, di.position,
            s.name, s.unit_of_measure, s.current_quantity, s.cost_per_unit_usd, s.dry_matter_percent
     FROM diet_ingredients di JOIN stock_items s ON s.id = di.stock_item_id
     WHERE di.diet_id IN (?) ORDER BY di.position, di.id`,
    [dietIds],
  );
  return rows.map((r) => {
    const factor = kgPerUnit(r.unit_of_measure) ?? 1;
    return {
      ...r,
      proportion_pct: Number(r.proportion_pct),
      cost_per_kg_usd: Number(r.cost_per_unit_usd) / factor,
      available_kg: Number(r.current_quantity) * factor,
      dry_matter_percent: r.dry_matter_percent === null ? null : Number(r.dry_matter_percent),
    };
  });
}

export async function listDiets(farmId, { includeInactive = false } = {}) {
  const [diets] = await pool.query(
    `SELECT id, farm_id, name, description, is_active, updated_at FROM diets
     WHERE farm_id = ? ${includeInactive ? "" : "AND is_active = 1"} ORDER BY is_active DESC, name`,
    [farmId],
  );
  const ingredients = await loadDietIngredients(pool, diets.map((d) => d.id));
  return diets.map((d) => {
    const own = ingredients.filter((i) => i.diet_id === d.id);
    const composition = mixComposition(
      own.map((i) => ({ kg: i.proportion_pct, dryMatterPercent: i.dry_matter_percent, costPerKgUsd: i.cost_per_kg_usd })),
    );
    return { ...d, ingredients: own, ...composition };
  });
}

export async function saveDiet(data, userId, dietId = null) {
  return withTransaction(async (conn) => {
    await validateIngredients(conn, data.farmId, data.ingredients);
    let id = dietId;
    if (id) {
      const [[diet]] = await conn.query("SELECT farm_id FROM diets WHERE id = ? FOR UPDATE", [id]);
      if (!diet || diet.farm_id !== data.farmId) throw fail("Dieta no encontrada", 404);
      await conn.query("UPDATE diets SET name = ?, description = ?, is_active = ? WHERE id = ?", [
        data.name,
        data.description ?? null,
        data.isActive === false ? 0 : 1,
        id,
      ]);
      await conn.query("DELETE FROM diet_ingredients WHERE diet_id = ?", [id]);
    } else {
      const [r] = await conn.query(
        "INSERT INTO diets (farm_id, name, description, created_by) VALUES (?, ?, ?, ?)",
        [data.farmId, data.name, data.description ?? null, userId],
      );
      id = r.insertId;
    }
    let position = 0;
    for (const i of data.ingredients) {
      await conn.query(
        "INSERT INTO diet_ingredients (diet_id, stock_item_id, proportion_pct, position) VALUES (?, ?, ?, ?)",
        [id, i.stockItemId, i.proportionPct, position++],
      );
    }
    return { id };
  });
}

/**
 * Registra una carga de mixer: descuenta los ingredientes, reparte los kilos
 * entre lotes y deja el evento en la bitácora.
 */
export async function createFeedLoad(data, userId) {
  return withTransaction(async (conn) => {
    const [[diet]] = await conn.query("SELECT id, farm_id, name, is_active FROM diets WHERE id = ?", [data.dietId]);
    if (!diet || diet.farm_id !== data.farmId) throw fail("Dieta no encontrada", 404);
    if (!diet.is_active) throw fail(`La dieta "${diet.name}" está inactiva`);

    const ingredients = await loadDietIngredients(conn, [diet.id]);
    const overrides = new Map((data.items ?? []).map((i) => [i.stockItemId, i.actualKg]));
    for (const stockItemId of overrides.keys()) {
      if (!ingredients.some((i) => i.stock_item_id === stockItemId)) {
        throw fail("Hay un ingrediente que no forma parte de la dieta");
      }
    }

    const lines = ingredients.map((i) => {
      const planned = Number(((data.totalKg * i.proportion_pct) / 100).toFixed(2));
      return {
        ...i,
        plannedKg: planned,
        actualKg: Number((overrides.get(i.stock_item_id) ?? planned).toFixed(2)),
      };
    });
    const totalActual = Number(lines.reduce((acc, l) => acc + l.actualKg, 0).toFixed(2));
    if (totalActual <= 0) throw fail("La carga no tiene kilos");

    // Reparto entre lotes
    const groupIds = data.deliveries.map((d) => d.groupId);
    if (new Set(groupIds).size !== groupIds.length) throw fail("Un lote está repetido en el reparto");
    const [groups] = await conn.query("SELECT id, farm_id, name, is_active FROM herd_groups WHERE id IN (?)", [groupIds]);
    for (const d of data.deliveries) {
      const g = groups.find((x) => x.id === d.groupId);
      if (!g || g.farm_id !== data.farmId) throw fail("Un lote del reparto no pertenece a este establecimiento");
      if (!g.is_active) throw fail(`El lote "${g.name}" está inactivo`);
    }
    const delivered = data.deliveries.reduce((acc, d) => acc + d.kg, 0);
    if (delivered > totalActual * 1.001) {
      throw fail(`Se reparten ${delivered.toLocaleString("es-AR")} kg pero la carga tiene ${totalActual.toLocaleString("es-AR")} kg`);
    }

    const composition = mixComposition(
      lines.map((l) => ({ kg: l.actualKg, dryMatterPercent: l.dry_matter_percent, costPerKgUsd: l.cost_per_kg_usd })),
    );
    const [load] = await conn.query(
      `INSERT INTO feed_loads (farm_id, diet_id, loaded_at, total_kg, dry_matter_percent, cost_per_kg_usd, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.farmId,
        diet.id,
        new Date(data.loadedAt),
        totalActual,
        composition.dryMatterPercent,
        composition.costPerKgUsd,
        data.notes ?? null,
        userId,
      ],
    );
    const loadId = load.insertId;

    for (const l of lines) {
      await conn.query(
        `INSERT INTO feed_load_items (feed_load_id, stock_item_id, planned_kg, actual_kg, dry_matter_percent, cost_per_kg_usd)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [loadId, l.stock_item_id, l.plannedKg, l.actualKg, l.dry_matter_percent, l.cost_per_kg_usd],
      );
      if (l.actualKg > 0) {
        const factor = kgPerUnit(l.unit_of_measure);
        await applyStockMovement(conn, {
          stockItemId: l.stock_item_id,
          delta: -Number((l.actualKg / factor).toFixed(2)),
          movementType: "MIXER",
          reason: `Carga de mixer #${loadId} (${diet.name})`,
          feedLoadId: loadId,
          userId,
        });
      }
    }
    for (const d of data.deliveries) {
      await conn.query("INSERT INTO feed_load_deliveries (feed_load_id, group_id, kg) VALUES (?, ?, ?)", [
        loadId,
        d.groupId,
        d.kg,
      ]);
    }

    const eventId = await insertEventRow(
      conn,
      data.farmId,
      "MIXER",
      data.loadedAt,
      {
        group_id: data.deliveries.length === 1 ? data.deliveries[0].groupId : null,
        value_numeric: totalActual,
        value_unit: "kg",
        description: data.notes ?? null,
        details: {
          stage: "SUMINISTRO",
          diet: diet.name,
          feedLoadId: loadId,
          deliveries: data.deliveries.map((d) => ({
            groupId: d.groupId,
            group: groups.find((g) => g.id === d.groupId).name,
            kg: d.kg,
          })),
        },
      },
      { userId, source: "SISTEMA" },
    );
    await conn.query("UPDATE feed_loads SET event_id = ? WHERE id = ?", [eventId, loadId]);

    return { id: loadId, totalKg: totalActual, ...composition };
  });
}

/** Anula una carga: devuelve los insumos al galpón y anula su evento. */
export async function voidFeedLoad(loadId, reason, userId) {
  return withTransaction(async (conn) => {
    const [[load]] = await conn.query("SELECT * FROM feed_loads WHERE id = ? FOR UPDATE", [loadId]);
    if (!load) throw fail("Carga no encontrada", 404);
    if (load.is_voided) throw fail("La carga ya estaba anulada", 409);

    const [items] = await conn.query(
      `SELECT fi.stock_item_id, fi.actual_kg, s.unit_of_measure
       FROM feed_load_items fi JOIN stock_items s ON s.id = fi.stock_item_id WHERE fi.feed_load_id = ?`,
      [loadId],
    );
    for (const i of items) {
      if (Number(i.actual_kg) <= 0) continue;
      await applyStockMovement(conn, {
        stockItemId: i.stock_item_id,
        delta: Number((Number(i.actual_kg) / (kgPerUnit(i.unit_of_measure) ?? 1)).toFixed(2)),
        movementType: "AJUSTE",
        reason: `Anulación de la carga de mixer #${loadId}`,
        feedLoadId: loadId,
        userId,
      });
    }
    await conn.query(
      "UPDATE feed_loads SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?",
      [reason, userId, loadId],
    );
    if (load.event_id) {
      await conn.query(
        "UPDATE events SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?",
        [`Carga de mixer anulada: ${reason}`, userId, load.event_id],
      );
    }
    return { id: loadId, voided: true };
  });
}

export async function listFeedLoads(farmId, limit = 100) {
  const [loads] = await pool.query(
    `SELECT fl.id, fl.loaded_at, fl.total_kg, fl.dry_matter_percent, fl.cost_per_kg_usd, fl.notes,
            fl.is_voided, fl.voided_reason, d.name AS diet_name, u.full_name AS created_by_name
     FROM feed_loads fl
     JOIN diets d ON d.id = fl.diet_id
     LEFT JOIN users u ON u.id = fl.created_by
     WHERE fl.farm_id = ?
     ORDER BY fl.loaded_at DESC, fl.id DESC LIMIT ?`,
    [farmId, limit],
  );
  if (loads.length === 0) return [];
  const ids = loads.map((l) => l.id);
  const [deliveries] = await pool.query(
    `SELECT fd.feed_load_id, fd.group_id, fd.kg, g.name AS group_name
     FROM feed_load_deliveries fd JOIN herd_groups g ON g.id = fd.group_id WHERE fd.feed_load_id IN (?)`,
    [ids],
  );
  const [items] = await pool.query(
    `SELECT fi.feed_load_id, fi.stock_item_id, fi.planned_kg, fi.actual_kg, s.name
     FROM feed_load_items fi JOIN stock_items s ON s.id = fi.stock_item_id WHERE fi.feed_load_id IN (?)`,
    [ids],
  );
  return loads.map((l) => ({
    ...l,
    deliveries: deliveries.filter((d) => d.feed_load_id === l.id),
    items: items.filter((i) => i.feed_load_id === l.id),
  }));
}

/**
 * Reservas de alimento con días de autonomía, según el consumo por mixer de
 * los últimos `days` días.
 */
export async function getFeedReserves(farmId, days = 14) {
  const [items] = await pool.query(
    `SELECT s.id, s.name, s.category, s.unit_of_measure, s.current_quantity, s.min_quantity_alert,
            s.cost_per_unit_usd, s.dry_matter_percent,
            COALESCE((
              SELECT -SUM(m.quantity_delta) FROM stock_movements m
              WHERE m.stock_item_id = s.id AND m.movement_type = 'MIXER'
                AND m.created_at >= UTC_TIMESTAMP() - INTERVAL ? DAY
            ), 0) AS used_in_window
     FROM stock_items s
     WHERE s.farm_id = ? AND s.category IN (?)
     ORDER BY s.category, s.name`,
    [days, farmId, FEED_CATEGORIES],
  );
  return items.map((i) => {
    const dailyUse = Number(i.used_in_window) / days;
    return {
      ...i,
      daily_use: Number(dailyUse.toFixed(3)),
      autonomy_days: dailyUse > 0 ? Math.floor(Number(i.current_quantity) / dailyUse) : null,
      usable_in_diets: kgPerUnit(i.unit_of_measure) !== null,
    };
  });
}
