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

/** Cada sección define qué columnas usa y cuáles son obligatorias. */
const itemSchema = z.discriminatedUnion("section", [
  z.object({
    ...base,
    section: z.literal("STOCK"),
    categoryId: id,
    groupId: optId,
    quantity: z.coerce.number().int("Las cabezas deben ser un número entero").min(0).max(1000000),
  }),
  z.object({
    ...base,
    section: z.literal("PASTOREO"),
    kind: z.enum(VISIT_OPTIONS.PASTOREO),
    paddockId: optId,
    label: text(150).nullish(),
    surfaceHa: qty.nullish(),
    quantity: qty.nullish(),
  }),
  z.object({
    ...base,
    section: z.literal("FEEDLOT"),
    label: text(150).min(1, "Indicá el corral"),
    categoryId: optId,
    quantity: z.coerce.number().int().min(0).max(1000000),
  }),
  z.object({
    ...base,
    section: z.literal("RESERVAS"),
    kind: z.enum(VISIT_OPTIONS.RESERVAS),
    label: text(150).nullish(),
    quantity: qty,
    unit: text(20).min(1, "Indicá la unidad"),
  }),
  z.object({
    ...base,
    section: z.literal("TRABAJO_GANADERO"),
    kind: z.enum(VISIT_OPTIONS.TRABAJO_GANADERO),
    label: text(150).min(1, "Indicá el trabajo (p. ej. vacuna aftosa)"),
    groupId: optId,
    categoryId: optId,
    plannedDate: date.nullish(),
  }),
  z.object({
    ...base,
    section: z.literal("TRABAJO_AGRICOLA"),
    kind: z.enum(VISIT_OPTIONS.TRABAJO_AGRICOLA),
    label: text(150).min(1, "Indicá el cultivo o la variedad"),
    plotId: optId,
    paddockId: optId,
    surfaceHa: qty.nullish(),
    plannedDate: date.nullish(),
  }),
  z.object({
    ...base,
    section: z.literal("VENTAS"),
    categoryId: id,
    quantity: z.coerce.number().int().min(1).max(1000000),
    kind: z.enum(VISIT_OPTIONS.VENTAS),
    label: text(150).nullish(),
    plannedDate: date.nullish(),
  }),
  z.object({
    ...base,
    section: z.literal("NOVEDADES"),
    kind: z.enum(VISIT_OPTIONS.NOVEDADES),
    notes: text(1000).min(3, "Describí la novedad"),
  }),
]);

export const visitSchema = z.object({
  farmId: id,
  visitedAt: z
    .string()
    .datetime({ offset: true, message: "Fecha inválida" })
    .refine((v) => new Date(v).getTime() <= Date.now() + 5 * 60 * 1000, "La fecha no puede ser futura"),
  visitorName: text(120).nullish(),
  status: z.enum(["BORRADOR", "FINALIZADA"]).default("BORRADOR"),
  generalNotes: text(10000).nullish(),
  items: z.array(itemSchema).max(500).default([]),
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
