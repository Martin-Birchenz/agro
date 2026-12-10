import { Router } from "express";
import { z } from "zod";
import { getFarmSummary, localToday } from "../services/summary.service.js";
import { assertFarmAccess } from "../services/access.service.js";
import { READ } from "../config/auth.js";
import { sendSuccess } from "../middlewares/response.middleware.js";
import { DomainError } from "../middlewares/error.middleware.js";

const router = Router();

const summarySchema = z.object({
  farmId: z.coerce.number().int().positive(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

router.get("/", async (req, res, next) => {
  try {
    const query = summarySchema.parse(req.query);
    const { farmId } = await assertFarmAccess(req, query.farmId, READ);

    // Por defecto: los últimos 12 meses hasta hoy
    const to = query.to ?? localToday();
    let from = query.from;
    if (!from) {
      const d = new Date(`${to}T12:00:00Z`);
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      d.setUTCDate(d.getUTCDate() + 1);
      from = d.toISOString().slice(0, 10);
    }
    if (from > to) throw new DomainError("La fecha de inicio es posterior a la de fin", 400);
    if ((new Date(to) - new Date(from)) / 86400000 > 3 * 366) {
      throw new DomainError("El período no puede superar los 3 años", 400);
    }

    sendSuccess(res, await getFarmSummary(farmId, { from, to }), "Resumen del establecimiento");
  } catch (error) {
    next(error);
  }
});

export default router;
