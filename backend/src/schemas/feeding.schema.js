import { z } from "zod";

const id = z.coerce.number().int().positive();
const instant = z
  .string()
  .datetime({ offset: true, message: "Fecha inválida" })
  .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60 * 1000, "La fecha no puede ser futura");

export const dietSchema = z.object({
  farmId: id,
  name: z.string().trim().min(2, "El nombre de la dieta es obligatorio").max(120),
  description: z.string().trim().max(500).nullish(),
  isActive: z.boolean().optional(),
  ingredients: z
    .array(
      z.object({
        stockItemId: id,
        proportionPct: z.coerce.number().positive("La proporción debe ser mayor a 0").max(100),
      }),
    )
    .min(1, "La dieta necesita al menos un ingrediente")
    .max(30),
});

export const feedLoadSchema = z.object({
  farmId: id,
  dietId: id,
  loadedAt: instant,
  totalKg: z.coerce.number().positive("Los kilos deben ser mayores a 0").max(100000),
  items: z
    .array(z.object({ stockItemId: id, actualKg: z.coerce.number().min(0).max(100000) }))
    .optional(),
  deliveries: z
    .array(z.object({ groupId: id, kg: z.coerce.number().positive("Los kilos repartidos deben ser mayores a 0") }))
    .min(1, "Indicá a qué lote(s) se repartió la carga"),
  notes: z.string().trim().max(500).nullish(),
});

export const groupWeighingSchema = z.object({
  weighedAt: instant,
  headsWeighed: z.coerce.number().int().min(1, "Indicá cuántas cabezas se pesaron").max(100000),
  avgWeightKg: z.coerce.number().positive().max(1500, "Peso fuera de rango"),
  notes: z.string().trim().max(500).nullish(),
  confirmImplausible: z.boolean().optional().default(false),
});

export const voidSchema = z.object({
  reason: z.string().trim().min(3, "Indicá el motivo de la anulación").max(255),
});
