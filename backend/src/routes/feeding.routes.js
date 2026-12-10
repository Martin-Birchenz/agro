import { Router } from "express";
import * as feeding from "../services/feeding.service.js";
import * as production from "../services/production.service.js";
import { dietSchema, feedLoadSchema, groupWeighingSchema, voidSchema } from "../schemas/feeding.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { DomainError } from "../middlewares/error.middleware.js";

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return next(new DomainError("Ya existe una dieta con ese nombre", 409));
    next(error);
  }
};

// ---------- Alimentación ----------
export const feedingRouter = Router();

feedingRouter.get(
  "/diets",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await feeding.listDiets(farmId, { includeInactive: req.query.includeInactive === "true" }), "Dietas");
  }),
);

feedingRouter.post(
  "/diets",
  handle(async (req, res) => {
    const data = dietSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    const { id } = await feeding.saveDiet(data, req.user.id);
    sendSuccess(res, (await feeding.listDiets(data.farmId, { includeInactive: true })).find((d) => d.id === id), "Dieta creada", 201);
  }),
);

feedingRouter.put(
  "/diets/:id",
  handle(async (req, res) => {
    const dietId = Number(req.params.id);
    const data = dietSchema.parse(req.body);
    await assertEntityAccess(req, "diet", dietId, WRITE);
    await feeding.saveDiet(data, req.user.id, dietId);
    sendSuccess(res, (await feeding.listDiets(data.farmId, { includeInactive: true })).find((d) => d.id === dietId), "Dieta actualizada");
  }),
);

feedingRouter.get(
  "/loads",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await feeding.listFeedLoads(farmId), "Cargas de mixer");
  }),
);

feedingRouter.post(
  "/loads",
  handle(async (req, res) => {
    const data = feedLoadSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, await feeding.createFeedLoad(data, req.user.id), "Carga registrada", 201);
  }),
);

feedingRouter.post(
  "/loads/:id/void",
  handle(async (req, res) => {
    const loadId = Number(req.params.id);
    const { reason } = voidSchema.parse(req.body);
    await assertEntityAccess(req, "feedLoad", loadId, WRITE);
    sendSuccess(res, await feeding.voidFeedLoad(loadId, reason, req.user.id), "Carga anulada");
  }),
);

feedingRouter.get(
  "/reserves",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await feeding.getFeedReserves(farmId), "Reservas de alimento");
  }),
);

// ---------- Producción (recría, engorde, feedlot) ----------
export const productionRouter = Router();

productionRouter.get(
  "/groups",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await production.listProductionGroups(farmId), "Seguimiento productivo");
  }),
);

productionRouter.get(
  "/groups/:id",
  handle(async (req, res) => {
    const groupId = Number(req.params.id);
    await assertEntityAccess(req, "herdGroup", groupId, READ);
    sendSuccess(res, await production.getProductionGroup(groupId), "Seguimiento del lote");
  }),
);

productionRouter.post(
  "/groups/:id/weighings",
  handle(async (req, res) => {
    const groupId = Number(req.params.id);
    const data = groupWeighingSchema.parse(req.body);
    await assertEntityAccess(req, "herdGroup", groupId, WRITE);
    sendSuccess(res, await production.createGroupWeighing({ ...data, groupId }, req.user.id), "Pesada registrada", 201);
  }),
);

productionRouter.post(
  "/weighings/:id/void",
  handle(async (req, res) => {
    const weighingId = Number(req.params.id);
    const { reason } = voidSchema.parse(req.body);
    await assertEntityAccess(req, "groupWeighing", weighingId, WRITE);
    sendSuccess(res, await production.voidGroupWeighing(weighingId, reason, req.user.id), "Pesada anulada");
  }),
);
