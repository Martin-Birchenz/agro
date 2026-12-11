/**
 * Finanzas: ingresos y egresos, proveedores y clientes, tipo de cambio,
 * venta y compra de hacienda (stock + importe en un paso) y compra de insumos
 * (entra al galpón y actualiza el costo promedio).
 *
 * Cada movimiento guarda su moneda e importe originales, el tipo de cambio
 * usado y el importe en USD. Los movimientos no se borran: se anulan.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { categoriesFor, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "../config/finance.js";
import { createEvent, voidEvent } from "./event.service.js";
import { applyStockMovement } from "./admin.service.js";

const fail = (message, status = 422) => new DomainError(message, status);
const r2 = (n) => Math.round(n * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

async function withTx(work) {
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

/** Importe en USD: en dólares es el mismo; en pesos, dividido por el tipo de cambio. */
export function toUsd(currency, amount, exchangeRate) {
  if (currency === "USD") return r2(amount);
  if (!(exchangeRate > 0)) throw fail("Indicá el tipo de cambio para pasar los pesos a dólares");
  return r2(amount / exchangeRate);
}

async function clientOfFarm(conn, farmId) {
  const [[farm]] = await conn.query("SELECT client_id FROM farms WHERE id = ?", [farmId]);
  return farm.client_id;
}

async function assertCounterparty(conn, farmId, counterpartyId) {
  if (!counterpartyId) return null;
  const [[cp]] = await conn.query("SELECT client_id, name FROM counterparties WHERE id = ? AND is_active = 1", [counterpartyId]);
  if (!cp || cp.client_id !== (await clientOfFarm(conn, farmId))) throw fail("Proveedor o cliente inexistente");
  return cp;
}

