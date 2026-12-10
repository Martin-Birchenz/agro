import { Router } from "express";
import * as map from "../services/map.service.js";
import * as grazing from "../services/grazing.service.js";
import { featureSchema, featureUpdateSchema, shapeSchema, mapViewSchema } from "../schemas/map.schema.js";
import { planSchema, planUpdateSchema, executeSchema } from "../schemas/grazing.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { DomainError } from "../middlewares/error.middleware.js";

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const id = (req) => Number(req.params.id);

// ---------- Mapa ----------
export const mapRouter = Router();

mapRouter.get(
  "/",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await map.getFarmMap(farmId), "Mapa del establecimiento");
  }),
);

mapRouter.put(
  "/farms/:id/view",
  handle(async (req, res) => {
    const view = mapViewSchema.parse(req.body);
    await assertFarmAccess(req, id(req), WRITE);
    await map.saveFarmView(id(req), view);
    sendSuccess(res, view, "Vista inicial del mapa guardada");
  }),
);

mapRouter.put(
  "/plots/:id/geometry",
  handle(async (req, res) => {
    const data = shapeSchema.parse(req.body);
    await assertEntityAccess(req, "plot", id(req), WRITE);
    await map.setPlotGeometry(id(req), data);
    sendSuccess(res, { id: id(req) }, "Forma del lote guardada");
  }),
);

mapRouter.post(
  "/features",
  handle(async (req, res) => {
    const data = featureSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, { id: await map.createFeature(data, req.user.id) }, "Elemento agregado al mapa", 201);
  }),
);

mapRouter.put(
  "/features/:id",
  handle(async (req, res) => {
    const data = featureUpdateSchema.parse(req.body);
    await assertEntityAccess(req, "mapFeature", id(req), WRITE);
    await map.updateFeature(id(req), data);
    sendSuccess(res, { id: id(req) }, "Elemento actualizado");
  }),
);

mapRouter.delete(
  "/features/:id",
  handle(async (req, res) => {
    await assertEntityAccess(req, "mapFeature", id(req), WRITE);
    await map.deleteFeature(id(req));
    sendSuccess(res, { id: id(req) }, "Elemento quitado del mapa");
  }),
);

// ---------- Pastoreo ----------
export const grazingRouter = Router();

grazingRouter.get(
  "/status",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await grazing.getGrazingStatus(farmId), "Estado de los potreros");
  }),
);

grazingRouter.get(
  "/calendar",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const to = req.query.to ? new Date(req.query.to) : new Date();
    const from = req.query.from ? new Date(req.query.from) : new Date(to.getTime() - 180 * 86400000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      throw new DomainError("Período inválido", 400);
    }
    if (to - from > 3 * 366 * 86400000) throw new DomainError("El período no puede superar 3 años", 400);
    sendSuccess(res, await grazing.getOccupancyCalendar(farmId, from.toISOString(), to.toISOString()), "Calendario de ocupación");
  }),
);

grazingRouter.get(
  "/paddocks/:id/history",
  handle(async (req, res) => {
    await assertEntityAccess(req, "paddock", id(req), READ);
    sendSuccess(res, await grazing.getPaddockHistory(id(req)), "Historial del potrero");
  }),
);

grazingRouter.get(
  "/estimate",
  handle(async (req, res) => {
    const groupId = Number(req.query.groupId);
    const paddockId = Number(req.query.paddockId);
    const { farmId } = await assertEntityAccess(req, "herdGroup", groupId, READ);
    const paddockAccess = await assertEntityAccess(req, "paddock", paddockId, READ);
    if (paddockAccess.farmId !== farmId) throw new DomainError("El potrero no es de este establecimiento", 422);
    sendSuccess(res, await grazing.estimateGrazing(groupId, paddockId), "Estimación de pastoreo");
  }),
);

grazingRouter.get(
  "/plans",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await grazing.listPlans(farmId, { includeClosed: req.query.includeClosed === "true" }), "Rotaciones");
  }),
);

grazingRouter.post(
  "/plans",
  handle(async (req, res) => {
    const data = planSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    const planId = await grazing.createPlan(data, req.user.id);
    const plans = await grazing.listPlans(data.farmId);
    sendSuccess(res, plans.find((p) => p.id === planId), "Rotación planificada", 201);
  }),
);

grazingRouter.put(
  "/plans/:id",
  handle(async (req, res) => {
    const data = planUpdateSchema.parse(req.body);
    await assertEntityAccess(req, "grazingPlan", id(req), WRITE);
    await grazing.updatePlan(id(req), data);
    sendSuccess(res, { id: id(req) }, "Rotación actualizada");
  }),
);

grazingRouter.post(
  "/plans/:id/cancel",
  handle(async (req, res) => {
    await assertEntityAccess(req, "grazingPlan", id(req), WRITE);
    await grazing.cancelPlan(id(req));
    sendSuccess(res, { id: id(req) }, "Rotación cancelada");
  }),
);

grazingRouter.post(
  "/plans/:id/execute",
  handle(async (req, res) => {
    const data = executeSchema.parse(req.body ?? {});
    await assertEntityAccess(req, "grazingPlan", id(req), WRITE);
    sendSuccess(res, await grazing.executePlan(id(req), data, req.user.id), "Lote trasladado según la rotación");
  }),
);
