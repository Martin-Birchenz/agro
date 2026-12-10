import paddockService from "../services/paddock.service.js";
import pool from "../config/db.js";
import paddockRepository from "../repositories/paddock.repository.js";
import { moveAnimalSchema } from "../schemas/paddock.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { getPaddockOccupancy, insertEventRow } from "../services/event.service.js";

class PaddockController {
  async getMetrics(req, res, next) {
    try {
      const paddockId = Number(req.params.paddockId);
      await assertEntityAccess(req, "paddock", paddockId, READ);
      const metrics = await paddockService.getPaddockMetrics(paddockId);
      return sendSuccess(res, metrics, "Métricas de pastoreo y carga calculadas con éxito");
    } catch (error) {
      next(error);
    }
  }

  async getMovements(req, res, next) {
    try {
      const paddockId = Number(req.params.paddockId);
      await assertEntityAccess(req, "paddock", paddockId, READ);
      const rows = await getPaddockOccupancy(paddockId);
      return sendSuccess(res, rows, "Historial de ocupación del potrero");
    } catch (error) {
      next(error);
    }
  }

  async moveAnimal(req, res, next) {
    try {
      const animalId = Number(req.params.animalId);
      const { newPaddockId, movedAt, notes } = moveAnimalSchema.parse(req.body);
      await assertEntityAccess(req, "animal", animalId, WRITE);
      const result = await paddockService.moveAnimalToPaddock(animalId, newPaddockId, {
        movedAt,
        notes,
        userId: req.user.id,
      });
      return sendSuccess(res, result, "Animal trasladado de potrero con éxito");
    } catch (error) {
      next(error);
    }
  }

  async getAll(req, res, next) {
    try {
      const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
      const paddocks = await paddockRepository.getPaddocksByFarm(farmId);
      return sendSuccess(res, paddocks, "Listado de potreros obtenido con éxito");
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      await assertFarmAccess(req, req.body.farmId, WRITE);
      const insertId = await paddockRepository.createPaddock(req.body);
      await insertEventRow(
        pool,
        req.body.farmId,
        "NUEVO_POTRERO",
        new Date().toISOString(),
        {
          paddock_id: insertId,
          value_numeric: req.body.surfaceHa,
          value_unit: "ha",
          description: `Alta del potrero ${req.body.name}`,
        },
        { userId: req.user.id, source: "SISTEMA" },
      );
      return sendSuccess(res, { id: insertId, ...req.body }, "Potrero creado con éxito", 201);
    } catch (error) {
      next(error);
    }
  }
}

export default new PaddockController();
