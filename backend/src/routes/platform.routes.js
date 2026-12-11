import { Router } from "express";
import { z } from "zod";
import * as platform from "../services/platform.service.js";
import { mailConfigured } from "../services/mail.service.js";
import { sendSuccess } from "../middlewares/response.middleware.js";

const optionalText = (max) =>
  z.string().trim().max(max).optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v));
const cuit = z
  .string()
  .trim()
  .regex(/^\d{2}-?\d{8}-?\d$/, "CUIT inválido (11 dígitos, por ejemplo 30-12345678-9)")
  .transform((v) => v.replace(/-/g, "").replace(/^(\d{2})(\d{8})(\d)$/, "$1-$2-$3"));

const orgFields = {
  name: z.string().trim().min(2, "Poné el nombre de la organización").max(120),
  cuit: cuit.optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v)),
  email: z.string().trim().toLowerCase().email("Email inválido").optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v)),
  phone: optionalText(50),
  notes: optionalText(2000),
};
const createOrgSchema = z.object({
  ...orgFields,
  owner: z.object({
    email: z.string().trim().toLowerCase().email("Email del propietario inválido"),
    fullName: z.string().trim().min(2, "Poné el nombre del propietario").max(120),
  }),
  farm: z
    .object({
      name: z.string().trim().min(2, "Poné el nombre del establecimiento").max(100),
      location: optionalText(150),
      totalSurfaceHa: z.number().positive("La superficie debe ser mayor a 0").max(1_000_000),
    })
    .nullable()
    .optional(),
});
// En la edición, "" borra el dato (se guarda NULL)
const clearable = (schema) => schema.optional().or(z.literal(""));
const updateOrgSchema = z.object({
  name: orgFields.name.optional(),
  cuit: clearable(cuit),
  email: clearable(z.string().trim().toLowerCase().email("Email inválido")),
  phone: clearable(z.string().trim().max(50)),
  notes: clearable(z.string().trim().max(2000)),
});
const statusSchema = z.discriminatedUnion("active", [
  z.object({ active: z.literal(true) }),
  z.object({ active: z.literal(false), reason: z.string().trim().min(3, "Indicá el motivo").max(255) }),
]);
const userStatusSchema = z.object({ active: z.boolean(), force: z.boolean().optional() });
const adminFlagSchema = z.object({ value: z.boolean() });

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
const id = (req) => Number(req.params.id);

const router = Router();

router.get("/overview", handle(async (req, res) => {
  sendSuccess(res, { ...(await platform.getOverview()), mailConfigured: mailConfigured() }, "Resumen de la plataforma");
}));

router.get("/organizations", handle(async (req, res) => sendSuccess(res, await platform.listOrganizations(), "Organizaciones")));

router.post("/organizations", handle(async (req, res) => {
  const result = await platform.createOrganization(createOrgSchema.parse(req.body), req.user);
  sendSuccess(res, result, "Organización creada", 201);
}));

router.patch("/organizations/:id", handle(async (req, res) => {
  await platform.updateOrganization(id(req), updateOrgSchema.parse(req.body), req.user);
  sendSuccess(res, { id: id(req) }, "Organización actualizada");
}));

router.post("/organizations/:id/status", handle(async (req, res) => {
  const data = statusSchema.parse(req.body);
  await platform.setOrganizationActive(id(req), data.active, data.reason ?? null, req.user);
  sendSuccess(res, { id: id(req), active: data.active }, data.active ? "Organización reactivada" : "Organización suspendida");
}));

router.get("/users", handle(async (req, res) => sendSuccess(res, await platform.listUsers(), "Usuarios")));

router.post("/users/:id/status", handle(async (req, res) => {
  const data = userStatusSchema.parse(req.body);
  await platform.setUserActive(id(req), data.active, req.user, { force: data.force });
  sendSuccess(res, { id: id(req), active: data.active }, data.active ? "Cuenta activada" : "Cuenta desactivada");
}));

router.post("/users/:id/platform-admin", handle(async (req, res) => {
  const { value } = adminFlagSchema.parse(req.body);
  await platform.setPlatformAdmin(id(req), value, req.user);
  sendSuccess(res, { id: id(req), value }, value ? "Ahora es administrador de la plataforma" : "Ya no es administrador de la plataforma");
}));

router.post("/users/:id/reset-link", handle(async (req, res) => {
  sendSuccess(res, await platform.issueUserLink(id(req), req.user), "Enlace generado");
}));

router.get("/audit", handle(async (req, res) => sendSuccess(res, await platform.listAudit(), "Registro de cambios")));

export default router;
