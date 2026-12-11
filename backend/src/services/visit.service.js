/**
 * Recorridas veterinarias: alta, edición (con historial de quién modificó),
 * aplicación del conteo de hacienda como recuento y generación de tareas a
 * partir de los "próximos trabajos".
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { createEvent } from "./event.service.js";
import { KIND_LABELS } from "../config/visitLabels.js";

const fail = (message, status = 422) => new DomainError(message, status);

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

/** Verifica que lotes, potreros, lotes agrícolas y categorías sean válidos para el campo. */
async function validateReferences(conn, farmId, items) {
  const collect = (key) => [...new Set(items.map((i) => i[key]).filter(Boolean))];
  const checks = [
    ["groupId", "herd_groups", "lote"],
    ["paddockId", "paddocks", "potrero"],
    ["plotId", "agricultural_plots", "lote agrícola"],
  ];
  for (const [key, table, label] of checks) {
    const ids = collect(key);
    if (ids.length === 0) continue;
    const [rows] = await conn.query(`SELECT id FROM ${table} WHERE id IN (?) AND farm_id = ?`, [ids, farmId]);
    if (rows.length !== ids.length) throw fail(`Hay un ${label} que no pertenece a este establecimiento`);
  }
  const categories = collect("categoryId");
  if (categories.length) {
    const [rows] = await conn.query("SELECT id FROM animal_categories WHERE id IN (?)", [categories]);
    if (rows.length !== categories.length) throw fail("Categoría inexistente");
  }
}

const itemColumns = (item, position) => [
  item.section,
  position,
  item.kind ?? null,
  item.categoryId ?? null,
  item.groupId ?? null,
  item.paddockId ?? null,
  item.plotId ?? null,
  item.label ?? null,
  item.quantity ?? null,
  item.unit ?? null,
  item.surfaceHa ?? null,
  item.plannedDate ?? null,
  item.notes ?? null,
];

async function insertItem(conn, visitId, item, position) {
  await conn.query(
    `INSERT INTO visit_items
     (visit_id, section, position, kind, category_id, group_id, paddock_id, plot_id,
      label, quantity, unit, surface_ha, planned_date, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [visitId, ...itemColumns(item, position)],
  );
}

export async function createVisit(data, userId) {
  return withTransaction(async (conn) => {
    await validateReferences(conn, data.farmId, data.items);
    const [result] = await conn.query(
      `INSERT INTO visits (farm_id, visited_at, visitor_name, status, general_notes, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.farmId,
        new Date(data.visitedAt),
        data.visitorName || null,
        data.status,
        data.generalNotes || null,
        userId,
        userId,
      ],
    );
    let position = 0;
    for (const item of data.items) await insertItem(conn, result.insertId, item, position++);
    return { id: result.insertId };
  });
}

/**
 * Edita una recorrida. Las filas con `id` se actualizan (conservan el vínculo
 * con las tareas generadas), las nuevas se insertan y las que faltan se borran.
 */
export async function updateVisit(visitId, data, userId) {
  return withTransaction(async (conn) => {
    const [[visit]] = await conn.query("SELECT id, farm_id FROM visits WHERE id = ? FOR UPDATE", [visitId]);
    if (!visit) throw fail("Recorrida no encontrada", 404);
    if (visit.farm_id !== data.farmId) throw fail("La recorrida no pertenece a este establecimiento");
    await validateReferences(conn, visit.farm_id, data.items);

    const [existing] = await conn.query("SELECT id FROM visit_items WHERE visit_id = ?", [visitId]);
    const existingIds = new Set(existing.map((r) => r.id));
    const keptIds = new Set();

    let position = 0;
    for (const item of data.items) {
      if (item.id) {
        if (!existingIds.has(item.id)) throw fail("Una fila no pertenece a esta recorrida");
        keptIds.add(item.id);
        await conn.query(
          `UPDATE visit_items SET section = ?, position = ?, kind = ?, category_id = ?, group_id = ?,
             paddock_id = ?, plot_id = ?, label = ?, quantity = ?, unit = ?, surface_ha = ?,
             planned_date = ?, notes = ?
           WHERE id = ?`,
          [...itemColumns(item, position++), item.id],
        );
      } else {
        await insertItem(conn, visitId, item, position++);
      }
    }
    const removed = [...existingIds].filter((itemId) => !keptIds.has(itemId));
    if (removed.length) await conn.query("DELETE FROM visit_items WHERE id IN (?)", [removed]);

    await conn.query(
      `UPDATE visits SET visited_at = ?, visitor_name = ?, status = ?, general_notes = ?, updated_by = ?
       WHERE id = ?`,
      [new Date(data.visitedAt), data.visitorName || null, data.status, data.generalNotes || null, userId, visitId],
    );
    return { id: visitId };
  });
}

