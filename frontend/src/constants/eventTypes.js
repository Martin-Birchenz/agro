import {
  Baby,
  Skull,
  LogIn,
  LogOut,
  ArrowRightLeft,
  Scissors,
  Tags,
  ClipboardList,
  MapPin,
  Syringe,
  Blend,
  CloudRain,
  DoorOpen,
  DoorClosed,
  Map,
  Scale,
  MessageSquare,
} from "lucide-react";

/**
 * Tipos de evento de la bitácora: etiqueta, ícono, color y campos del formulario.
 * fields: qué pide el formulario. required: obligatorios (el backend valida igual).
 */
export const EVENT_TYPES = {
  NACIMIENTO: {
    label: "Nacimiento",
    icon: Baby,
    tone: "green",
    fields: ["group", "categoryCria", "quantity"],
    required: ["group", "categoryCria", "quantity"],
  },
  MUERTE: {
    label: "Muerte",
    icon: Skull,
    tone: "red",
    fields: ["group", "categoryInStock", "quantity", "cause"],
    required: ["group", "categoryInStock", "quantity"],
  },
  INGRESO: {
    label: "Ingreso de hacienda",
    icon: LogIn,
    tone: "green",
    fields: ["group", "category", "quantity", "origin", "counterpart", "avgWeightKg", "documentNumber"],
    required: ["group", "category", "quantity"],
  },
  EGRESO: {
    label: "Egreso / venta",
    icon: LogOut,
    tone: "amber",
    fields: ["group", "categoryInStock", "quantity", "reason", "counterpart", "avgWeightKg", "pricePerKg", "documentNumber"],
    required: ["group", "categoryInStock", "quantity"],
  },
  CAMBIO_LOTE: {
    label: "Cambio de lote",
    icon: ArrowRightLeft,
    tone: "blue",
    fields: ["group", "categoryInStock", "quantity", "toGroup"],
    required: ["group", "categoryInStock", "quantity", "toGroup"],
  },
  DESTETE: {
    label: "Destete",
    icon: Scissors,
    tone: "blue",
    fields: ["group", "categoryCriaInStock", "toCategoryNoCria", "quantity", "toGroupOptional"],
    required: ["group", "categoryCriaInStock", "toCategoryNoCria", "quantity"],
  },
  CAMBIO_CATEGORIA: {
    label: "Cambio de categoría",
    icon: Tags,
    tone: "blue",
    fields: ["group", "categoryInStock", "toCategory", "quantity"],
    required: ["group", "categoryInStock", "toCategory", "quantity"],
  },
  RECUENTO: {
    label: "Recuento",
    icon: ClipboardList,
    tone: "blue",
    fields: ["group", "category", "quantityCounted"],
    required: ["group", "category", "quantityCounted"],
  },
  CAMBIO_POTRERO: {
    label: "Cambio de potrero",
    icon: MapPin,
    tone: "blue",
    fields: ["group", "toPaddock"],
    required: ["group", "toPaddock"],
  },
  TRATAMIENTO: {
    label: "Tratamiento sanitario",
    icon: Syringe,
    tone: "amber",
    fields: ["groupOptional", "quantityOptional", "product", "dose", "route", "withdrawalDays", "stockItem"],
    required: ["product"],
  },
  MIXER: {
    label: "Mixer",
    icon: Blend,
    tone: "amber",
    fields: ["stage", "diet", "kg", "groupOptional"],
    required: ["kg"],
  },
  LLUVIA: {
    label: "Lluvia",
    icon: CloudRain,
    tone: "blue",
    fields: ["mm", "paddockOptional"],
    required: ["mm"],
  },
  APERTURA_PARCELA: { label: "Apertura de parcela", icon: DoorOpen, tone: "green", fields: ["paddock"], required: ["paddock"] },
  CIERRE_PARCELA: { label: "Cierre de parcela", icon: DoorClosed, tone: "amber", fields: ["paddock"], required: ["paddock"] },
  NOVEDAD: {
    label: "Novedad",
    icon: MessageSquare,
    tone: "gray",
    fields: ["paddockOptional", "groupOptional"],
    required: ["description"],
  },
  // Generados por el sistema (no se cargan desde el formulario)
  NUEVO_POTRERO: { label: "Nuevo potrero", icon: Map, tone: "green", system: true },
  PESAJE: { label: "Pesaje", icon: Scale, tone: "gray", system: true },
};

