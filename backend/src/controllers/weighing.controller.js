import weighingService from "../services/weighing.service.js";
import { manualWeighingSchema, voidWeighingSchema } from "../schemas/manualWeighing.schema.js";
import { assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

class WeighingController {
  async syncBatch(req, res, next) {
    try {
      const result = await weighingService.processBatchSync(req.body, req.device);
      return sendSuccess(res, result, "Lote sincronizado e integrado con éxito", 201);
    } catch (error) {
      next(error);
    }
  }

  async getByRfid(req, res, next) {
    try {
      const { rfidTag } = req.params;
      await assertEntityAccess(req, "animalByRfid", rfidTag, READ);
      const data = await weighingService.getAnimalFiche(rfidTag);
      return sendSuccess(res, data, "Ficha zootécnica obtenida con éxito");
    } catch (error) {
      next(error);
    }
  }

  async createManual(req, res, next) {
    try {
      const data = manualWeighingSchema.parse(req.body);
      await assertEntityAccess(req, "animalByRfid", data.rfidTag, WRITE).catch((error) => {
        if (error.statusCode === 404) {
          error.message = `No existe un animal con caravana ${data.rfidTag}. Registralo primero desde "Registrar animal".`;
        }
        throw error;
      });
      const result = await weighingService.processManualWeighing(data, req.user.id);
      return sendSuccess(
        res,
        result,
        "Pesaje manual registrado y métricas zootécnicas calculadas con éxito",
        201,
      );
    } catch (error) {
      next(error);
    }
  }

  async voidWeighing(req, res, next) {
    try {
      const weighingId = Number(req.params.id);
      const { reason } = voidWeighingSchema.parse(req.body);
      await assertEntityAccess(req, "weighing", weighingId, WRITE);
      const result = await weighingService.voidWeighing(weighingId, reason, req.user.id);
      return sendSuccess(res, result, "Pesaje anulado");
    } catch (error) {
      next(error);
    }
  }
}

export default new WeighingController();
