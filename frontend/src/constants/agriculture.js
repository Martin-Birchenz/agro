export const CROP_LABELS = {
  SOJA_1RA: "Soja de 1ra",
  SOJA_2DA: "Soja de 2da",
  MAIZ: "Maíz",
  TRIGO: "Trigo",
  GIRASOL: "Girasol",
  SORGO: "Sorgo granífero",
  CEBADA: "Cebada",
  MAIZ_SILO: "Maíz para silo",
  SORGO_FORRAJERO: "Sorgo forrajero",
  AVENA: "Avena / verdeo",
  PASTURA: "Pastura",
};
export const FORAGE_CROPS = new Set(["MAIZ_SILO", "SORGO_FORRAJERO", "AVENA", "PASTURA"]);

export const CAMPAIGN_STATUS = {
  PLANIFICADO: { label: "Planificado", badge: "" },
  SEMBRADO: { label: "Sembrado", badge: "badge-green" },
  EN_DESARROLLO: { label: "En desarrollo", badge: "badge-green" },
  COSECHADO: { label: "Cosechado", badge: "badge-amber" },
  CANCELADO: { label: "Cancelado", badge: "badge-red" },
};

export const LABOR_LABELS = {
  BARBECHO: "Barbecho",
  PULVERIZACION: "Pulverización",
  SIEMBRA: "Siembra",
  FERTILIZACION: "Fertilización",
  COSECHA: "Cosecha",
};

export const HARVEST_DESTINATIONS = {
  VENTA: "Venta directa",
  ACOPIO: "Acopio / cooperativa",
  GALPON: "Queda en el campo (galpón o silo bolsa)",
  RESERVA_FORRAJERA: "Reserva forrajera (silo, rollos)",
};

/** Campaña agrícola en curso (julio a junio), p. ej. "2026/2027". */
export function currentSeason(date = new Date()) {
  const y = date.getFullYear();
  return date.getMonth() >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}
