import * as visitService from "../services/visit.service.js";
import * as taskService from "../services/task.service.js";
import { writeVisitPdf } from "../services/visitPdf.service.js";
import {
  visitSchema,
  listVisitsSchema,
  createTaskSchema,
  updateTaskSchema,
  listTasksSchema,
} from "../schemas/visit.schema.js";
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

// ---------- Recorridas ----------
export const listVisits = handle(async (req, res) => {
  const { farmId, limit } = listVisitsSchema.parse(req.query);
  await assertFarmAccess(req, farmId, READ);
  sendSuccess(res, await visitService.listVisits(farmId, limit), "Recorridas obtenidas");
});

export const getVisit = handle(async (req, res) => {
  const visitId = Number(req.params.id);
  await assertEntityAccess(req, "visit", visitId, READ);
  sendSuccess(res, await visitService.getVisit(visitId), "Recorrida obtenida");
});

export const createVisit = handle(async (req, res) => {
  const data = visitSchema.parse(req.body);
  await assertFarmAccess(req, data.farmId, WRITE);
  const { id } = await visitService.createVisit(data, req.user.id);
  sendSuccess(res, await visitService.getVisit(id), "Recorrida guardada", 201);
});

export const updateVisit = handle(async (req, res) => {
  const visitId = Number(req.params.id);
  const data = visitSchema.parse(req.body);
  await assertEntityAccess(req, "visit", visitId, WRITE);
  await visitService.updateVisit(visitId, data, req.user.id);
  sendSuccess(res, await visitService.getVisit(visitId), "Recorrida actualizada");
});

export const visitPdf = handle(async (req, res) => {
  const visitId = Number(req.params.id);
  await assertEntityAccess(req, "visit", visitId, READ);
  const visit = await visitService.getVisit(visitId);
  const day = new Date(visit.visited_at).toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Cordoba" });
  const slug = visit.farm_name.normalize("NFD").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="recorrida_${slug}_${day}.pdf"`);
  writeVisitPdf(visit, res);
});

export const applyStock = handle(async (req, res) => {
  const visitId = Number(req.params.id);
  await assertEntityAccess(req, "visit", visitId, WRITE);
  sendSuccess(res, await visitService.applyStockAsRecount(visitId, req.user.id), "Conteo aplicado como recuento");
});

export const generateTasks = handle(async (req, res) => {
  const visitId = Number(req.params.id);
  await assertEntityAccess(req, "visit", visitId, WRITE);
  sendSuccess(res, await visitService.generateTasksFromVisit(visitId, req.user.id), "Tareas generadas", 201);
});

// ---------- Tareas ----------
export const listTasks = handle(async (req, res) => {
  const filters = listTasksSchema.parse(req.query);
  await assertFarmAccess(req, filters.farmId, READ);
  sendSuccess(res, await taskService.listTasks(filters, req.user.id), "Tareas obtenidas");
});

export const createTask = handle(async (req, res) => {
  const data = createTaskSchema.parse(req.body);
  await assertFarmAccess(req, data.farmId, WRITE);
  sendSuccess(res, await taskService.createTask(data, req.user.id), "Tarea creada", 201);
});

export const updateTask = handle(async (req, res) => {
  const taskId = Number(req.params.id);
  const data = updateTaskSchema.parse(req.body);
  await assertEntityAccess(req, "task", taskId, WRITE);
  sendSuccess(res, await taskService.updateTask(taskId, data, req.user.id), "Tarea actualizada");
});

export const listMembers = handle(async (req, res) => {
  const { farmId } = await assertFarmAccess(req, req.params.farmId, READ);
  sendSuccess(res, await taskService.listFarmMembers(farmId), "Usuarios del establecimiento");
});
