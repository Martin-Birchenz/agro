import { Router } from "express";
import { z } from "zod";
import * as team from "../services/team.service.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

const ROLES = ["VIEWER", "MANAGER", "ADVISOR", "OWNER"];
const farmId = z.number().int().positive().nullable();
const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email inválido"),
  fullName: z.string().trim().min(2, "Poné el nombre").max(120),
  role: z.enum(ROLES),
  farmId,
});
const grantSchema = z.object({ userId: z.number().int().positive(), role: z.enum(ROLES), farmId });
const roleSchema = z.object({ role: z.enum(ROLES) });

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const clientOf = (req) => team.assertClientAdmin(req, req.query.clientId ?? req.body?.clientId);
const id = (req) => Number(req.params.id);

const router = Router();

router.get("/", handle(async (req, res) => sendSuccess(res, await team.listTeam(clientOf(req)), "Equipo")));

router.post(
  "/users",
  handle(async (req, res) => {
    const clientId = clientOf(req);
    const data = inviteSchema.parse(req.body);
    const result = await team.inviteUser(clientId, data, req.user);
    sendSuccess(res, result, result.created ? "Usuario creado" : "Acceso agregado", 201);
  }),
);

router.post(
  "/memberships",
  handle(async (req, res) => {
    const clientId = clientOf(req);
    sendSuccess(res, { id: await team.grantAccess(clientId, grantSchema.parse(req.body)) }, "Acceso agregado", 201);
  }),
);

router.patch(
  "/memberships/:id",
  handle(async (req, res) => {
    await team.changeRole(clientOf(req), id(req), roleSchema.parse(req.body).role);
    sendSuccess(res, { id: id(req) }, "Rol actualizado");
  }),
);

router.delete(
  "/memberships/:id",
  handle(async (req, res) => {
    await team.revokeMembership(clientOf(req), id(req));
    sendSuccess(res, { id: id(req) }, "Acceso quitado");
  }),
);

router.delete(
  "/users/:id",
  handle(async (req, res) => {
    await team.revokeUser(clientOf(req), id(req));
    sendSuccess(res, { id: id(req) }, "Se quitaron todos sus accesos");
  }),
);

router.post(
  "/users/:id/reset-link",
  handle(async (req, res) => {
    sendSuccess(res, await team.issueResetLink(clientOf(req), id(req), req.user.id), "Enlace generado");
  }),
);

export default router;
