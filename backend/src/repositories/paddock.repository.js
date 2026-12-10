import pool from "../config/db.js";
import { LATEST_VALID_WEIGHING } from "./sql.js";

class PaddockRepository {
  async getPaddockWithHerd(paddockId) {
    const [paddockRows] = await pool.execute(
      `SELECT id, farm_id, name, surface_ha, available_forage_kg_ha, grazing_efficiency_percent
       FROM paddocks WHERE id = ? LIMIT 1`,
      [paddockId],
    );
    if (paddockRows.length === 0) return null;

    // LEFT JOIN: la hacienda sin pesajes también ocupa el potrero y suma EV
    const [animalRows] = await pool.execute(
      `SELECT a.id AS animal_id, a.rfid_tag, c.name AS category_name,
              c.ev_coefficient, c.category_factor, w.weight AS latest_weight
       FROM animals a
       INNER JOIN animal_categories c ON a.category_id = c.id
       LEFT JOIN (${LATEST_VALID_WEIGHING}) w ON a.id = w.animal_id
       WHERE a.paddock_id = ? AND a.is_active = 1
       ORDER BY a.id`,
      [paddockId],
    );

    return { paddock: paddockRows[0], herd: animalRows };
  }

  async getPaddocksByFarm(farmId, { includeInactive = false } = {}) {
    const [rows] = await pool.execute(
      `SELECT p.id, p.farm_id, p.parent_paddock_id, pp.name AS parent_name, p.name, p.paddock_type,
              p.surface_ha, p.resource_type, p.resource_detail, p.forage_curve_id, p.available_forage_kg_ha,
              p.grazing_efficiency_percent, p.target_rest_days, p.is_active,
              p.geometry IS NOT NULL AS has_geometry,
              (SELECT COUNT(*) FROM animals a WHERE a.paddock_id = p.id AND a.is_active = 1) AS head_count
       FROM paddocks p
       LEFT JOIN paddocks pp ON pp.id = p.parent_paddock_id
       WHERE p.farm_id = ? ${includeInactive ? "" : "AND p.is_active = 1"}
       ORDER BY COALESCE(p.parent_paddock_id, p.id), p.parent_paddock_id IS NOT NULL, p.name`,
      [farmId],
    );
    return rows.map((r) => ({ ...r, has_geometry: Boolean(r.has_geometry), is_active: Boolean(r.is_active) }));
  }

  async getPaddock(paddockId, conn = pool) {
    const [rows] = await conn.query("SELECT * FROM paddocks WHERE id = ?", [paddockId]);
    return rows[0] ?? null;
  }

  async createPaddock(p, conn = pool) {
    const [result] = await conn.query(
      `INSERT INTO paddocks (farm_id, parent_paddock_id, name, paddock_type, surface_ha, resource_type, resource_detail,
                             forage_curve_id, available_forage_kg_ha, grazing_efficiency_percent, target_rest_days, geometry)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.farmId,
        p.parentPaddockId ?? null,
        p.name,
        p.paddockType ?? "POTRERO",
        p.surfaceHa,
        p.resourceType ?? null,
        p.resourceDetail ?? null,
        p.forageCurveId ?? null,
        p.availableForageKgHa ?? 3500,
        p.grazingEfficiencyPercent ?? 55,
        p.targetRestDays ?? null,
        p.geometry ? JSON.stringify(p.geometry) : null,
      ],
    );
    return result.insertId;
  }

  async updatePaddock(paddockId, changes, conn = pool) {
    const COLUMNS = {
      name: "name",
      paddockType: "paddock_type",
      parentPaddockId: "parent_paddock_id",
      surfaceHa: "surface_ha",
      resourceType: "resource_type",
      resourceDetail: "resource_detail",
      forageCurveId: "forage_curve_id",
      availableForageKgHa: "available_forage_kg_ha",
      grazingEfficiencyPercent: "grazing_efficiency_percent",
      targetRestDays: "target_rest_days",
      geometry: "geometry",
      isActive: "is_active",
    };
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(COLUMNS)) {
      if (changes[key] === undefined) continue;
      sets.push(`${column} = ?`);
      if (key === "geometry") params.push(changes.geometry ? JSON.stringify(changes.geometry) : null);
      else if (key === "isActive") params.push(changes.isActive ? 1 : 0);
      else params.push(changes[key]);
    }
    if (sets.length === 0) return;
    await conn.query(`UPDATE paddocks SET ${sets.join(", ")} WHERE id = ?`, [...params, paddockId]);
  }
}

export default new PaddockRepository();
