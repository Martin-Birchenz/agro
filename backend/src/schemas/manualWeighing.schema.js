import { z } from "zod";

export const manualWeighingSchema = z.object({
  rfidTag: z
    .string()
    .trim()
    .regex(/^\d{15}$/, "La caravana RFID debe tener 15 dígitos"),
  weightKg: z
    .number()
    .positive("El peso debe ser mayor a 0")
    .max(1500, "Peso fuera de rango"),
  weighedAt: z
    .string()
    .datetime({ offset: true, message: "Fecha inválida (ISO 8601)" })
    .optional()
    .default(() => new Date().toISOString())
    .refine(
      (v) => new Date(v).getTime() <= Date.now() + 5 * 60 * 1000,
      "La fecha del pesaje no puede ser futura",
    ),
  // Aceptado por compatibilidad: el objetivo de venta se toma del animal
  targetWeightKg: z.number().positive().optional(),
  // El usuario confirma registrar un pesaje marcado como implausible
  confirmImplausible: z.boolean().optional().default(false),
  notes: z.string().max(255).optional(),
});

export const voidWeighingSchema = z.object({
  reason: z.string().trim().min(3, "Indicá el motivo de la anulación").max(255),
});
