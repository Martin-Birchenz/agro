import { z } from "zod";
import { RESOURCE_TYPES } from "./paddock.schema.js";
import { STOCK_GROUPS } from "../services/summary.service.js";

const ym = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mes inválido (AAAA-MM)");
const pct = (max = 100) => z.number().min(0).max(max);

export const curveSchema = z.object({
  farmId: z.number().int().positive(),
  name: z.string().trim().min(3, "Poné un nombre").max(100),
  resourceType: z.enum(RESOURCE_TYPES),
  monthlyGrowth: z.array(z.number().min(0, "No puede ser negativo").max(300, "Más de 300 kg MS/ha/día no es realista")).length(12, "Indicá los 12 meses"),
  notes: z.string().trim().max(500).nullish(),
});

export const reservePlanSchema = z.object({
  farmId: z.number().int().positive(),
  name: z.string().trim().min(3, "Poné un nombre").max(120),
  reserveType: z.enum(["SILO", "ROLLO", "GRANO", "HENO", "OTRO"]),
  availableMonth: ym,
  dmKg: z.number().positive("Indicá los kg de materia seca").max(100000000),
  plotId: z.number().int().positive().nullish(),
  notes: z.string().trim().max(500).nullish(),
});

const movement = z.object({
  month: ym,
  group: z.enum(STOCK_GROUPS),
  heads: z.number().positive().max(100000),
  sex: z.enum(["MACHO", "HEMBRA"]).optional(),
  ageMonths: z.number().int().min(0).max(240).optional(),
});

export const projectionParamsSchema = z
  .object({
    horizonMonths: z.number().int().min(6).max(60),
    serviceStartMonth: z.number().int().min(1).max(12),
    serviceMonths: z.number().int().min(1).max(6),
    pregnancyRate: pct(),
    gestationLoss: pct(50),
    calfMortality: pct(50),
    weaningAgeMonths: z.number().int().min(2).max(10),
    cowCullRate: pct(),
    sellEmptyCows: z.boolean(),
    emptySaleDelayMonths: z.number().int().min(0).max(12),
    replacementRate: pct(),
    heiferServiceAgeMonths: z.number().int().min(12).max(36),
    maleSaleAgeMonths: z.number().int().min(2).max(36),
    heiferSaleAgeMonths: z.number().int().min(2).max(36),
    fatteningSaleMonths: z.number().int().min(0).max(24),
    adultMortality: pct(50),
    youngMortality: pct(50),
    bullRatio: pct(20),
    purchases: z.array(movement).max(100),
    extraSales: z.array(movement).max(100),
  })
  .partial();

export const scenarioSchema = z.object({
  farmId: z.number().int().positive(),
  name: z.string().trim().min(2, "Poné un nombre").max(100),
  params: projectionParamsSchema,
  isDefault: z.boolean().default(false),
});