export const USER_EVENT_TYPES = Object.keys(EVENT_TYPES).filter((t) => !EVENT_TYPES[t].system);

export const REASON_LABELS = { VENTA: "Venta", TRASLADO: "Traslado", CONSUMO: "Consumo", OTRO: "Otro" };
export const ORIGIN_LABELS = { COMPRA: "Compra", TRASLADO: "Traslado", CAPITALIZACION: "Capitalización", OTRO: "Otro" };
export const STAGE_LABELS = { PREPARACION: "Preparación", SUMINISTRO: "Suministro" };
export const PURPOSE_LABELS = {
  CRIA: "Cría",
  RECRIA: "Recría",
  ENGORDE: "Engorde",
  FEEDLOT: "Feedlot",
  REPRODUCTORES: "Reproductores",
  OTRO: "Otro",
};
export const SOURCE_LABELS = { WEB: "Web", BALANZA: "Balanza", SISTEMA: "Sistema", IMPORTACION: "Importación" };

/** Resumen en una línea de un evento de la bitácora. */
export function describeEvent(e) {
  const q = e.quantity;
  const heads = q != null ? `${q} cab.` : "";
  const d = e.details || {};
  switch (e.event_type) {
    case "NACIMIENTO":
    case "MUERTE":
    case "INGRESO":
    case "EGRESO":
      if (e.animal_id) return `${e.rfid_tag}${e.to_paddock_name ? ` → ${e.to_paddock_name}` : ""}`;
      return [
        `${heads} ${e.category_name ?? ""}`.trim(),
        e.group_name && `en ${e.group_name}`,
        d.reason && `(${REASON_LABELS[d.reason]})`,
        d.origin && `(${ORIGIN_LABELS[d.origin]})`,
        d.cause && `· ${d.cause}`,
      ]
        .filter(Boolean)
        .join(" ");
    case "CAMBIO_LOTE":
      return `${heads} ${e.category_name} de ${e.group_name} a ${e.to_group_name}`;
    case "DESTETE":
    case "CAMBIO_CATEGORIA":
      return `${heads} ${e.category_name} → ${e.to_category_name} (${e.to_group_name ?? e.group_name})`;
    case "RECUENTO":
      return `${e.group_name} · ${e.category_name}: ${q} cab. contadas (antes ${d.previousCount}, diferencia ${d.difference > 0 ? "+" : ""}${d.difference})`;
    case "CAMBIO_POTRERO":
      return `${e.group_name ?? e.rfid_tag}${q ? ` (${heads})` : ""}: ${e.paddock_name ?? "sin potrero"} → ${e.to_paddock_name}`;
    case "TRATAMIENTO":
      return [
        d.product,
        d.dose && `· ${d.dose}`,
        e.group_name && `· ${e.group_name}`,
        q && `· ${heads}`,
        d.withdrawalDays != null && `· carencia ${d.withdrawalDays} días`,
        e.stock_item_name && `· ${d.stockQuantity} de ${e.stock_item_name}`,
      ]
        .filter(Boolean)
        .join(" ");
    case "MIXER":
      return `${STAGE_LABELS[d.stage] ?? ""} ${Number(e.value_numeric).toLocaleString("es-AR")} kg${d.diet ? ` · ${d.diet}` : ""}${e.group_name ? ` · ${e.group_name}` : ""}`;
    case "LLUVIA":
      return `${Number(e.value_numeric).toLocaleString("es-AR")} mm${e.paddock_name ? ` · ${e.paddock_name}` : ""}`;
    case "APERTURA_PARCELA":
    case "CIERRE_PARCELA":
    case "NUEVO_POTRERO":
      return e.paddock_name ?? "";
    case "PESAJE":
      return e.animal_id ? `${e.rfid_tag}: ${e.value_numeric} kg` : e.description;
    default:
      return [e.group_name, e.paddock_name].filter(Boolean).join(" · ");
  }
}
