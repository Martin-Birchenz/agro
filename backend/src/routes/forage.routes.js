import { Router } from "express";
import * as forage from "../services/forage.service.js";
import * as projection from "../services/projection.service.js";
import { curveSchema, reservePlanSchema, projectionParamsSchema, scenarioSchema } from "../schemas/forage.schema.js";
import { assertFarmAccess, assertEntityAccess } from "../services/access.service.js";
import { READ, WRITE } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const id = (req) => Number(req.params.id);
const optionalId = (v) => (v ? Number(v) : null);

// ---------- Cadena forrajera ----------
export const forageRouter = Router();

forageRouter.get(
  "/budget",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const months = Math.min(24, Math.max(6, Number(req.query.months) || 12));
    const params = await projection.scenarioParams(farmId, optionalId(req.query.scenarioId));
    sendSuccess(res, await forage.getForageBudget(farmId, { months, scenarioParams: params }), "Cadena forrajera");
  }),
);

forageRouter.get(
  "/curves",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await forage.listCurves(farmId), "Curvas de crecimiento");
  }),
);

forageRouter.post(
  "/curves",
  handle(async (req, res) => {
    const data = curveSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, { id: await forage.saveCurve(data.farmId, data, req.user.id) }, "Curva creada", 201);
  }),
);

forageRouter.put(
  "/curves/:id",
  handle(async (req, res) => {
    const data = curveSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    await forage.saveCurve(data.farmId, data, req.user.id, id(req));
    sendSuccess(res, { id: id(req) }, "Curva actualizada");
  }),
);

forageRouter.delete(
  "/curves/:id",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, WRITE);
    await forage.deleteCurve(farmId, id(req));
    sendSuccess(res, { id: id(req) }, "Curva eliminada");
  }),
);

forageRouter.get(
  "/reserve-plans",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, await forage.listReservePlans(farmId), "Reservas planificadas");
  }),
);

forageRouter.post(
  "/reserve-plans",
  handle(async (req, res) => {
    const data = reservePlanSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    sendSuccess(res, { id: await forage.createReservePlan(data, req.user.id) }, "Reserva planificada", 201);
  }),
);

forageRouter.delete(
  "/reserve-plans/:id",
  handle(async (req, res) => {
    await assertEntityAccess(req, "reservePlan", id(req), WRITE);
    await forage.deleteReservePlan(id(req));
    sendSuccess(res, { id: id(req) }, "Reserva quitada");
  }),
);

// ---------- Proyección del rodeo ----------
export const projectionRouter = Router();

projectionRouter.get(
  "/",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    const params = await projection.scenarioParams(farmId, optionalId(req.query.scenarioId));
    sendSuccess(res, await projection.getProjection(farmId, params), "Proyección del rodeo");
  }),
);

/** Proyección con parámetros sin guardar (para probar cambios antes de guardarlos). */
projectionRouter.post(
  "/preview",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.body.farmId, READ);
    const params = { ...projection.DEFAULT_PARAMS, ...projectionParamsSchema.parse(req.body.params ?? {}) };
    sendSuccess(res, await projection.getProjection(farmId, params), "Proyección del rodeo");
  }),
);

projectionRouter.get(
  "/scenarios",
  handle(async (req, res) => {
    const { farmId } = await assertFarmAccess(req, req.query.farmId, READ);
    sendSuccess(res, { scenarios: await projection.listScenarios(farmId), defaults: projection.DEFAULT_PARAMS }, "Escenarios");
  }),
);

projectionRouter.post(
  "/scenarios",
  handle(async (req, res) => {
    const data = scenarioSchema.parse(req.body);
    await assertFarmAccess(req, data.farmId, WRITE);
    const scenarioId = await projection.saveScenario(data.farmId, data, req.user.id);
    sendSuccess(res, { id: scenarioId }, "Escenario guardado", 201);
  }),
);

projectionRouter.put(
  "/scenarios/:id",
  handle(async (req, res) => {
    const data = scenarioSchema.parse(req.body);
    const access = await assertEntityAccess(req, "herdScenario", id(req), WRITE);
    await projection.saveScenario(access.farmId, data, req.user.id, id(req));
    sendSuccess(res, { id: id(req) }, "Escenario actualizado");
  }),
);

projectionRouter.delete(
  "/scenarios/:id",
  handle(async (req, res) => {
    await assertEntityAccess(req, "herdScenario", id(req), WRITE);
    await projection.deleteScenario(id(req));
    sendSuccess(res, { id: id(req) }, "Escenario eliminado");
  }),
);
