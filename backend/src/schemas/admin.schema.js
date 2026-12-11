import { z } from "zod";

export const createFarmSchema = z.object({
  // Opcional si el usuario es propietario de un único cliente
  clientId: z.number().int().positive("ID de cliente inválido").optional(),
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(120),
  location: z.string().max(150).optional(),
  totalSurfaceHa: z
    .number()
    .nonnegative("La superficie no puede ser negativa")
    .default(0),
});

export const updateFarmSchema = z
  .object({
    name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(120),
    location: z.string().trim().max(150).nullable(),
    totalSurfaceHa: z.number().nonnegative("La superficie no puede ser negativa").max(1000000),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios para guardar");

export const STOCK_CATEGORIES = [
  "SEMILLA",
  "FERTILIZANTE",
  "FITOSANITARIO",
  "VETERINARIA",
  "COMBUSTIBLE",
  "RACION",
  "GRANO",
  "FORRAJE",
];

export const createStockItemSchema = z.object({
  farmId: z.number().int().positive("ID de establecimiento inválido"),
  name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(120),
  category: z.enum(STOCK_CATEGORIES),
  unitOfMeasure: z.string().min(1).max(20), // 'kg', 'lt', 'dosis', 'bolsa'
  currentQuantity: z
    .number()
    .nonnegative("La cantidad no puede ser negativa")
    .default(0),
  minQuantityAlert: z.number().nonnegative().optional().default(0),
  costPerUnitUsd: z.number().nonnegative().optional().default(0),
  // % de materia seca (insumos de alimentación)
  dryMatterPercent: z.number().min(1).max(100).nullable().optional(),
});

export const adjustStockSchema = z.object({
  deltaQuantity: z
    .number()
    .refine((v) => v !== 0, "La cantidad a ajustar no puede ser cero"),
  movementType: z.enum(["INGRESO", "CONSUMO", "AJUSTE"]).optional(),
  reason: z.string().trim().max(255).optional(),
});
