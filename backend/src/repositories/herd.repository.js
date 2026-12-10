import pool from "../config/db.js";

/** Líneas válidas del libro de hacienda (eventos no anulados). */
const VALID_LINES = `
  FROM herd_movements hm
  JOIN events e ON e.id = hm.event_id AND e.is_voided = 0
`;

class HerdRepository {
  async getCategories(connection = pool) {
    const [rows] = await connection.query(
      `SELECT id, name, ev_coefficient, stock_group, sex, sort_order, description
       FROM animal_categories WHERE is_active = 1 ORDER BY sort_order, id`,
    );
    return rows;
  }

  async getGroupsByFarm(farmId, { includeInactive = false } = {}, connection = pool) {
    const [rows] = await connection.query(
      `SELECT g.id, g.farm_id, g.name, g.purpose, g.paddock_id, p.name AS paddock_name,
              g.notes, g.is_active, g.created_at
       FROM herd_groups g
       LEFT JOIN paddocks p ON p.id = g.paddock_id
       WHERE g.farm_id = ? ${includeInactive ? "" : "AND g.is_active = 1"}
       ORDER BY g.is_active DESC, g.name`,
      [farmId],
    );
    return rows;
  }

  async getGroup(groupId, connection = pool) {
    const [rows] = await connection.query(
      `SELECT g.id, g.farm_id, g.name, g.purpose, g.paddock_id, p.name AS paddock_name,
              g.notes, g.is_active
       FROM herd_groups g LEFT JOIN paddocks p ON p.id = g.paddock_id
       WHERE g.id = ?`,
      [groupId],
    );
    return rows[0] || null;
  }

  /** Stock por lote y categoría (solo filas con cabezas). */
  async getStockByGroups(groupIds, connection = pool) {
    if (groupIds.length === 0) return [];
    const [rows] = await connection.query(
      `SELECT hm.group_id, hm.category_id, c.name AS category_name, c.stock_group,
              c.ev_coefficient, c.sort_order, CAST(SUM(hm.quantity_delta) AS SIGNED) AS heads
       ${VALID_LINES}
       JOIN animal_categories c ON c.id = hm.category_id
       WHERE hm.group_id IN (?)
       GROUP BY hm.group_id, hm.category_id, c.name, c.stock_group, c.ev_coefficient, c.sort_order
       HAVING heads <> 0
       ORDER BY c.sort_order`,
      [groupIds],
    );
    return rows;
  }

  async getHeads(groupId, categoryId, connection = pool) {
    const [rows] = await connection.query(
      `SELECT COALESCE(SUM(hm.quantity_delta), 0) AS heads
       ${VALID_LINES}
       WHERE hm.group_id = ? AND hm.category_id = ?`,
      [groupId, categoryId],
    );
    return Number(rows[0].heads);
  }

  /** Lotes activos ubicados en un potrero, con cabezas y EV. */
  async getGroupsInPaddock(paddockId, connection = pool) {
    const [rows] = await connection.query(
      `SELECT g.id AS group_id, g.name,
              CAST(COALESCE(SUM(hm.quantity_delta), 0) AS SIGNED) AS heads,
              COALESCE(SUM(hm.quantity_delta * c.ev_coefficient), 0) AS total_ev
       FROM herd_groups g
       LEFT JOIN herd_movements hm ON hm.group_id = g.id
         AND hm.event_id IN (SELECT id FROM events WHERE is_voided = 0)
       LEFT JOIN animal_categories c ON c.id = hm.category_id
       WHERE g.paddock_id = ? AND g.is_active = 1
       GROUP BY g.id, g.name
       ORDER BY g.name`,
      [paddockId],
    );
    return rows.map((r) => ({ ...r, heads: Number(r.heads), total_ev: Number(r.total_ev) }));
  }
}

export default new HerdRepository();