async function insertTransaction(conn, t, userId) {
  if (t.status === "PENDIENTE" && !t.counterpartyId) throw fail("Un movimiento pendiente necesita el proveedor o cliente (para la cuenta corriente)");
  await assertCounterparty(conn, t.farmId, t.counterpartyId);
  if (t.campaignId) {
    const [[c]] = await conn.query(
      "SELECT p.farm_id FROM agricultural_campaigns c JOIN agricultural_plots p ON p.id = c.plot_id WHERE c.id = ?",
      [t.campaignId],
    );
    if (!c || c.farm_id !== t.farmId) throw fail("La campaña no es de este establecimiento");
  }
  const cat = categoriesFor(t.direction)[t.category];
  const amountUsd = toUsd(t.currency, t.amount, t.exchangeRate);
  const [r] = await conn.query(
    `INSERT INTO financial_transactions
     (farm_id, tx_date, direction, category, activity, description, counterparty_id, currency, amount, exchange_rate,
      amount_usd, status, due_date, paid_date, document_number, event_id, campaign_id, stock_item_id, stock_quantity, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      t.farmId,
      t.txDate,
      t.direction,
      t.category,
      t.campaignId ? "AGRICULTURA" : (t.activity ?? cat.activity),
      t.description ?? null,
      t.counterpartyId ?? null,
      t.currency,
      r2(t.amount),
      t.exchangeRate ?? null,
      amountUsd,
      t.status ?? "PAGADO",
      t.status === "PENDIENTE" ? (t.dueDate ?? null) : null,
      t.status === "PENDIENTE" ? null : t.txDate,
      t.documentNumber ?? null,
      t.eventId ?? null,
      t.campaignId ?? null,
      t.stockItemId ?? null,
      t.stockQuantity ?? null,
      userId,
    ],
  );
  return r.insertId;
}

export const createTransaction = (data, userId) => withTx((conn) => insertTransaction(conn, data, userId));

// ---------------------------------------------------------------------------
// Hacienda
// ---------------------------------------------------------------------------

/** Tratamientos con carencia vigente para un lote a una fecha. */
export async function activeWithdrawals(groupId, at = new Date(), conn = pool) {
  const [rows] = await conn.query(
    `SELECT id, occurred_at, description,
            JSON_UNQUOTE(JSON_EXTRACT(details, '$.product')) AS product,
            CAST(JSON_EXTRACT(details, '$.withdrawalDays') AS UNSIGNED) AS withdrawal_days
     FROM events
     WHERE group_id = ? AND event_type = 'TRATAMIENTO' AND is_voided = 0
       AND JSON_EXTRACT(details, '$.withdrawalDays') > 0
     ORDER BY occurred_at DESC`,
    [groupId],
  );
  return rows
    .map((r) => ({ ...r, until: new Date(new Date(r.occurred_at).getTime() + Number(r.withdrawal_days) * 86400000) }))
    .filter((r) => r.until > at)
    .map((r) => ({ eventId: r.id, product: r.product, until: r.until.toISOString(), occurredAt: r.occurred_at }));
}

export function tradeAmount({ pricing, heads, avgWeightKg, unitPrice, amount }) {
  if (pricing === "TOTAL") return r2(amount);
  if (pricing === "POR_CABEZA") return r2(heads * unitPrice);
  return r2(heads * avgWeightKg * unitPrice);
}

/** Venta o compra de hacienda: mueve el stock del lote y registra el importe, todo junto. */
export async function registerLivestockTrade(data, userId) {
  const occurred = new Date(data.occurredAt);
  if (data.type === "VENTA" && !data.confirmWithdrawal) {
    const w = await activeWithdrawals(data.groupId, occurred);
    if (w.length > 0) {
      const first = w[0];
      const error = fail(
        `El lote tiene un tratamiento en período de carencia (${first.product ?? "producto sin nombre"}) hasta el ${new Date(first.until).toLocaleDateString("es-AR")}. Si igual corresponde vender, confirmalo.`,
      );
      error.code = "WITHDRAWAL_ACTIVE";
      throw error;
    }
  }
  const amount = tradeAmount(data);
  return withTx(async (conn) => {
    const cp = await assertCounterparty(conn, data.farmId, data.counterpartyId);
    const pricePerKg = data.avgWeightKg ? r2(amount / (data.heads * data.avgWeightKg)) : undefined;
    const details = {
      ...(data.type === "VENTA" ? { reason: "VENTA" } : { origin: "COMPRA" }),
      ...(data.avgWeightKg ? { avgWeightKg: data.avgWeightKg } : {}),
      ...(pricePerKg !== undefined && data.currency === "USD" ? { pricePerKg } : {}),
      ...(cp ? { counterpart: cp.name } : {}),
      ...(data.documentNumber ? { documentNumber: data.documentNumber } : {}),
    };
    const event = await createEvent(
      {
        farmId: data.farmId,
        eventType: data.type === "VENTA" ? "EGRESO" : "INGRESO",
        occurredAt: data.occurredAt,
        groupId: data.groupId,
        categoryId: data.categoryId,
        quantity: data.heads,
        description: data.description ?? null,
        details,
      },
      { userId, connection: conn },
    );
    const txId = await insertTransaction(
      conn,
      {
        ...data,
        amount,
        txDate: data.txDate ?? data.occurredAt.slice(0, 10),
        direction: data.type === "VENTA" ? "INGRESO" : "EGRESO",
        category: data.type === "VENTA" ? "VENTA_HACIENDA" : "COMPRA_HACIENDA",
        activity: "GANADERIA",
        eventId: event.id,
      },
      userId,
    );
    return { transactionId: txId, eventId: event.id, amount };
  });
}

// ---------------------------------------------------------------------------
// Insumos
// ---------------------------------------------------------------------------

/** Compra de insumos: entra al galpón y el costo pasa a ser el promedio ponderado (en USD). */
export async function registerSupplyPurchase(data, userId) {
  return withTx(async (conn) => {
    const [[item]] = await conn.query(
      "SELECT id, farm_id, name, category, current_quantity, cost_per_unit_usd FROM stock_items WHERE id = ? FOR UPDATE",
      [data.stockItemId],
    );
    if (!item || item.farm_id !== data.farmId) throw fail("El insumo no es de este establecimiento");
    const amountUsd = toUsd(data.currency, data.amount, data.exchangeRate);
    const unitUsd = amountUsd / data.quantity;
    const qOld = Math.max(0, Number(item.current_quantity));
    const newCost = (qOld * Number(item.cost_per_unit_usd) + data.quantity * unitUsd) / (qOld + data.quantity);
    await conn.query("UPDATE stock_items SET cost_per_unit_usd = ? WHERE id = ?", [r2(newCost), item.id]);

    const category = { SEMILLA: "SEMILLAS", FERTILIZANTE: "FERTILIZANTES", FITOSANITARIO: "AGROQUIMICOS", VETERINARIA: "SANIDAD", COMBUSTIBLE: "COMBUSTIBLE" }[item.category] ?? "ALIMENTACION";
    const txId = await insertTransaction(
      conn,
      {
        ...data,
        direction: "EGRESO",
        category,
        description: data.description ?? `Compra de ${data.quantity} × ${item.name}`,
        stockItemId: item.id,
        stockQuantity: data.quantity,
      },
      userId,
    );
    await applyStockMovement(conn, {
      stockItemId: item.id,
      delta: data.quantity,
      movementType: "COMPRA",
      reason: `Compra (movimiento #${txId})`,
      transactionId: txId,
      userId,
    });
    return { transactionId: txId, unitCostUsd: r2(unitUsd), averageCostUsd: r2(newCost) };
  });
}

