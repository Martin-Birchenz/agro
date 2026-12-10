export const SECTION_LABELS = {
  STOCK: "Stock de hacienda",
  PASTOREO: "Pastoreo",
  FEEDLOT: "Feedlot",
  RESERVAS: "Reservas forrajeras",
  TRABAJO_GANADERO: "Próximos trabajos ganaderos",
  TRABAJO_AGRICOLA: "Próximos trabajos agrícolas",
  VENTAS: "Ventas de hacienda previstas",
  NOVEDADES: "Observaciones y novedades",
};

export const SECTION_HELP = {
  STOCK: "Cabezas contadas por categoría. Con lote asignado se pueden aplicar como recuento.",
  PASTOREO: "Recursos en uso: alfalfa, avena, campo natural, monte, cañadas…",
  FEEDLOT: "Animales encerrados por corral y categoría.",
  RESERVAS: "Rollos, silos, granos y demás reservas.",
  TRABAJO_GANADERO: "Vacunaciones, desparasitaciones y tratamientos a realizar. Se pueden convertir en tareas.",
  TRABAJO_AGRICOLA: "Siembras y labores previstas, con cultivo y variedad. Se pueden convertir en tareas.",
  VENTAS: "Ventas estimadas por categoría y período.",
  NOVEDADES: "Alambrados, aguadas, instalaciones, problemas sanitarios y otros.",
};

const opts = (entries) => entries.map(([value, label]) => ({ value, label }));

export const VISIT_KIND_OPTIONS = {
  PASTOREO: opts([
    ["ALFALFA", "Alfalfa"],
    ["AVENA", "Avena"],
    ["CAMPO_NATURAL", "Campo natural"],
    ["MONTE", "Monte"],
    ["CANADA", "Cañada"],
    ["VERDEO", "Verdeo"],
    ["PASTURA", "Pastura"],
    ["OTRO", "Otro"],
  ]),
  RESERVAS: opts([
    ["ROLLO", "Rollos"],
    ["SILO", "Silo"],
    ["GRANO", "Grano"],
    ["FARDO", "Fardos"],
    ["OTRO", "Otro"],
  ]),
  TRABAJO_GANADERO: opts([
    ["VACUNACION", "Vacunación"],
    ["DESPARASITACION", "Desparasitación"],
    ["TRATAMIENTO", "Tratamiento"],
    ["OTRO", "Otro"],
  ]),
  TRABAJO_AGRICOLA: opts([
    ["SIEMBRA", "Siembra"],
    ["FERTILIZACION", "Fertilización"],
    ["PULVERIZACION", "Pulverización"],
    ["COSECHA", "Cosecha"],
    ["OTRO", "Otro"],
  ]),
  VENTAS: opts([
    ["MENSUAL", "Mensual"],
    ["TRIMESTRAL", "Trimestral"],
    ["CUATRIMESTRAL", "Cuatrimestral"],
    ["SEMESTRAL", "Semestral"],
    ["ANUAL", "Anual"],
    ["OTRO", "Otro"],
  ]),
  NOVEDADES: opts([
    ["ALAMBRADOS", "Alambrados"],
    ["AGUADAS", "Aguadas"],
    ["INSTALACIONES", "Instalaciones"],
    ["SANIDAD", "Sanidad"],
    ["PASTURAS", "Pasturas"],
    ["OTRO", "Otro"],
  ]),
};

export const RESERVE_UNITS = { ROLLO: "unidades", SILO: "tn", GRANO: "tn", FARDO: "unidades", OTRO: "" };

/**
 * Campos de cada sección. type: select | number | text | date | textarea.
 * source: de dónde salen las opciones de un select.
 */
