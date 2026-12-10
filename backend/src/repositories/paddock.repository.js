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

  async getPaddocksByFarm(farmId) {
    const [rows] = await pool.execute(
      `SELECT p.id, p.farm_id, p.name, p.surface_ha, p.available_forage_kg_ha,
              p.grazing_efficiency_percent,
              (SELECT COUNT(*) FROM animals a WHERE a.paddock_id = p.id AND a.is_active = 1) AS head_count
       FROM paddocks p WHERE p.farm_id = ? ORDER BY p.id ASC`,
      [farmId],
    );
    return rows;
  }

  async createPaddock({ farmId, name, surfaceHa, availableForageKgHa, grazingEfficiencyPercent }) {
    const [result] = await pool.execute(
      `INSERT INTO paddocks (farm_id, name, surface_ha, available_forage_kg_ha, grazing_efficiency_percent)
       VALUES (?, ?, ?, ?, ?)`,
      [farmId, name, surfaceHa, availableForageKgHa, grazingEfficiencyPercent],
    );
    return result.insertId;
  }

  /** Entradas y salidas de hacienda del potrero, más recientes primero. */
  async getMovements(paddockId, limit = 200) {
    const [rows] = await pool.query(
      `SELECT m.id, m.moved_at, m.notes, a.rfid_tag,
              m.from_paddock_id, pf.name AS from_paddock,
              m.to_paddock_id, pt.name AS to_paddock,
              CASE WHEN m.to_paddock_id = ? THEN 'ENTRADA' ELSE 'SALIDA' END AS direction,
              u.full_name AS created_by_name
       FROM animal_movements m
       JOIN animals a ON a.id = m.animal_id
       LEFT JOIN paddocks pf ON pf.id = m.from_paddock_id
       LEFT JOIN paddocks pt ON pt.id = m.to_paddock_id
       LEFT JOIN users u ON u.id = m.created_by
       WHERE m.to_paddock_id = ? OR m.from_paddock_id = ?
       ORDER BY m.moved_at DESC, m.id DESC
       LIMIT ?`,
      [paddockId, paddockId, paddockId, limit],
    );
    return rows;
  }
}

export default new PaddockRepository();
