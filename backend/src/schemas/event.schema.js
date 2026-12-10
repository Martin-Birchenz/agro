import { z } from "zod";
import {
  USER_EVENT_TYPES,
  EGRESO_REASONS,
  INGRESO_ORIGINS,
  MIXER_STAGES,
  HERD_GROUP_PURPOSES,
  EVENT_TYPE_CODES,
} from "../config/eventTypes.js";

const id = z.coerce.number().int().positive();

/**
 * Forma general de un evento. Qué campos son obligatorios depende del tipo
 * y lo verifica event.service.js (con mensajes específicos por tipo).
 */
export const createEventSchema = z.object({
  farmId: id,
  eventType: z.enum(USER_EVENT_TYPES, { message: "Tipo de evento inválido" }),
  occurredAt: z
    .string()
    .datetime({ offset: true, message: "Fecha inválida (ISO 8601)" })
    .refine(
      (v) => new Date(v).getTime() <= Date.now() + 5 * 60 * 1000,
      "La fecha del evento no puede ser futura",
    ),
  groupId: id.nullish(),
  toGroupId: id.nullish(),
  paddockId: id.nullish(),
  toPaddockId: id.nullish(),
  categoryId: id.nullish(),
  toCategoryId: id.nullish(),
  animalId: id.nullish(),
  quantity: z.coerce.number().int("La cantidad debe ser entera").min(0).max(100000).nullish(),
  valueNumeric: z.coerce.number().min(0).max(10000000).nullish(),
  stockItemId: id.nullish(),
  stockQuantity: z.coerce.number().positive().max(1000000).nullish(),
  description: z.string().trim().max(5000).nullish(),
  // Generado en el celular para que un registro hecho sin conexión no se duplique al reenviarse
  clientId: z.string().trim().regex(/^[A-Za-z0-9-]{8,64}$/, "Identificador de carga inválido").nullish(),
  details: z
    .object({
      reason: z.enum(EGRESO_REASONS).optional(),
      origin: z.enum(INGRESO_ORIGINS).optional(),
      cause: z.string().trim().max(200).optional(),
      product: z.string().trim().max(150).optional(),
      dose: z.string().trim().max(100).optional(),
      route: z.string().trim().max(60).optional(),
      withdrawalDays: z.coerce.number().int().min(0).max(1000).optional(),
      stage: z.enum(MIXER_STAGES).optional(),
      diet: z.string().trim().max(150).optional(),
      avgWeightKg: z.coerce.number().positive().max(1500).optional(),
      pricePerKg: z.coerce.number().nonnegative().optional(),
      counterpart: z.string().trim().max(150).optional(),
      documentNumber: z.string().trim().max(60).optional(),
    })
    .strict()
    .partial()
    .nullish(),
});

export const listEventsSchema = z.object({
  farmId: id,
  // Instantes ISO: el cliente calcula el inicio del día y el fin (exclusivo)
  // en su zona horaria, así un evento a las 22 h no cae en el día siguiente.
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  types: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").filter(Boolean) : []))
    .refine((arr) => arr.every((t) => EVENT_TYPE_CODES.includes(t)), "Tipo de evento inválido"),
  groupId: id.optional(),
  paddockId: id.optional(),
  includeVoided: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  beforeId: id.optional(),
});

export const voidEventSchema = z.object({
  reason: z.string().trim().min(3, "Indicá el motivo de la anulación").max(255),
});

export const createGroupSchema = z.object({
  farmId: id,
  name: z.string().trim().min(2, "El nombre del lote es obligatorio").max(100),
  purpose: z.enum(HERD_GROUP_PURPOSES).default("OTRO"),
  paddockId: id.nullish(),
  notes: z.string().trim().max(500).nullish(),
});

export const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    purpose: z.enum(HERD_GROUP_PURPOSES),
    notes: z.string().trim().max(500).nullable(),
    isActive: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios para guardar");
