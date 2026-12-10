/** Textos de las secciones y opciones de la recorrida (PDF y mensajes). */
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

export const SECTION_ORDER = Object.keys(SECTION_LABELS);

export const KIND_LABELS = {
  // Pastoreo
  ALFALFA: "Alfalfa",
  AVENA: "Avena",
  CAMPO_NATURAL: "Campo natural",
  MONTE: "Monte",
  CANADA: "Cañada",
  VERDEO: "Verdeo",
  PASTURA: "Pastura",
  // Reservas
  ROLLO: "Rollos",
  SILO: "Silo",
  GRANO: "Grano",
  FARDO: "Fardos",
  // Trabajos ganaderos
  VACUNACION: "Vacunación",
  DESPARASITACION: "Desparasitación",
  TRATAMIENTO: "Tratamiento",
  // Trabajos agrícolas
  SIEMBRA: "Siembra",
  FERTILIZACION: "Fertilización",
  PULVERIZACION: "Pulverización",
  COSECHA: "Cosecha",
  // Ventas
  MENSUAL: "Mensual",
  TRIMESTRAL: "Trimestral",
  CUATRIMESTRAL: "Cuatrimestral",
  SEMESTRAL: "Semestral",
  ANUAL: "Anual",
  // Novedades
  ALAMBRADOS: "Alambrados",
  AGUADAS: "Aguadas",
  INSTALACIONES: "Instalaciones",
  SANIDAD: "Sanidad",
  PASTURAS: "Pasturas",
  OTRO: "Otro",
};
