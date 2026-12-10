import { z } from "zod";

export const createManualAnimalSchema = z.object({
  farmId: z.number().int().positive("Seleccioná un establecimiento"),
  rfidTag: z
    .string()
    .trim()
    .regex(/^\d{15}$/, "La caravana RFID debe tener exactamente 15 dígitos"),
  visualTag: z.string().trim().max(50).optional().nullable(),
  categoryId: z.number().int().positive(),
  paddockId: z.number().int().positive().optional().nullable(),
  sex: z.enum(["MACHO", "HEMBRA"]).optional().default("MACHO"),
  targetSaleWeight: z.number().positive().max(1500).default(340.0),
  targetGdpv: z.number().positive().max(3).default(0.85),
  initialWeight: z
    .number()
    .positive("El peso inicial debe ser mayor a 0")
    .max(1500, "Peso fuera de rango"),
});