export async function getVisit(visitId) {
  const [[visit]] = await pool.query(
    `SELECT v.*, f.name AS farm_name, f.location AS farm_location,
            cu.full_name AS created_by_name, uu.full_name AS updated_by_name
     FROM visits v
     JOIN farms f ON f.id = v.farm_id
     LEFT JOIN users cu ON cu.id = v.created_by
     LEFT JOIN users uu ON uu.id = v.updated_by
     WHERE v.id = ?`,
    [visitId],
  );
  if (!visit) return null;

  const [items] = await pool.query(
    `SELECT i.*, c.name AS category_name, g.name AS group_name, p.name AS paddock_name,
            ap.name AS plot_name, t.id AS task_id, t.status AS task_status
     FROM visit_items i
     LEFT JOIN animal_categories c ON c.id = i.category_id
     LEFT JOIN herd_groups g ON g.id = i.group_id
     LEFT JOIN paddocks p ON p.id = i.paddock_id
     LEFT JOIN agricultural_plots ap ON ap.id = i.plot_id
     LEFT JOIN tasks t ON t.visit_item_id = i.id
     WHERE i.visit_id = ?
     ORDER BY i.position, i.id`,
    [visitId],
  );
  return { ...visit, items };
}

export async function listVisits(farmId, limit) {
  const [rows] = await pool.query(
    `SELECT v.id, v.visited_at, v.visitor_name, v.status, v.stock_applied_at, v.updated_at,
            uu.full_name AS updated_by_name,
            COALESCE((SELECT SUM(quantity) FROM visit_items WHERE visit_id = v.id AND section = 'STOCK'), 0) AS stock_heads,
            (SELECT COUNT(*) FROM visit_items WHERE visit_id = v.id AND section = 'NOVEDADES') AS novedades,
            (SELECT COUNT(*) FROM visit_items WHERE visit_id = v.id AND section IN ('TRABAJO_GANADERO','TRABAJO_AGRICOLA')) AS trabajos,
            (SELECT COUNT(*) FROM tasks WHERE visit_id = v.id AND status IN ('PENDIENTE','EN_CURSO')) AS tareas_abiertas
     FROM visits v
     LEFT JOIN users uu ON uu.id = v.updated_by
     WHERE v.farm_id = ?
     ORDER BY v.visited_at DESC, v.id DESC
     LIMIT ?`,
    [farmId, limit],
  );
  return rows.map((r) => ({
    ...r,
    stock_heads: Number(r.stock_heads),
    novedades: Number(r.novedades),
    trabajos: Number(r.trabajos),
    tareas_abiertas: Number(r.tareas_abiertas),
  }));
}

/**
 * Confirma el conteo de hacienda de la recorrida como recuentos en la
 * bitácora (uno por lote y categoría). Las filas sin lote no se aplican.
 */
