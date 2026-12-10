import pool from "../config/db.js";
import { LATEST_VALID_WEIGHING } from "./sql.js";

class AlertRepository {
  /** Hacienda activa del establecimiento con su último pesaje válido. */
  async getHerdStatusSummary(farmId) {
    const [rows] = await pool.execute(
      `SELECT a.id AS animal_id, a.rfid_tag, a.target_sale_weight, a.target_gdpv,
              p.id AS paddock_id, p.name AS paddock_name, c.name AS category_name,
              w.weight AS current_weight, w.gdpv_real, w.days_to_target_real,
              w.weighed_at AS last_weighed_at
       FROM animals a
       LEFT JOIN paddocks p ON a.paddock_id = p.id
       INNER JOIN animal_categories c ON a.category_id = c.id
       INNER JOIN (${LATEST_VALID_WEIGHING}) w ON a.id = w.animal_id
       WHERE a.is_active = 1 AND a.farm_id = ?
       ORDER BY w.days_to_target_real ASC, w.weight DESC`,
      [farmId],
    );
    return rows;
  }
}

export default new AlertRepository();