// ---------------------------------------------------------------------------
// Consultas, pagos y anulaciones
// ---------------------------------------------------------------------------

export async function listTransactions(farmId, { from, to, direction, category, activity, status, counterpartyId, includeVoided = false, limit = 500 }) {
  const where = ["t.farm_id = ?"];
  const params = [farmId];
  if (!includeVoided) where.push("t.is_voided = 0");
  if (from) where.push("t.tx_date >= ?") && params.push(from);
  if (to) where.push("t.tx_date <= ?") && params.push(to);
  if (direction) where.push("t.direction = ?") && params.push(direction);
  if (category) where.push("t.category = ?") && params.push(category);
  if (activity) where.push("t.activity = ?") && params.push(activity);
  if (status) where.push("t.status = ?") && params.push(status);
  if (counterpartyId) where.push("t.counterparty_id = ?") && params.push(counterpartyId);
  const [rows] = await pool.query(
    `SELECT t.*, cp.name AS counterparty_name, s.name AS stock_item_name, s.unit_of_measure,
            CONCAT(p.name, ' · ', c.crop_type, ' ', c.season_year) AS campaign_label,
            e.event_type, e.quantity AS event_heads, u.full_name AS created_by_name
     FROM financial_transactions t
     LEFT JOIN counterparties cp ON cp.id = t.counterparty_id
     LEFT JOIN stock_items s ON s.id = t.stock_item_id
     LEFT JOIN agricultural_campaigns c ON c.id = t.campaign_id
     LEFT JOIN agricultural_plots p ON p.id = c.plot_id
     LEFT JOIN events e ON e.id = t.event_id
     LEFT JOIN users u ON u.id = t.created_by
     WHERE ${where.join(" AND ")}
     ORDER BY t.tx_date DESC, t.id DESC
     LIMIT ?`,
    [...params, limit],
  );
  const labels = { ...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES };
  return rows.map((r) => ({ ...r, is_voided: Boolean(r.is_voided), category_label: labels[r.category]?.label ?? r.category }));
}

export async function markPaid(txId, paidDate) {
  const [[t]] = await pool.query("SELECT status, is_voided, tx_date FROM financial_transactions WHERE id = ?", [txId]);
  if (t.is_voided) throw fail("El movimiento está anulado");
  if (t.status === "PAGADO") throw fail("Ya estaba pagado", 409);
  await pool.query("UPDATE financial_transactions SET status = 'PAGADO', paid_date = ? WHERE id = ?", [paidDate, txId]);
}

/** Anula un movimiento y deshace sus efectos: evento de hacienda o ingreso al galpón. */
export async function voidTransaction(txId, reason, userId) {
  return withTx(async (conn) => {
    const [[t]] = await conn.query("SELECT * FROM financial_transactions WHERE id = ? FOR UPDATE", [txId]);
    if (!t) throw fail("Movimiento no encontrado", 404);
    if (t.is_voided) throw fail("El movimiento ya estaba anulado", 409);
    if (t.event_id) {
      const [[e]] = await conn.query("SELECT is_voided FROM events WHERE id = ?", [t.event_id]);
      if (e && !e.is_voided) await voidEvent(t.event_id, reason, userId, { connection: conn, fromOrigin: true });
    }
    if (t.stock_item_id && t.stock_quantity) {
      await applyStockMovement(conn, {
        stockItemId: t.stock_item_id,
        delta: -Number(t.stock_quantity),
        movementType: "AJUSTE",
        reason: `Anulación de la compra (movimiento #${txId})`,
        transactionId: txId,
        userId,
      });
    }
    await conn.query(
      "UPDATE financial_transactions SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?",
      [reason, userId, txId],
    );
  });
}

