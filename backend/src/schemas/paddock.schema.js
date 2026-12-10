import { z } from "zod";
import { areaGeometrySchema } from "./map.schema.js";

export const PADDOCK_TYPES = ["POTRERO", "CORRAL", "PARCELA"];
export const RESOURCE_TYPES = ["PASTURA", "VERDEO", "CAMPO_NATURAL", "MONTE", "CANADA", "RASTROJO", "OTRO"];

const paddockFields = {
  name: z.string().trim().min(3, "El nombre del potrero debe tener al menos 3 caracteres").max(100),
  surfaceHa: z.number().positive("La superficie debe ser mayor a 0").max(100000),
  availableForageKgHa: z.number().nonnegative().max(30000),
  grazingEfficiencyPercent: z.number().min(1).max(100),
  paddockType: z.enum(PADDOCK_TYPES),
  parentPaddockId: z.number().int().positive().nullable(),
  resourceType: z.enum(RESOURCE_TYPES).nullable(),
  resourceDetail: z.string().trim().max(100).nullable(),
  forageCurveId: z.number().int().positive().nullable(),
  targetRestDays: z.number().int().min(1).max(730).nullable(),
  geometry: areaGeometrySchema.nullable(),
};

const parcelNeedsParent = (p) => p.paddockType !== "PARCELA" || p.parentPaddockId;

export const createPaddockSchema = z
  .object({
    farmId: z.number().int().positive("Seleccioná un establecimiento"),
    ...paddockFields,
    surfaceHa: paddockFields.surfaceHa.optional(),
    availableForageKgHa: paddockFields.availableForageKgHa.default(3500.0),
    grazingEfficiencyPercent: paddockFields.grazingEfficiencyPercent.default(55.0),
    paddockType: paddockFields.paddockType.default("POTRERO"),
    parentPaddockId: paddockFields.parentPaddockId.default(null),
    resourceType: paddockFields.resourceType.default(null),
    resourceDetail: paddockFields.resourceDetail.default(null),
    forageCurveId: paddockFields.forageCurveId.default(null),
    targetRestDays: paddockFields.targetRestDays.default(null),
    geometry: paddockFields.geometry.default(null),
  })
  .refine((p) => p.surfaceHa !== undefined || p.geometry, {
    message: "Indicá la superficie o dibujá el potrero en el mapa",
    path: ["surfaceHa"],
  })
  .refine(parcelNeedsParent, { message: "Indicá a qué potrero pertenece la parcela", path: ["parentPaddockId"] });

export const updatePaddockSchema = z
  .object({ ...paddockFields, isActive: z.boolean() })
  .partial()
  .refine((p) => Object.keys(p).length > 0, "No hay cambios para guardar");

export const moveAnimalSchema = z.object({
  newPaddockId: z.coerce.number().int().positive("Seleccioná el potrero de destino"),
  movedAt: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(255).optional(),
});

export const importPaddocksSchema = z.object({
  farmId: z.number().int().positive(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100).transform((n) => (n.length < 3 ? `Potrero ${n}` : n)),
        geometry: areaGeometrySchema,
        paddockId: z.number().int().positive().nullish(),
        paddockType: z.enum(["POTRERO", "CORRAL"]).optional(),
      }),
    )
    .min(1, "No hay formas para importar")
    .max(500, "Se importan hasta 500 formas por vez"),
});
