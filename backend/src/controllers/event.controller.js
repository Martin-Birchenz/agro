import * as eventService from "../services/event.service.js";
import herdRepository from "../repositories/herd.repository.js";
import pool from "../config/db.js";
import { storage, ALLOWED_MIME_TYPES } from "../services/storage.service.js";
import {
  createEventSchema,
  listEventsSchema,
  voidEventSchema,
  createGroupSchema,
  updateGroupSchema,
} from "../schemas/event.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { DomainError } from "../middlewares/error.middleware.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

// ---------- Lotes ----------
export const listGroups = async (req, res, next) => {
  try {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const groups = await herdRepository.getGroupsByFarm(farmId, {
      includeInactive: req.query.includeInactive === "true",
    });
    const stock = await herdRepository.getStockByGroups(groups.map((g) => g.id));

    const result = groups.map((g) => {
      const lines = stock.filter((s) => s.group_id === g.id);
      return {
        ...g,
        stock: lines.map((s) => ({
          categoryId: s.category_id,
          categoryName: s.category_name,
          stockGroup: s.stock_group,
          heads: Number(s.heads),
        })),
        totalHeads: lines.reduce((acc, s) => acc + Number(s.heads), 0),
        totalEv: Number(
          lines.reduce((acc, s) => acc + Number(s.heads) * Number(s.ev_coefficient), 0).toFixed(2),
        ),
      };
    });
    return sendSuccess(res, result, "Lotes obtenidos");
  } catch (error) {
    next(error);
  }
};

export const createGroup = async (req, res, next) => {
  try {
    const data = createGroupSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    if (data.paddockId) {
      const [p] = await pool.query("SELECT farm_id FROM paddocks WHERE id = ?", [data.paddockId]);
      if (!p[0] || p[0].farm_id !== data.farmId) {
        throw new DomainError("El potrero no pertenece a este establecimiento", 422);
      }
    }
    const [result] = await pool.query(
      "INSERT INTO herd_groups (farm_id, name, purpose, paddock_id, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)",
      [data.farmId, data.name, data.purpose, data.paddockId ?? null, data.notes ?? null, req.user.id],
    );
    return sendSuccess(res, await herdRepository.getGroup(result.insertId), "Lote creado", 201);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return next(new DomainError("Ya existe un lote con ese nombre en el establecimiento", 409));
    }
    next(error);
  }
};

export const updateGroup = async (req, res, next) => {
  try {
    const groupId = Number(req.params.id);
    const data = updateGroupSchema.parse(req.body);
    await assertEntityAccess(req, "herdGroup", groupId, WRITE);

    if (data.isActive === false) {
      const stock = await herdRepository.getStockByGroups([groupId]);
      if (stock.length > 0) {
        throw new DomainError(
          "El lote todavía tiene hacienda: pasala a otro lote o registrá su egreso antes de desactivarlo",
          422,
        );
      }
    }
    const columns = { name: "name", purpose: "purpose", notes: "notes", isActive: "is_active" };
    const sets = Object.keys(data).map((k) => `${columns[k]} = ?`);
    await pool.query(`UPDATE herd_groups SET ${sets.join(", ")} WHERE id = ?`, [
      ...Object.values(data).map((v) => (typeof v === "boolean" ? Number(v) : v)),
      groupId,
    ]);
    return sendSuccess(res, await herdRepository.getGroup(groupId), "Lote actualizado");
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return next(new DomainError("Ya existe un lote con ese nombre en el establecimiento", 409));
    }
    next(error);
  }
};

export const listCategories = async (req, res, next) => {
  try {
    return sendSuccess(res, await herdRepository.getCategories(), "Categorías obtenidas");
  } catch (error) {
    next(error);
  }
};

// ---------- Eventos ----------
export const listEvents = async (req, res, next) => {
  try {
    const filters = listEventsSchema.parse(req.query);
    await assertFarmAccess(req, filters.farmId, READ);
    return sendSuccess(res, await eventService.listEvents(filters), "Bitácora obtenida");
  } catch (error) {
    next(error);
  }
};

export const createEvent = async (req, res, next) => {
  try {
    const data = createEventSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    let result;
    try {
      result = await eventService.createEvent(data, { userId: req.user.id });
    } catch (error) {
      // Dos envíos simultáneos del mismo registro: el segundo choca con la clave única
      if (error.code !== "ER_DUP_ENTRY" || !data.clientId) throw error;
      result = await eventService.createEvent(data, { userId: req.user.id });
    }
    if (result.duplicate) return sendSuccess(res, result, "El registro ya se había guardado", 200);
    return sendSuccess(res, result, "Evento registrado", 201);
  } catch (error) {
    next(error);
  }
};

export const voidEvent = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const { reason } = voidEventSchema.parse(req.body);
    await assertEntityAccess(req, "event", eventId, WRITE);
    return sendSuccess(res, await eventService.voidEvent(eventId, reason, req.user.id), "Evento anulado");
  } catch (error) {
    next(error);
  }
};

// ---------- Adjuntos ----------
export const uploadAttachments = async (req, res, next) => {
  const savedKeys = [];
  try {
    const eventId = Number(req.params.id);
    const { farmId } = await assertEntityAccess(req, "event", eventId, WRITE);
    const files = req.files || [];
    if (files.length === 0) throw new DomainError("No se recibió ningún archivo", 400);

    const created = [];
    for (const file of files) {
      if (!ALLOWED_MIME_TYPES[file.mimetype]) {
        throw new DomainError(`Tipo de archivo no permitido: ${file.originalname}`, 415);
      }
      const key = await storage.save(file.buffer, { farmId, mimeType: file.mimetype });
      savedKeys.push(key);
      const [r] = await pool.query(
        `INSERT INTO event_attachments (event_id, farm_id, original_name, mime_type, size_bytes, storage_key, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [eventId, farmId, file.originalname.slice(0, 255), file.mimetype, file.size, key, req.user.id],
      );
      created.push({ id: r.insertId, originalName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size });
    }
    return sendSuccess(res, created, "Adjuntos guardados", 201);
  } catch (error) {
    await Promise.all(savedKeys.map((k) => storage.remove(k).catch(() => {})));
    next(error);
  }
};

export const listAttachments = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    await assertEntityAccess(req, "event", eventId, READ);
    const [rows] = await pool.query(
      `SELECT id, original_name, mime_type, size_bytes, created_at
       FROM event_attachments WHERE event_id = ? ORDER BY id`,
      [eventId],
    );
    return sendSuccess(res, rows, "Adjuntos del evento");
  } catch (error) {
    next(error);
  }
};

export const downloadAttachment = async (req, res, next) => {
  try {
    const attachmentId = Number(req.params.id);
    await assertEntityAccess(req, "attachment", attachmentId, READ);
    const [[file]] = await pool.query(
      "SELECT original_name, mime_type, size_bytes, storage_key FROM event_attachments WHERE id = ?",
      [attachmentId],
    );
    let stream;
    try {
      stream = await storage.getStream(file.storage_key);
    } catch {
      throw new DomainError("El archivo no está disponible", 404);
    }
    res.setHeader("Content-Type", file.mime_type);
    res.setHeader("Content-Length", file.size_bytes);
    res.setHeader(
      "Content-Disposition",
      `inline; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  } catch (error) {
    next(error);
  }
};
