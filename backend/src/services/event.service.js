/**
 * Bitácora de eventos y libro de hacienda.
 *
 * Cada evento se valida según su tipo, se guarda y genera (si corresponde)
 * líneas en herd_movements: +/- cabezas por lote y categoría. El stock de un
 * lote es la suma de las líneas de sus eventos no anulados, así que nunca se
 * edita un saldo: se registra lo que pasó.
 */
import pool from "../config/db.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { EVENT_TYPES } from "../config/eventTypes.js";
import herdRepository from "../repositories/herd.repository.js";
import { applyStockMovement } from "./admin.service.js";

const fail = (message) => new DomainError(message, 422);

async function withTransaction(connection, work) {
  if (connection) return work(connection);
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

/** Carga y valida que cada referencia exista y pertenezca al establecimiento. */
async function loadReferences(conn, farmId, input) {
  const refs = {};

  for (const key of ["groupId", "toGroupId"]) {
    if (!input[key]) continue;
    // FOR UPDATE: serializa los movimientos concurrentes sobre el mismo lote
    const [rows] = await conn.query(
      "SELECT id, farm_id, name, paddock_id, is_active FROM herd_groups WHERE id = ? FOR UPDATE",
      [input[key]],
    );
    if (!rows[0] || rows[0].farm_id !== farmId) throw fail("El lote no pertenece a este establecimiento");
    refs[key] = rows[0];
  }
  for (const key of ["paddockId", "toPaddockId"]) {
    if (!input[key]) continue;
    const [rows] = await conn.query("SELECT id, farm_id, name, is_active FROM paddocks WHERE id = ?", [input[key]]);
    if (!rows[0] || rows[0].farm_id !== farmId) throw fail("El potrero no pertenece a este establecimiento");
    if (key === "toPaddockId" && !rows[0].is_active) throw fail(`El potrero ${rows[0].name} está dado de baja`);
    refs[key] = rows[0];
  }
  for (const key of ["categoryId", "toCategoryId"]) {
    if (!input[key]) continue;
    const [rows] = await conn.query(
      "SELECT id, name, stock_group FROM animal_categories WHERE id = ? AND is_active = 1",
      [input[key]],
    );
    if (!rows[0]) throw fail("Categoría inexistente");
    refs[key] = rows[0];
  }
  if (input.animalId) {
    const [rows] = await conn.query(
      "SELECT id, farm_id, rfid_tag, paddock_id FROM animals WHERE id = ? FOR UPDATE",
      [input.animalId],
    );
    if (!rows[0] || rows[0].farm_id !== farmId) throw fail("El animal no pertenece a este establecimiento");
    refs.animal = rows[0];
  }
  if (input.stockItemId) {
    const [rows] = await conn.query("SELECT id, farm_id, name FROM stock_items WHERE id = ?", [
      input.stockItemId,
    ]);
    if (!rows[0] || rows[0].farm_id !== farmId) throw fail("El insumo no pertenece a este establecimiento");
    refs.stockItem = rows[0];
  }
  return refs;
}

function requireFields(input, fields, label) {
  const names = {
    groupId: "el lote",
    toGroupId: "el lote de destino",
    categoryId: "la categoría",
    toCategoryId: "la categoría de destino",
    quantity: "la cantidad de cabezas",
    toPaddockId: "el potrero de destino",
    paddockId: "el potrero",
    valueNumeric: "el valor",
    description: "la descripción",
  };
  const missing = fields.filter((f) => input[f] === null || input[f] === undefined || input[f] === "");
  if (missing.length > 0) {
    throw fail(`${label}: falta ${missing.map((f) => names[f] ?? f).join(", ")}`);
  }
}

function requireActive(group, label = "El lote") {
  if (group && !group.is_active) throw fail(`${label} "${group.name}" está inactivo`);
}

/**
 * Valida el evento según su tipo y arma las líneas del libro de hacienda.
 * Devuelve { row, lines, after } donde `after` aplica efectos secundarios
 * (ubicación, consumo de insumos) una vez insertado el evento.
 */
async function buildEvent(conn, input, refs) {
  const type = input.eventType;
  const label = EVENT_TYPES[type].label;
  const q = input.quantity;
  const row = {
    group_id: input.groupId ?? null,
    to_group_id: input.toGroupId ?? null,
    paddock_id: input.paddockId ?? refs.groupId?.paddock_id ?? null,
    to_paddock_id: input.toPaddockId ?? null,
    category_id: input.categoryId ?? null,
    to_category_id: input.toCategoryId ?? null,
    animal_id: input.animalId ?? null,
    quantity: q ?? null,
    value_numeric: input.valueNumeric ?? null,
    value_unit: null,
    stock_item_id: input.stockItemId ?? null,
    description: input.description || null,
    details: { ...(input.details || {}) },
  };
  const lines = [];
  let after = null;

  switch (type) {
    case "NACIMIENTO":
    case "INGRESO":
    case "MUERTE":
    case "EGRESO": {
      requireFields(input, ["groupId", "categoryId", "quantity"], label);
      if (q < 1) throw fail(`${label}: la cantidad debe ser al menos 1`);
      requireActive(refs.groupId);
      if (type === "NACIMIENTO" && refs.categoryId.stock_group !== "CRIA_AL_PIE") {
        throw fail("Los nacimientos se registran como ternero o ternera al pie");
      }
      const sign = type === "NACIMIENTO" || type === "INGRESO" ? 1 : -1;
      lines.push({ groupId: input.groupId, categoryId: input.categoryId, delta: sign * q });
      if (type === "EGRESO") row.details.reason = row.details.reason ?? "OTRO";
      if (type === "INGRESO") {
        row.details.origin = row.details.origin ?? "OTRO";
        row.to_paddock_id = refs.groupId.paddock_id;
        row.paddock_id = null;
      }
      break;
    }

    case "CAMBIO_LOTE": {
      requireFields(input, ["groupId", "toGroupId", "categoryId", "quantity"], label);
      if (input.groupId === input.toGroupId) throw fail("El lote de origen y el de destino son el mismo");
      if (q < 1) throw fail(`${label}: la cantidad debe ser al menos 1`);
      requireActive(refs.toGroupId, "El lote de destino");
      const toCategory = input.toCategoryId ?? input.categoryId;
      row.to_category_id = toCategory;
      lines.push({ groupId: input.groupId, categoryId: input.categoryId, delta: -q });
      lines.push({ groupId: input.toGroupId, categoryId: toCategory, delta: q });
      break;
    }

    case "DESTETE":
    case "CAMBIO_CATEGORIA": {
      requireFields(input, ["groupId", "categoryId", "toCategoryId", "quantity"], label);
      if (q < 1) throw fail(`${label}: la cantidad debe ser al menos 1`);
      const targetGroup = input.toGroupId ?? input.groupId;
      if (input.categoryId === input.toCategoryId && targetGroup === input.groupId) {
        throw fail(`${label}: la categoría de destino debe ser distinta`);
      }
      if (type === "DESTETE") {
        if (refs.categoryId.stock_group !== "CRIA_AL_PIE") {
          throw fail("El destete se registra sobre terneros o terneras al pie");
        }
        if (refs.toCategoryId.stock_group === "CRIA_AL_PIE") {
          throw fail("La categoría de destino de un destete no puede ser una cría al pie");
        }
      }
      if (refs.toGroupId) requireActive(refs.toGroupId, "El lote de destino");
      lines.push({ groupId: input.groupId, categoryId: input.categoryId, delta: -q });
      lines.push({ groupId: targetGroup, categoryId: input.toCategoryId, delta: q });
      break;
    }

    case "RECUENTO": {
      requireFields(input, ["groupId", "categoryId", "quantity"], label);
      const current = await herdRepository.getHeads(input.groupId, input.categoryId, conn);
      row.details.previousCount = current;
      row.details.difference = q - current;
      if (q !== current) lines.push({ groupId: input.groupId, categoryId: input.categoryId, delta: q - current });
      break;
    }

    case "CAMBIO_POTRERO": {
      requireFields(input, ["toPaddockId"], label);
      if (Boolean(input.groupId) === Boolean(input.animalId)) {
        throw fail("Cambio de potrero: indicá un lote o un animal (uno solo)");
      }
      const entity = input.groupId ? refs.groupId : refs.animal;
      if (input.groupId) requireActive(entity);
      if (entity.paddock_id === input.toPaddockId) {
        throw fail(`Ya se encuentra en ${refs.toPaddockId.name}`);
      }
      row.paddock_id = entity.paddock_id ?? null;
      if (input.groupId) {
        const stock = await herdRepository.getStockByGroups([input.groupId], conn);
        row.quantity = stock.reduce((acc, s) => acc + Number(s.heads), 0);
      } else {
        row.quantity = 1;
      }
      after = async () => {
        const table = input.groupId ? "herd_groups" : "animals";
        await conn.query(`UPDATE ${table} SET paddock_id = ? WHERE id = ?`, [
          input.toPaddockId,
          entity.id,
        ]);
      };
      break;
    }

    case "TRATAMIENTO": {
      if (!row.details.product && !row.description) {
        throw fail("Tratamiento: indicá el producto o una descripción");
      }
      if (input.stockItemId) {
        if (!input.stockQuantity) throw fail("Tratamiento: indicá la cantidad de insumo utilizada");
        row.details.stockQuantity = input.stockQuantity;
        after = async (eventId, userId) => {
          await applyStockMovement(conn, {
            stockItemId: input.stockItemId,
            delta: -input.stockQuantity,
            movementType: "CONSUMO",
            reason: `Tratamiento sanitario (evento #${eventId})`,
            userId,
          });
        };
      }
      break;
    }

    case "MIXER": {
      requireFields(input, ["valueNumeric"], label);
      if (input.valueNumeric <= 0) throw fail("Mixer: los kilos deben ser mayores a 0");
      row.value_unit = "kg";
      row.details.stage = row.details.stage ?? "PREPARACION";
      break;
    }

    case "LLUVIA": {
      requireFields(input, ["valueNumeric"], label);
      if (input.valueNumeric > 500) throw fail("Lluvia: el registro supera 500 mm, verificá el dato");
      row.value_unit = "mm";
      break;
    }

    case "APERTURA_PARCELA":
    case "CIERRE_PARCELA":
      requireFields(input, ["paddockId"], label);
      break;

    case "NOVEDAD":
      requireFields(input, ["description"], label);
      break;

    default:
      throw fail(`El tipo ${type} lo registra el sistema`);
  }

  return { row, lines, after };
}

/** Verifica que ninguna línea deje un lote con stock negativo. */
async function assertNonNegative(conn, lines, { reverse = false } = {}) {
  const net = new Map();
  for (const l of lines) {
    const key = `${l.groupId}:${l.categoryId}`;
    net.set(key, (net.get(key) ?? 0) + (reverse ? -l.delta : l.delta));
  }
  for (const [key, delta] of net) {
    if (delta >= 0) continue;
    const [groupId, categoryId] = key.split(":").map(Number);
    const current = await herdRepository.getHeads(groupId, categoryId, conn);
    if (current + delta < 0) {
      const [[info]] = await conn.query(
        `SELECT g.name AS group_name, c.name AS category_name
         FROM herd_groups g, animal_categories c WHERE g.id = ? AND c.id = ?`,
        [groupId, categoryId],
      );
      throw fail(
        `Stock insuficiente: el lote "${info.group_name}" tiene ${current} cabeza(s) de ${info.category_name} y la operación requiere ${-delta}`,
      );
    }
  }
}

/** Inserta la fila del evento. Uso interno y desde otros servicios (sistema). */
export async function insertEventRow(conn, farmId, eventType, occurredAt, row, { userId = null, source = "WEB" } = {}) {
  const details = row.details && Object.keys(row.details).length > 0 ? JSON.stringify(row.details) : null;
  const [result] = await conn.query(
    `INSERT INTO events
     (farm_id, event_type, occurred_at, group_id, to_group_id, paddock_id, to_paddock_id,
      category_id, to_category_id, animal_id, quantity, value_numeric, value_unit,
      stock_item_id, description, details, source, client_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      farmId,
      eventType,
      new Date(occurredAt),
      row.group_id ?? null,
      row.to_group_id ?? null,
      row.paddock_id ?? null,
      row.to_paddock_id ?? null,
      row.category_id ?? null,
      row.to_category_id ?? null,
      row.animal_id ?? null,
      row.quantity ?? null,
      row.value_numeric ?? null,
      row.value_unit ?? null,
      row.stock_item_id ?? null,
      row.description ?? null,
      details,
      source,
      row.client_id ?? null,
      userId,
    ],
  );
  return result.insertId;
}

/**
 * Registra un evento cargado por un usuario (o por otro servicio, pasando
 * `connection` para participar de su transacción).
 */
export async function createEvent(input, { userId = null, source = "WEB", connection = null } = {}) {
  return withTransaction(connection, async (conn) => {
    const farmId = Number(input.farmId);
    // Reenvío de un registro hecho sin conexión: ya se guardó, se devuelve el mismo
    if (input.clientId) {
      const [[prev]] = await conn.query(
        "SELECT id, event_type FROM events WHERE farm_id = ? AND client_id = ?",
        [farmId, input.clientId],
      );
      if (prev) return { id: prev.id, eventType: prev.event_type, lines: [], duplicate: true };
    }
    const refs = await loadReferences(conn, farmId, input);
    const { row, lines, after } = await buildEvent(conn, input, refs);
    await assertNonNegative(conn, lines);

    if (input.clientId) row.client_id = input.clientId;
    const eventId = await insertEventRow(conn, farmId, input.eventType, input.occurredAt, row, {
      userId,
      source,
    });
    for (const l of lines) {
      await conn.query(
        "INSERT INTO herd_movements (event_id, group_id, category_id, quantity_delta) VALUES (?, ?, ?, ?)",
        [eventId, l.groupId, l.categoryId, l.delta],
      );
    }
    if (after) await after(eventId, userId);

    return { id: eventId, eventType: input.eventType, lines };
  });
}

/**
 * Anula un evento: deja de contar en el stock y se revierten sus efectos.
 * Los eventos del sistema se anulan desde su origen (p. ej. el pesaje).
 */
export async function voidEvent(eventId, reason, userId, { connection = null, fromOrigin = false } = {}) {
  return withTransaction(connection, async (conn) => {
    const [rows] = await conn.query("SELECT * FROM events WHERE id = ? FOR UPDATE", [eventId]);
    const event = rows[0];
    if (!event) throw new DomainError("Evento no encontrado", 404);
    if (event.is_voided) throw new DomainError("El evento ya estaba anulado", 409);
    // Una venta o compra cargada con su importe se anula desde Finanzas (anula ambos)
    if (!fromOrigin) {
      const [[tx]] = await conn.query("SELECT id FROM financial_transactions WHERE event_id = ? AND is_voided = 0 LIMIT 1", [eventId]);
      if (tx) throw fail("Este movimiento tiene un importe en Finanzas: anulalo desde ahí para corregir las dos cosas");
    }
    if (
      event.source !== "WEB" ||
      !EVENT_TYPES[event.event_type].userCreatable ||
      (event.animal_id && event.event_type === "INGRESO")
    ) {
      throw fail("Este evento lo generó el sistema y se corrige desde su origen");
    }

    const [lineRows] = await conn.query(
      "SELECT group_id AS groupId, category_id AS categoryId, quantity_delta AS delta FROM herd_movements WHERE event_id = ?",
      [eventId],
    );
    await assertNonNegative(conn, lineRows, { reverse: true });

    if (event.event_type === "CAMBIO_POTRERO") {
      const isGroup = Boolean(event.group_id);
      const entityId = isGroup ? event.group_id : event.animal_id;
      const [later] = await conn.query(
        `SELECT id FROM events
         WHERE event_type = 'CAMBIO_POTRERO' AND is_voided = 0 AND ${isGroup ? "group_id" : "animal_id"} = ?
           AND (occurred_at > ? OR (occurred_at = ? AND id > ?)) LIMIT 1`,
        [entityId, event.occurred_at, event.occurred_at, event.id],
      );
      if (later.length > 0) throw fail("Hay traslados posteriores: anulá primero el más reciente");
      await conn.query(`UPDATE ${isGroup ? "herd_groups" : "animals"} SET paddock_id = ? WHERE id = ?`, [
        event.paddock_id,
        entityId,
      ]);
      // Si el traslado cumplía una rotación planificada, la rotación vuelve a quedar pendiente
      await conn.query(
        "UPDATE grazing_plans SET status = 'PLANIFICADA', executed_event_id = NULL WHERE executed_event_id = ?",
        [eventId],
      );
    }

    const details = typeof event.details === "string" ? JSON.parse(event.details) : event.details;
    if (event.event_type === "TRATAMIENTO" && event.stock_item_id && details?.stockQuantity) {
      await applyStockMovement(conn, {
        stockItemId: event.stock_item_id,
        delta: Number(details.stockQuantity),
        movementType: "AJUSTE",
        reason: `Anulación del tratamiento (evento #${eventId})`,
        userId,
      });
    }

    await conn.query(
      "UPDATE events SET is_voided = 1, voided_reason = ?, voided_at = UTC_TIMESTAMP(), voided_by = ? WHERE id = ?",
      [reason, userId, eventId],
    );
    return { id: eventId, voided: true };
  });
}

