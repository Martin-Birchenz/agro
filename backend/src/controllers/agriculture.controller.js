import * as agricultureService from "../services/agriculture.service.js";
import {
  createPlotSchema,
  createCampaignSchema,
  registerLaborSchema,
  updateCampaignSchema,
  harvestSchema,
  voidReasonSchema,
} from "../schemas/agriculture.schema.js";
import { cropPricesSchema } from "../schemas/finance.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

class AgricultureController {
  getCampaign = wrap(async (req, res) => {
    const campaignId = Number(req.params.id);
    await assertEntityAccess(req, "campaign", campaignId, READ);
    sendSuccess(res, await agricultureService.getCampaignDetail(campaignId), "Campaña");
  });

  updateCampaign = wrap(async (req, res) => {
    const campaignId = Number(req.params.id);
    const data = updateCampaignSchema.parse(req.body);
    await assertEntityAccess(req, "campaign", campaignId, WRITE);
    await agricultureService.updateCampaign(campaignId, data);
    sendSuccess(res, { id: campaignId }, "Campaña actualizada");
  });

  registerHarvest = wrap(async (req, res) => {
    const campaignId = Number(req.params.id);
    const data = harvestSchema.parse(req.body);
    await assertEntityAccess(req, "campaign", campaignId, WRITE);
    if (data.stockItemId) await assertEntityAccess(req, "stockItem", data.stockItemId, WRITE);
    sendSuccess(res, await agricultureService.registerHarvest(campaignId, data, req.user.id), "Cosecha registrada", 201);
  });

  voidHarvest = wrap(async (req, res) => {
    const harvestId = Number(req.params.id);
    const { reason } = voidReasonSchema.parse(req.body);
    await assertEntityAccess(req, "harvest", harvestId, WRITE);
    await agricultureService.voidHarvest(harvestId, reason, req.user.id);
    sendSuccess(res, { id: harvestId }, "Cosecha anulada");
  });

  voidLabor = wrap(async (req, res) => {
    const laborId = Number(req.params.id);
    const { reason } = voidReasonSchema.parse(req.body);
    await assertEntityAccess(req, "labor", laborId, WRITE);
    await agricultureService.voidLabor(laborId, reason, req.user.id);
    sendSuccess(res, { id: laborId }, "Labor anulada");
  });

  getCropPrices = wrap(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.params.farmId, READ);
    sendSuccess(res, await agricultureService.getCropPrices(farmId), "Precios por cultivo");
  });

  saveCropPrices = wrap(async (req, res) => {
    const data = cropPricesSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    await agricultureService.saveCropPrices(data.farmId, data.prices);
    sendSuccess(res, null, "Precios guardados");
  });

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
