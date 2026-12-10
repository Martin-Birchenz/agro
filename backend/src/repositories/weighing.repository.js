import pool from "../config/db.js";

class WeighingRepository {
  async findAnimalByRfid(rfidTag, connection = pool) {
    const [rows] = await connection.execute(
      `SELECT id, farm_id, rfid_tag, category_id, paddock_id, target_sale_weight, target_gdpv
       FROM animals WHERE rfid_tag = ? LIMIT 1`,
      [rfidTag],
    );
    return rows[0] || null;
  }

  async createAnimal(
    {
      farmId,
      rfidTag,
      visualTag = null,
      categoryId,
      paddockId = null,
      sex = "MACHO",
      targetSaleWeight = 340,
      targetGdpv = 0.85,
      needsReview = false,
    },
    connection = pool,
  ) {
    const [result] = await connection.execute(
      `INSERT INTO animals
       (farm_id, rfid_tag, visual_tag, category_id, paddock_id, sex,
        target_sale_weight, target_gdpv, entry_date, needs_review)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_DATE(), ?)`,
      [
        farmId,
        rfidTag,
        visualTag,
        categoryId,
        paddockId,
        sex,
        targetSaleWeight,
        targetGdpv,
        needsReview ? 1 : 0,
      ],
    );
    return result.insertId;
  }

  /** Último pesaje válido anterior (estricto) a la fecha indicada. */
  async getPreviousValidWeighing(animalId, weighedAt, connection = pool) {
    const [rows] = await connection.execute(
      `SELECT id, weight, weighed_at FROM weighings
       WHERE animal_id = ? AND is_voided = 0 AND weighed_at < ?
       ORDER BY weighed_at DESC, id DESC LIMIT 1`,
      [animalId, new Date(weighedAt)],
    );
    return rows[0] || null;
  }

  /** Primer pesaje válido posterior (estricto) a la fecha indicada. */
  async getNextValidWeighing(animalId, weighedAt, connection = pool) {
    const [rows] = await connection.execute(
      `SELECT id, weight, weighed_at FROM weighings
       WHERE animal_id = ? AND is_voided = 0 AND weighed_at > ?
       ORDER BY weighed_at ASC, id ASC LIMIT 1`,
      [animalId, new Date(weighedAt)],
    );
    return rows[0] || null;
  }

  /** Mismo animal, mismo instante y mismo peso: lectura repetida. */
  async findSameReading(animalId, weighedAt, weight, connection = pool) {
    const [rows] = await connection.execute(
      `SELECT id FROM weighings
       WHERE animal_id = ? AND weighed_at = ? AND weight = ? AND is_voided = 0 LIMIT 1`,
      [animalId, new Date(weighedAt), weight],
    );
    return rows[0] || null;
  }

  async isTransactionProcessed(transactionId, connection = pool) {
    const [rows] = await connection.execute(
      "SELECT id FROM weighings WHERE client_transaction_id = ? LIMIT 1",
      [transactionId],
    );
    return rows.length > 0;
  }

  async insertWeighing(data, connection = pool) {
    const [result] = await connection.execute(
      `INSERT INTO weighings (
         client_transaction_id, animal_id, weight, weighed_at, device_id,
         days_elapsed, weight_gain, gdpv_real, gdpv_gap,
         days_to_target_real, days_to_target_objective,
         is_voided, voided_reason, voided_at, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.clientTransactionId,
        data.animalId,
        data.weight,
        new Date(data.weighedAt),
        data.deviceId,
        data.daysElapsed ?? null,
        data.weightGain ?? null,
        data.gdpvReal ?? null,
        data.gdpvGap ?? null,
        data.daysToTargetReal ?? null,
        data.daysToTargetObjective ?? null,
        data.voidedReason ? 1 : 0,
        data.voidedReason ?? null,
        data.voidedReason ? new Date() : null,
        data.createdBy ?? null,
      ],
    );
    return result.insertId;
  }

  async updateWeighingMetrics(weighingId, metrics, connection = pool) {
    await connection.execute(
      `UPDATE weighings SET days_elapsed = ?, weight_gain = ?, gdpv_real = ?, gdpv_gap = ?,
         days_to_target_real = ?, days_to_target_objective = ?
       WHERE id = ?`,
      [
        metrics.daysElapsed ?? null,
        metrics.weightGain ?? null,
        metrics.gdpvReal ?? null,
        metrics.gdpvGap ?? null,
        metrics.daysToTargetReal ?? null,
        metrics.daysToTargetObjective ?? null,
        weighingId,
      ],
    );
  }

  async voidWeighing(weighingId, reason, userId, connection = pool) {
    await connection.execute(
      `UPDATE weighings SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ?
       WHERE id = ?`,
      [reason, userId, weighingId],
    );
  }

  async getWeighingById(weighingId, connection = pool) {
    const [rows] = await connection.execute(
      `SELECT w.id, w.animal_id, w.weight, w.weighed_at, w.is_voided,
              a.target_sale_weight, a.target_gdpv
       FROM weighings w JOIN animals a ON a.id = w.animal_id WHERE w.id = ?`,
      [weighingId],
    );
    return rows[0] || null;
  }

  async getAnimalHistory(rfidTag, connection = pool) {
    const [animalRows] = await connection.execute(
      `SELECT a.id, a.farm_id, a.rfid_tag, a.visual_tag, a.sex, a.entry_date,
              a.target_sale_weight, a.target_gdpv, a.needs_review, a.paddock_id,
              p.name AS paddock_name, c.name AS category_name, c.ev_coefficient
       FROM animals a
       LEFT JOIN animal_categories c ON a.category_id = c.id
       LEFT JOIN paddocks p ON p.id = a.paddock_id
       WHERE a.rfid_tag = ? LIMIT 1`,
      [rfidTag],
    );
    if (animalRows.length === 0) return null;

    const [weighingsRows] = await connection.execute(
      `SELECT id, client_transaction_id, weight, weighed_at, device_id,
              days_elapsed, weight_gain, gdpv_real, gdpv_gap,
              days_to_target_real, days_to_target_objective,
              is_voided, voided_reason
       FROM weighings WHERE animal_id = ?
       ORDER BY weighed_at ASC, id ASC`,
      [animalRows[0].id],
    );

    const [movementRows] = await connection.execute(
      `SELECT m.id, m.moved_at, m.notes, pf.name AS from_paddock, pt.name AS to_paddock
       FROM animal_movements m
       LEFT JOIN paddocks pf ON pf.id = m.from_paddock_id
       LEFT JOIN paddocks pt ON pt.id = m.to_paddock_id
       WHERE m.animal_id = ? ORDER BY m.moved_at DESC, m.id DESC`,
      [animalRows[0].id],
    );

    return { animal: animalRows[0], history: weighingsRows, movements: movementRows };
  }

  async getAllCategories() {
    const [rows] = await pool.execute(
      "SELECT id, name, ev_coefficient FROM animal_categories ORDER BY id ASC",
    );
    return rows;
  }

  async getDefaultCategoryId(connection = pool) {
    const [rows] = await connection.execute(
      "SELECT MIN(id) AS id FROM animal_categories",
    );
    return rows[0]?.id ?? null;
  }
}

export default new WeighingRepository();