/** Bitácora con filtros, más reciente primero (paginada por id). */
export async function listEvents(filters) {
  const where = ["e.farm_id = ?"];
  const params = [filters.farmId];

  if (!filters.includeVoided) where.push("e.is_voided = 0");
  if (filters.from) {
    where.push("e.occurred_at >= ?");
    params.push(new Date(filters.from));
  }
  if (filters.to) {
    where.push("e.occurred_at < ?");
    params.push(new Date(filters.to));
  }
  if (filters.types?.length) {
    where.push("e.event_type IN (?)");
    params.push(filters.types);
  }
  if (filters.groupId) {
    where.push("(e.group_id = ? OR e.to_group_id = ?)");
    params.push(filters.groupId, filters.groupId);
  }
  if (filters.paddockId) {
    where.push("(e.paddock_id = ? OR e.to_paddock_id = ?)");
    params.push(filters.paddockId, filters.paddockId);
  }
  if (filters.beforeId) {
    where.push(
      "(e.occurred_at, e.id) < (SELECT occurred_at, id FROM events WHERE id = ?)",
    );
    params.push(filters.beforeId);
  }

  const [rows] = await pool.query(
    `SELECT e.id, e.event_type, e.occurred_at, e.quantity, e.value_numeric, e.value_unit,
            e.description, e.details, e.source, e.is_voided, e.voided_reason, e.created_at,
            e.group_id, g.name AS group_name, e.to_group_id, tg.name AS to_group_name,
            e.paddock_id, p.name AS paddock_name, e.to_paddock_id, tp.name AS to_paddock_name,
            e.category_id, c.name AS category_name, e.to_category_id, tc.name AS to_category_name,
            e.animal_id, a.rfid_tag, e.stock_item_id, s.name AS stock_item_name,
            u.full_name AS created_by_name,
            (SELECT COUNT(*) FROM event_attachments at WHERE at.event_id = e.id) AS attachments_count
     FROM events e
     LEFT JOIN herd_groups g ON g.id = e.group_id
     LEFT JOIN herd_groups tg ON tg.id = e.to_group_id
     LEFT JOIN paddocks p ON p.id = e.paddock_id
     LEFT JOIN paddocks tp ON tp.id = e.to_paddock_id
     LEFT JOIN animal_categories c ON c.id = e.category_id
     LEFT JOIN animal_categories tc ON tc.id = e.to_category_id
     LEFT JOIN animals a ON a.id = e.animal_id
     LEFT JOIN stock_items s ON s.id = e.stock_item_id
     LEFT JOIN users u ON u.id = e.created_by
     WHERE ${where.join(" AND ")}
     ORDER BY e.occurred_at DESC, e.id DESC
     LIMIT ?`,
    [...params, filters.limit + 1],
  );

  const hasMore = rows.length > filters.limit;
  const items = rows.slice(0, filters.limit).map((r) => ({
    ...r,
    details: typeof r.details === "string" ? JSON.parse(r.details) : r.details,
    attachments_count: Number(r.attachments_count),
  }));
  return { items, nextBeforeId: hasMore ? items[items.length - 1].id : null };
}

