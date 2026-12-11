import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";

// --- ESTABLECIMIENTOS (FARMS) ---
export const updateFarm = async (farmId, data) => {
  const map = { name: "name", location: "location", totalSurfaceHa: "total_surface_ha" };
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(map)) {
    if (data[k] === undefined) continue;
    sets.push(`${col} = ?`);
    params.push(data[k]);
  }
  if (sets.length) await pool.query(`UPDATE farms SET ${sets.join(", ")} WHERE id = ?`, [...params, farmId]);
};

export const createFarm = async (data) => {
  const [result] = await pool.query(
    "INSERT INTO farms (client_id, name, location, total_surface_ha) VALUES (?, ?, ?, ?)",
    [data.clientId, data.name, data.location || null, data.totalSurfaceHa],
  );
  return { id: result.insertId, ...data };
};

// --- STOCK TRANSVERSAL ---
export const getStockByFarm = async (farmId, category = null) => {
  let query = "SELECT * FROM stock_items WHERE farm_id = ?";
  const params = [farmId];

  if (category) {
    query += " AND category = ?";
    params.push(category);
  }

  query += " ORDER BY name ASC";
  const [rows] = await pool.query(query, params);
  return rows;
};

export const createStockItem = async (data, userId = null) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO stock_items
       (farm_id, name, category, unit_of_measure, current_quantity, min_quantity_alert, cost_per_unit_usd, dry_matter_percent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.farmId,
        data.name,
        data.category,
        data.unitOfMeasure,
        data.currentQuantity,
        data.minQuantityAlert,
        data.costPerUnitUsd,
        data.dryMatterPercent ?? null,
      ],
    );
    await connection.query(
      `INSERT INTO stock_movements (stock_item_id, movement_type, quantity_delta, quantity_after, reason, created_by)
       VALUES (?, 'SALDO_INICIAL', ?, ?, 'Alta del insumo', ?)`,
      [result.insertId, data.currentQuantity, data.currentQuantity, userId],
    );
    await connection.commit();
    return { id: result.insertId, ...data };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

/**
 * Registra un movimiento de stock dentro de una transacción ya abierta.
 * Bloquea la fila, valida que no quede negativo y deja asiento en el libro.
 */
export const applyStockMovement = async (
  connection,
  {
    stockItemId,
    delta,
    movementType,
    reason = null,
    laborId = null,
    feedLoadId = null,
    transactionId = null,
    harvestId = null,
    userId = null,
  },
) => {
  const [items] = await connection.query(
    "SELECT current_quantity, name, unit_of_measure FROM stock_items WHERE id = ? FOR UPDATE",
    [stockItemId],
  );
  if (items.length === 0) {
    throw new DomainError(`Insumo ID ${stockItemId} no encontrado`, 404);
  }

  const item = items[0];
  const newQuantity = Number((Number(item.current_quantity) + Number(delta)).toFixed(2));
  if (newQuantity < 0) {
    throw new DomainError(
      `Stock insuficiente de "${item.name}". Disponible: ${item.current_quantity} ${item.unit_of_measure}, requerido: ${Math.abs(delta)}`,
      422,
    );
  }

  await connection.query("UPDATE stock_items SET current_quantity = ? WHERE id = ?", [
    newQuantity,
    stockItemId,
  ]);
  await connection.query(
    `INSERT INTO stock_movements
       (stock_item_id, movement_type, quantity_delta, quantity_after, reason, labor_id, feed_load_id, transaction_id, harvest_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [stockItemId, movementType, delta, newQuantity, reason, laborId, feedLoadId, transactionId, harvestId, userId],
  );

  return { previousQuantity: Number(item.current_quantity), newQuantity };
};

export const adjustStockQuantity = async (
  stockItemId,
  deltaQuantity,
  { movementType = "AJUSTE", reason = null, userId = null } = {},
) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await applyStockMovement(connection, {
      stockItemId,
      delta: deltaQuantity,
      movementType,
      reason,
      userId,
    });
    await connection.commit();
    return { stockItemId, ...result };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const getStockMovements = async (stockItemId, limit = 100) => {
  const [rows] = await pool.query(
    `SELECT m.id, m.movement_type, m.quantity_delta, m.quantity_after, m.reason,
            m.labor_id, m.feed_load_id, m.transaction_id, m.harvest_id, m.created_at, u.full_name AS created_by_name
     FROM stock_movements m
     LEFT JOIN users u ON u.id = m.created_by
     WHERE m.stock_item_id = ?
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT ?`,
    [stockItemId, limit],
  );
  return rows;
};
