import * as agricultureService from "../services/agriculture.service.js";
import {
  createPlotSchema,
  createCampaignSchema,
  registerLaborSchema,
} from "../schemas/agriculture.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

class AgricultureController {
  async getPlotsByFarm(req, res, next) {
    try {
      const { farmId } = await assertFarmAccess(req, req.params.farmId, READ);
      const rows = await agricultureService.getPlotsByFarm(farmId);
      return sendSuccess(res, rows, "Lotes agrícolas recuperados");
    } catch (error) {
      next(error);
    }
  }

  async createPlot(req, res, next) {
    try {
      const data = createPlotSchema.parse(req.body);
      await assertFarmAccess(req, data.farmId, WRITE);
      const plot = await agricultureService.createPlot(data);
      return sendSuccess(res, plot, "Lote creado con éxito", 201);
    } catch (error) {
      next(error);
    }
  }

  async registerLabor(req, res, next) {
    try {
      const data = registerLaborSchema.parse(req.body);
      await assertEntityAccess(req, "campaign", data.campaignId, WRITE);
      const result = await agricultureService.registerLabor(data, req.user.id);
      return sendSuccess(res, result, "Labor registrada y stock descontado con éxito", 201);
    } catch (error) {
      next(error);
    }
  }

  async createCampaign(req, res, next) {
    try {
      const data = createCampaignSchema.parse(req.body);
      await assertEntityAccess(req, "plot", data.plotId, WRITE);
      const campaign = await agricultureService.createCampaign(data);
      return sendSuccess(res, campaign, "Campaña agrícola creada con éxito", 201);
    } catch (error) {
      next(error);
    }
  }

  async getGrossMargins(req, res, next) {
    try {
      const { farmId } = await assertFarmAccess(req, req.params.farmId, READ);
      const analysis = await agricultureService.getGrossMargins(farmId);
      return sendSuccess(res, analysis, "Márgenes brutos calculados con éxito");
    } catch (error) {
      next(error);
    }
  }
}

export default new AgricultureController();
