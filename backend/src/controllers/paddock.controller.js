import paddockService from "../services/paddock.service.js";
import paddockRepository from "../repositories/paddock.repository.js";
import { moveAnimalSchema, createPaddockSchema, updatePaddockSchema, importPaddocksSchema } from "../schemas/paddock.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { getPaddockOccupancy } from "../services/event.service.js";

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
      const paddocks = await paddockRepository.getPaddocksByFarm(farmId, { includeInactive: req.query.includeInactive === "true" });
      return sendSuccess(res, paddocks, "Listado de potreros obtenido con éxito");
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      const data = createPaddockSchema.parse(req.body);
      await assertFarmAccess(req, data.farmId, WRITE);
      const { id, surfaceHa } = await paddockService.createPaddock(data, req.user.id);
      const { geometry: _g, ...rest } = data;
      return sendSuccess(res, { id, ...rest, surfaceHa }, "Potrero creado con éxito", 201);
    } catch (error) {
      next(error);
    }
  }

  async importShapes(req, res, next) {
    try {
      const data = importPaddocksSchema.parse(req.body);
      await assertFarmAccess(req, data.farmId, WRITE);
      const result = await paddockService.importPaddocks(data.farmId, data.items, req.user.id);
      return sendSuccess(res, result, "Potreros importados", 201);
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      const paddockId = Number(req.params.paddockId);
      const changes = updatePaddockSchema.parse(req.body);
      await assertEntityAccess(req, "paddock", paddockId, WRITE);
      await paddockService.updatePaddock(paddockId, changes);
      const paddock = await paddockRepository.getPaddock(paddockId);
      const { geometry: _g, ...rest } = paddock;
      return sendSuccess(res, rest, "Potrero actualizado");
    } catch (error) {
      next(error);
    }
  }

}

export default new PaddockController();
