import { z } from "zod";

const id = z.coerce.number().int().positive();
const optId = id.nullish();
const qty = z.coerce.number().min(0).max(10000000);
const text = (max) => z.string().trim().max(max);
const date = z.string().date("Fecha inválida (AAAA-MM-DD)");

/** Opciones de cada sección (también las usa el PDF y el frontend). */
export const VISIT_OPTIONS = {
  PASTOREO: ["ALFALFA", "AVENA", "CAMPO_NATURAL", "MONTE", "CANADA", "VERDEO", "PASTURA", "OTRO"],
  RESERVAS: ["ROLLO", "SILO", "GRANO", "FARDO", "OTRO"],
  TRABAJO_GANADERO: ["VACUNACION", "DESPARASITACION", "TRATAMIENTO", "OTRO"],
  TRABAJO_AGRICOLA: ["SIEMBRA", "FERTILIZACION", "PULVERIZACION", "COSECHA", "OTRO"],
  VENTAS: ["MENSUAL", "TRIMESTRAL", "CUATRIMESTRAL", "SEMESTRAL", "ANUAL", "OTRO"],
  NOVEDADES: ["ALAMBRADOS", "AGUADAS", "INSTALACIONES", "SANIDAD", "PASTURAS", "OTRO"],
};

const base = { id: optId, notes: text(1000).nullish() };
// Todo es opcional: en cada recorrida se completa solo lo que se relevó
const optText = (max) => text(max).nullish().transform((v) => (v ? v : null));
const optKind = (options) => z.enum(options).nullish().or(z.literal("").transform(() => null));
const optNum = (schema) => z.preprocess((v) => (v === "" ? null : v), schema.nullish());
const heads = z.coerce.number().int("Las cabezas deben ser un número entero").min(0).max(1000000);

/** Cada sección define qué columnas usa. Ninguna es obligatoria. */
const itemSchema = z.discriminatedUnion("section", [
  z.object({
    ...base,
    section: z.literal("STOCK"),
    categoryId: optId,
    groupId: optId,
    quantity: optNum(heads),
  }),
  z.object({
    ...base,
    section: z.literal("PASTOREO"),
    kind: optKind(VISIT_OPTIONS.PASTOREO),
    paddockId: optId,
    label: optText(150),
    surfaceHa: optNum(qty),
    quantity: optNum(qty),
  }),
  z.object({
    ...base,
    section: z.literal("FEEDLOT"),
    label: optText(150),
    categoryId: optId,
    quantity: optNum(heads),
  }),
  z.object({
    ...base,
    section: z.literal("RESERVAS"),
    kind: optKind(VISIT_OPTIONS.RESERVAS),
    label: optText(150),
    quantity: optNum(qty),
    unit: optText(20),
  }),
  z.object({
    ...base,
    section: z.literal("TRABAJO_GANADERO"),
    kind: optKind(VISIT_OPTIONS.TRABAJO_GANADERO),
    label: optText(150),
    groupId: optId,
    categoryId: optId,
    plannedDate: date.nullish().or(z.literal("").transform(() => null)),
  }),
  z.object({
    ...base,
    section: z.literal("TRABAJO_AGRICOLA"),
    kind: optKind(VISIT_OPTIONS.TRABAJO_AGRICOLA),
    label: optText(150),
    plotId: optId,
    paddockId: optId,
    surfaceHa: optNum(qty),
    plannedDate: date.nullish().or(z.literal("").transform(() => null)),
  }),
  z.object({
    ...base,
    section: z.literal("VENTAS"),
    categoryId: optId,
    quantity: optNum(heads),
    kind: optKind(VISIT_OPTIONS.VENTAS),
    label: optText(150),
    plannedDate: date.nullish().or(z.literal("").transform(() => null)),
  }),
  z.object({
    ...base,
    section: z.literal("NOVEDADES"),
    kind: optKind(VISIT_OPTIONS.NOVEDADES),
  }),
]);

const CONTENT_KEYS = ["kind", "categoryId", "groupId", "paddockId", "plotId", "label", "quantity", "unit", "surfaceHa", "plannedDate", "notes"];
/** Una fila sin ningún dato no se guarda (por ejemplo, una agregada y dejada en blanco). */
export const hasContent = (item) =>
  CONTENT_KEYS.some((k) => item[k] !== null && item[k] !== undefined && String(item[k]).trim() !== "");

export const visitSchema = z.object({
  farmId: id,
  visitedAt: z
    .string()
    .datetime({ offset: true, message: "Fecha inválida" })
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60 * 1000, "La fecha no puede ser futura"),
  visitorName: text(120).nullish(),
  status: z.enum(["BORRADOR", "FINALIZADA"]).default("BORRADOR"),
  generalNotes: text(10000).nullish(),
  items: z.array(itemSchema).max(500).default([]).transform((items) => items.filter(hasContent)),
});

export const listVisitsSchema = z.object({
  farmId: id,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// ---------- Tareas ----------
export const TASK_TYPES = [
  "GANADERA",
  "AGRICOLA",
  "SANIDAD",
  "INFRAESTRUCTURA",
  "PASTURAS",
  "SIEMBRA",
  "RECRIA",
  "MIXER",
  "CAMBIO_PARCELA",
  "CONSULTA",
  "OTRO",
];
export const TASK_PRIORITIES = ["BAJA", "MEDIA", "ALTA", "URGENTE"];
export const TASK_STATUS = ["PENDIENTE", "EN_CURSO", "COMPLETADA", "CANCELADA"];

const taskFields = {
  title: text(150).min(3, "El título es obligatorio"),
  description: text(5000).nullish(),
  taskType: z.enum(TASK_TYPES),
  priority: z.enum(TASK_PRIORITIES),
  status: z.enum(TASK_STATUS),
  dueDate: date.nullish(),
  assigneeUserId: optId,
  assigneeName: text(120).nullish(),
  groupId: optId,
  paddockId: optId,
  completionNotes: text(1000).nullish(),
  completionEventId: optId,
};

export const createTaskSchema = z.object({
  farmId: id,
  ...taskFields,
  taskType: taskFields.taskType.default("OTRO"),
  priority: taskFields.priority.default("MEDIA"),
  status: taskFields.status.default("PENDIENTE"),
});

export const updateTaskSchema = z
  .object(taskFields)
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios para guardar");

export const listTasksSchema = z.object({
  farmId: id,
  status: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").filter(Boolean) : []))
    .refine((a) => a.every((s) => TASK_STATUS.includes(s)), "Estado inválido"),
  assignee: z.enum(["me"]).optional(),
  overdue: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  visitId: id.optional(),
});