// ---------------------------------------------------------------------------
// Contactos y tipo de cambio
// ---------------------------------------------------------------------------

export async function listCounterparties(clientId, farmId) {
  const [rows] = await pool.query(
    `SELECT cp.id, cp.name, cp.kind, cp.tax_id, cp.phone, cp.email, cp.notes,
            COALESCE(SUM(CASE WHEN t.status = 'PENDIENTE' AND t.direction = 'EGRESO' THEN t.amount_usd END), 0) AS owed_usd,
            COALESCE(SUM(CASE WHEN t.status = 'PENDIENTE' AND t.direction = 'INGRESO' THEN t.amount_usd END), 0) AS receivable_usd,
            MIN(CASE WHEN t.status = 'PENDIENTE' THEN t.due_date END) AS next_due,
            COUNT(t.id) AS movements
     FROM counterparties cp
     LEFT JOIN financial_transactions t ON t.counterparty_id = cp.id AND t.is_voided = 0 AND t.farm_id = ?
     WHERE cp.client_id = ? AND cp.is_active = 1
     GROUP BY cp.id
     ORDER BY cp.name`,
    [farmId, clientId],
  );
  return rows.map((r) => ({ ...r, owed_usd: Number(r.owed_usd), receivable_usd: Number(r.receivable_usd) }));
}

export async function saveCounterparty(clientId, data, counterpartyId = null) {
  const values = [data.name, data.kind, data.taxId || null, data.phone || null, data.email || null, data.notes || null];
  try {
    if (counterpartyId) {
      await pool.query("UPDATE counterparties SET name = ?, kind = ?, tax_id = ?, phone = ?, email = ?, notes = ? WHERE id = ?", [...values, counterpartyId]);
      return counterpartyId;
    }
    const [r] = await pool.query("INSERT INTO counterparties (name, kind, tax_id, phone, email, notes, client_id) VALUES (?, ?, ?, ?, ?, ?, ?)", [...values, clientId]);
    return r.insertId;
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw fail("Ya existe un contacto con ese nombre", 409);
    throw error;
  }
}

export async function deactivateCounterparty(counterpartyId) {
  const [[p]] = await pool.query(
    "SELECT COUNT(*) AS n FROM financial_transactions WHERE counterparty_id = ? AND status = 'PENDIENTE' AND is_voided = 0",
    [counterpartyId],
  );
  if (p.n > 0) throw fail("Tiene movimientos pendientes: saldalos antes de darlo de baja");
  await pool.query("UPDATE counterparties SET is_active = 0 WHERE id = ?", [counterpartyId]);
}

export async function listRates(clientId, limit = 60) {
  const [rows] = await pool.query(
    "SELECT rate_date, ars_per_usd FROM exchange_rates WHERE client_id = ? ORDER BY rate_date DESC LIMIT ?",
    [clientId, limit],
  );
  return rows.map((r) => ({ rateDate: r.rate_date, arsPerUsd: Number(r.ars_per_usd) }));
}

export async function saveRate(clientId, rateDate, arsPerUsd, userId) {
  await pool.query(
    `INSERT INTO exchange_rates (client_id, rate_date, ars_per_usd, created_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE ars_per_usd = VALUES(ars_per_usd), created_by = VALUES(created_by)`,
    [clientId, rateDate, arsPerUsd, userId],
  );
}

/** Tipo de cambio vigente a una fecha: el último cargado hasta ese día. */
export async function rateAt(clientId, date = today()) {
  const [[r]] = await pool.query(
    "SELECT rate_date, ars_per_usd FROM exchange_rates WHERE client_id = ? AND rate_date <= ? ORDER BY rate_date DESC LIMIT 1",
    [clientId, date],
  );
  return r ? { rateDate: r.rate_date, arsPerUsd: Number(r.ars_per_usd) } : null;
}
