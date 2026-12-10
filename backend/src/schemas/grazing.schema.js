import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");

export const planSchema = z.object({
  farmId: z.number().int().positive(),
  groupId: z.number().int().positive("Elegí el lote"),
  paddockId: z.number().int().positive("Elegí el potrero"),
  plannedStart: isoDate,
  plannedDays: z.number().int().min(1, "Al menos 1 día").max(365),
  notes: z.string().trim().max(500).nullish(),
});

export const planUpdateSchema = z
  .object({
    paddockId: z.number().int().positive(),
    plannedStart: isoDate,
    plannedDays: z.number().int().min(1).max(365),
    notes: z.string().trim().max(500).nullable(),
  })
  .partial();

export const executeSchema = z.object({
  occurredAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(255).optional(),
});
