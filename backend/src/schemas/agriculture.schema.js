import { z } from "zod";

export const CROP_TYPES = [
  "SOJA_1RA",
  "SOJA_2DA",
  "MAIZ",
  "TRIGO",
  "GIRASOL",
  "SORGO",
  "CEBADA",
];
export const CAMPAIGN_STATUS = [
  "PLANIFICADO",
  "SEMBRADO",
  "EN_DESARROLLO",
  "COSECHADO",
  "CANCELADO",
];
export const LABOR_TYPES = [
  "BARBECHO",
  "PULVERIZACION",
  "SIEMBRA",
  "FERTILIZACION",
  "COSECHA",
];

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}/, "Fecha inválida (AAAA-MM-DD)");

export const createPlotSchema = z.object({
  farmId: z.number().int().positive(),
  name: z.string().trim().min(2, "El nombre del lote es obligatorio").max(80),
  surfaceHa: z.number().positive("La superficie debe ser mayor a 0").max(100000),
  soilType: z.string().trim().max(60).nullable().optional(),
});

export const createCampaignSchema = z.object({
  plotId: z.number().int().positive(),
  cropType: z.enum(CROP_TYPES),
  seasonYear: z
    .string()
    .regex(/^\d{4}\/\d{4}$/, "La campaña debe tener formato 2026/2027"),
  status: z.enum(CAMPAIGN_STATUS).default("PLANIFICADO"),
  sowingDate: isoDate.nullable().optional(),
  targetYieldTnHa: z.number().nonnegative().max(30).nullable().optional(),
});

export const registerLaborSchema = z.object({
  campaignId: z.number().int().positive("Seleccioná una campaña"),
  laborType: z.enum(LABOR_TYPES),
  laborDate: isoDate.optional(),
  appliedSurfaceHa: z.number().positive("La superficie aplicada debe ser mayor a 0").optional(),
  contractorName: z.string().trim().max(100).nullable().optional(),
  laborCostUsdHa: z.number().nonnegative().default(0),
  notes: z.string().max(2000).nullable().optional(),
  supplies: z
    .array(
      z.object({
        stockItemId: z.number().int().positive(),
        dosePerHa: z.number().positive("La dosis debe ser mayor a 0"),
      }),
    )
    .default([]),
});