export const SECTION_FIELDS = {
  STOCK: [
    { key: "categoryId", label: "Categoría", type: "select", source: "categories", required: true },
    { key: "groupId", label: "Lote", type: "select", source: "groups", placeholder: "Sin lote" },
    { key: "quantity", label: "Cabezas", type: "number", required: true, step: 1 },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  PASTOREO: [
    { key: "kind", label: "Recurso", type: "select", source: "kind", required: true },
    { key: "paddockId", label: "Potrero", type: "select", source: "paddocks", placeholder: "Otro sector" },
    { key: "label", label: "Sector / detalle", type: "text" },
    { key: "surfaceHa", label: "Superficie (ha)", type: "number", step: 0.1 },
    { key: "quantity", label: "Cabezas", type: "number", step: 1 },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  FEEDLOT: [
    { key: "label", label: "Corral", type: "text", required: true },
    { key: "categoryId", label: "Categoría", type: "select", source: "categories", placeholder: "Mezcla" },
    { key: "quantity", label: "Cabezas", type: "number", required: true, step: 1 },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  RESERVAS: [
    { key: "kind", label: "Tipo", type: "select", source: "kind", required: true },
    { key: "label", label: "Detalle", type: "text", placeholder: "Ej.: rollos de alfalfa" },
    { key: "quantity", label: "Cantidad", type: "number", required: true, step: 0.01 },
    { key: "unit", label: "Unidad", type: "text", required: true },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  TRABAJO_GANADERO: [
    { key: "kind", label: "Trabajo", type: "select", source: "kind", required: true },
    { key: "label", label: "Detalle", type: "text", required: true, placeholder: "Ej.: aftosa, ivermectina" },
    { key: "groupId", label: "Lote", type: "select", source: "groups", placeholder: "Todos" },
    { key: "categoryId", label: "Categoría", type: "select", source: "categories", placeholder: "Todas" },
    { key: "plannedDate", label: "Fecha prevista", type: "date" },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  TRABAJO_AGRICOLA: [
    { key: "kind", label: "Labor", type: "select", source: "kind", required: true },
    { key: "label", label: "Cultivo / variedad", type: "text", required: true, placeholder: "Ej.: sorgo granífero" },
    { key: "plotId", label: "Lote agrícola", type: "select", source: "plots", placeholder: "—" },
    { key: "paddockId", label: "Potrero", type: "select", source: "paddocks", placeholder: "—" },
    { key: "surfaceHa", label: "Superficie (ha)", type: "number", step: 0.1 },
    { key: "plannedDate", label: "Fecha prevista", type: "date" },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  VENTAS: [
    { key: "categoryId", label: "Categoría", type: "select", source: "categories", required: true },
    { key: "quantity", label: "Cabezas", type: "number", required: true, step: 1 },
    { key: "kind", label: "Período", type: "select", source: "kind", required: true },
    { key: "label", label: "Detalle del período", type: "text", placeholder: "Ej.: 1er trimestre 2027" },
    { key: "plannedDate", label: "Fecha estimada", type: "date" },
    { key: "notes", label: "Observaciones", type: "text" },
  ],
  NOVEDADES: [
    { key: "kind", label: "Área", type: "select", source: "kind", required: true },
    { key: "notes", label: "Detalle", type: "textarea", required: true },
  ],
};

export const TASK_TYPE_LABELS = {
  GANADERA: "Ganadera",
  AGRICOLA: "Agrícola",
  SANIDAD: "Vacunación / sanidad",
  INFRAESTRUCTURA: "Infraestructura",
  PASTURAS: "Manejo de pasturas",
  SIEMBRA: "Siembra",
  RECRIA: "Recría",
  MIXER: "Preparación de mixer",
  CAMBIO_PARCELA: "Cambio de parcela",
  CONSULTA: "Consulta / visita",
  OTRO: "Otra",
};
export const TASK_PRIORITY_LABELS = { BAJA: "Baja", MEDIA: "Media", ALTA: "Alta", URGENTE: "Urgente" };
export const TASK_PRIORITY_BADGE = { BAJA: "badge-blue", MEDIA: "badge-green", ALTA: "badge-amber", URGENTE: "badge-red" };
export const TASK_STATUS_LABELS = {
  PENDIENTE: "Pendiente",
  EN_CURSO: "En curso",
  COMPLETADA: "Completada",
  CANCELADA: "Cancelada",
};