export async function applyStockAsRecount(visitId, userId) {
  return withTransaction(async (conn) => {
    const [[visit]] = await conn.query("SELECT * FROM visits WHERE id = ? FOR UPDATE", [visitId]);
    if (!visit) throw fail("Recorrida no encontrada", 404);
    if (visit.stock_applied_at) throw fail("El conteo de esta recorrida ya se aplicó como recuento", 409);

    const [rows] = await conn.query(
      "SELECT id, group_id, category_id, quantity FROM visit_items WHERE visit_id = ? AND section = 'STOCK'",
      [visitId],
    );
    // Solo se aplican las filas completas: lote, categoría y cabezas
    const withGroup = rows.filter((r) => r.group_id && r.category_id && r.quantity !== null);
    if (withGroup.length === 0) {
      throw fail("No hay filas de stock completas: indicá lote, categoría y cabezas para aplicarlas como recuento");
    }

    // Una misma combinación lote/categoría repetida se suma
    const totals = new Map();
    for (const r of withGroup) {
      const key = `${r.group_id}:${r.category_id}`;
      totals.set(key, (totals.get(key) ?? 0) + Number(r.quantity));
    }

    const events = [];
    for (const [key, quantity] of totals) {
      const [groupId, categoryId] = key.split(":").map(Number);
      const result = await createEvent(
        {
          farmId: visit.farm_id,
          eventType: "RECUENTO",
          occurredAt: new Date(visit.visited_at).toISOString(),
          groupId,
          categoryId,
          quantity,
          description: `Recuento de la recorrida #${visitId}`,
        },
        { userId, connection: conn },
      );
      events.push(result);
    }
    await conn.query("UPDATE visits SET stock_applied_at = UTC_TIMESTAMP() WHERE id = ?", [visitId]);
    return {
      applied: events.length,
      skippedWithoutGroup: rows.length - withGroup.length,
      adjustments: events.flatMap((e) => e.lines),
    };
  });
}

const GANADERO_TYPE = { VACUNACION: "SANIDAD", DESPARASITACION: "SANIDAD", TRATAMIENTO: "SANIDAD" };
const AGRICOLA_TYPE = { SIEMBRA: "SIEMBRA" };

const taskTitle = (item) => {
  const kindLabel = item.kind ? (KIND_LABELS[item.kind] ?? item.kind) : null;
  if (kindLabel && item.label) return `${kindLabel}: ${item.label}`;
  return kindLabel ?? item.label ?? (item.section === "TRABAJO_GANADERO" ? "Trabajo ganadero" : "Trabajo agrícola");
};

/** Crea una tarea por cada próximo trabajo que todavía no tenga una. Idempotente. */
export async function generateTasksFromVisit(visitId, userId) {
  return withTransaction(async (conn) => {
    const [[visit]] = await conn.query("SELECT id, farm_id FROM visits WHERE id = ?", [visitId]);
    if (!visit) throw fail("Recorrida no encontrada", 404);

    const [items] = await conn.query(
      `SELECT i.* FROM visit_items i
       LEFT JOIN tasks t ON t.visit_item_id = i.id
       WHERE i.visit_id = ? AND i.section IN ('TRABAJO_GANADERO','TRABAJO_AGRICOLA') AND t.id IS NULL
       ORDER BY i.position`,
      [visitId],
    );

    for (const item of items) {
      const isLivestock = item.section === "TRABAJO_GANADERO";
      const taskType = isLivestock
        ? (GANADERO_TYPE[item.kind] ?? "GANADERA")
        : (AGRICOLA_TYPE[item.kind] ?? "AGRICOLA");
      await conn.query(
        `INSERT INTO tasks (farm_id, title, description, task_type, priority, due_date, group_id,
                            paddock_id, visit_id, visit_item_id, created_by)
         VALUES (?, ?, ?, ?, 'MEDIA', ?, ?, ?, ?, ?, ?)`,
        [
          visit.farm_id,
          taskTitle(item).slice(0, 150),
          item.notes,
          taskType,
          item.planned_date,
          item.group_id,
          item.paddock_id,
          visitId,
          item.id,
          userId,
        ],
      );
    }
    return { created: items.length };
  });
}
