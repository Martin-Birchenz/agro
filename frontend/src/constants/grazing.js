import { CircleCheck, CircleDashed, Hourglass, Users } from "lucide-react";

export const PADDOCK_TYPE_LABELS = { POTRERO: "Potrero", CORRAL: "Corral", PARCELA: "Parcela" };

export const RESOURCE_LABELS = {
  PASTURA: "Pastura",
  VERDEO: "Verdeo",
  CAMPO_NATURAL: "Campo natural",
  MONTE: "Monte",
  CANADA: "Cañada / bajo",
  RASTROJO: "Rastrojo",
  OTRO: "Otro",
};

export const FEATURE_LABELS = {
  AGUADA: "Aguada",
  INSTALACION: "Instalación",
  CAMINO: "Camino",
  ALAMBRADO: "Alambrado",
  OTRO: "Otro",
};

/**
 * Estado de pastoreo. Los colores de estado van siempre con ícono y etiqueta
 * (nunca el color solo). Ocupado usa el azul de datos: no es bueno ni malo.
 */
export const GRAZING_STATUS = {
  OCUPADO: { label: "Ocupado", color: "#257de0", icon: Users },
  LISTO: { label: "Listo para entrar", color: "#0aac23", icon: CircleCheck },
  DESCANSO: { label: "En descanso", color: "#fbb315", icon: Hourglass },
  SIN_REGISTRO: { label: "Sin registros", color: "#9aa39c", icon: CircleDashed },
  VACIO: { label: "Vacío", color: "#9aa39c", icon: CircleDashed },
};

export const PLOT_COLOR = "#f47230";
export const FEATURE_STYLE = {
  AGUADA: { color: "#1b64be", fill: "#84b9f3" },
  INSTALACION: { color: "#243e2b", fill: "#e8f0ea" },
  CAMINO: { color: "#8a6a3f", dash: "6 6", weight: 3 },
  ALAMBRADO: { color: "#5a665d", dash: "2 6", weight: 2 },
  OTRO: { color: "#5a665d", fill: "#ebe9e2" },
};

/** "Rodeo general, Recría · 3 animales con caravana" */
export function occupantsText(occupants = []) {
  const groups = occupants.filter((o) => o.kind === "GROUP").map((o) => o.name);
  const tagged = occupants.filter((o) => o.kind === "ANIMAL").length;
  const parts = [...groups];
  if (tagged) parts.push(`${tagged} ${tagged === 1 ? "animal" : "animales"} con caravana`);
  return parts.join(", ");
}
