import pool from "../config/db.js";
import { LATEST_VALID_WEIGHING } from "./sql.js";

class ReportRepository {
  /** Resumen por potrero del establecimiento (hacienda activa, último pesaje válido). */
  async getHerdSummary(farmId) {
    const [rows] = await pool.execute(
      `SELECT p.id AS paddock_id, p.name AS paddock_name, p.surface_ha, p.available_forage_kg_ha,
              COUNT(a.id) AS total_animals,
              COALESCE(AVG(w.weight), 0) AS avg_weight,
              COALESCE(AVG(w.gdpv_real), 0) AS avg_gdpv,
              COALESCE(SUM(c.ev_coefficient), 0) AS total_ev
       FROM paddocks p
       LEFT JOIN animals a ON a.paddock_id = p.id AND a.is_active = 1
       LEFT JOIN animal_categories c ON a.category_id = c.id
       LEFT JOIN (${LATEST_VALID_WEIGHING}) w ON a.id = w.animal_id
       WHERE p.farm_id = ?
       GROUP BY p.id, p.name, p.surface_ha, p.available_forage_kg_ha
       ORDER BY p.id ASC`,
      [farmId],
    );
    return rows;
  }

  /** Pesajes históricos planos para exportar (incluye anulados, marcados). */
  async getHistoricalDataForExport(farmId, paddockId = null) {
    let query = `
      SELECT
        w.client_transaction_id AS transaccion,
        a.rfid_tag AS caravana_rfid,
        COALESCE(a.visual_tag, 'S/D') AS caravana_visual,
        c.name AS categoria,
        COALESCE(p.name, 'Sin Asignar') AS potrero,
        w.weight AS peso_kg,
        DATE_FORMAT(w.weighed_at, '%Y-%m-%d %H:%i:%s') AS fecha_pesaje_utc,
        COALESCE(w.days_elapsed, 0) AS dias_transcurridos,
        COALESCE(w.weight_gain, 0) AS ganancia_kg,
        COALESCE(w.gdpv_real, 0) AS gdpv_g_dia,
        COALESCE(w.days_to_target_real, 0) AS dias_a_faena,
        w.device_id AS dispositivo,
        IF(w.is_voided = 1, 'SI', 'NO') AS anulado,
        COALESCE(w.voided_reason, '') AS motivo_anulacion
      FROM weighings w
      INNER JOIN animals a ON w.animal_id = a.id
      INNER JOIN animal_categories c ON a.category_id = c.id
      LEFT JOIN paddocks p ON a.paddock_id = p.id
      WHERE a.farm_id = ?`;
    const params = [farmId];

    if (paddockId) {
      query += " AND a.paddock_id = ?";
      params.push(paddockId);
    }
    query += " ORDER BY w.weighed_at DESC";

    const [rows] = await pool.execute(query, params);
    return rows;
  }
}

export default new ReportRepository();