/** Historial de entradas y salidas de un potrero (animales y lotes). */
export async function getPaddockOccupancy(paddockId, limit = 200) {
  const [rows] = await pool.query(
    `SELECT e.id, e.event_type, e.occurred_at AS moved_at, e.description AS notes, e.quantity,
            a.rfid_tag, g.name AS group_name,
            e.paddock_id AS from_paddock_id, pf.name AS from_paddock,
            e.to_paddock_id, pt.name AS to_paddock,
            CASE WHEN e.to_paddock_id = ? THEN 'ENTRADA' ELSE 'SALIDA' END AS direction,
            u.full_name AS created_by_name
     FROM events e
     LEFT JOIN animals a ON a.id = e.animal_id
     LEFT JOIN herd_groups g ON g.id = e.group_id
     LEFT JOIN paddocks pf ON pf.id = e.paddock_id
     LEFT JOIN paddocks pt ON pt.id = e.to_paddock_id
     LEFT JOIN users u ON u.id = e.created_by
     WHERE e.is_voided = 0
       AND (
         (e.event_type = 'CAMBIO_POTRERO' AND (e.paddock_id = ? OR e.to_paddock_id = ?))
         OR (e.event_type = 'INGRESO' AND e.to_paddock_id = ?)
       )
     ORDER BY e.occurred_at DESC, e.id DESC
     LIMIT ?`,
    [paddockId, paddockId, paddockId, paddockId, limit],
  );
  return rows;
}
