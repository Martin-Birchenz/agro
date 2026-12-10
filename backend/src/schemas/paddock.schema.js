import { z } from "zod";

export const createPaddockSchema = z.object({
  farmId: z.number().int().positive("Seleccioná un establecimiento"),
  name: z
    .string()
    .trim()
    .min(3, "El nombre del potrero debe tener al menos 3 caracteres")
    .max(100),
  surfaceHa: z.number().positive("La superficie debe ser mayor a 0").max(100000),
  availableForageKgHa: z.number().nonnegative().max(30000).default(3500.0),
  grazingEfficiencyPercent: z.number().min(1).max(100).default(55.0),
  paddockType: z.enum(["POTRERO", "CORRAL"]).default("POTRERO"),
});

export const moveAnimalSchema = z.object({
  newPaddockId: z.coerce.number().int().positive("Seleccioná el potrero de destino"),
  movedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(255).optional(),
});
