/**
 * Categorías de ingresos y egresos. `activity` es la actividad que se
 * propone por defecto al elegir la categoría (se puede cambiar).
 */
export const EXPENSE_CATEGORIES = {
  COMPRA_HACIENDA: { label: "Compra de hacienda", activity: "GANADERIA" },
  SANIDAD: { label: "Sanidad y veterinaria", activity: "GANADERIA" },
  ALIMENTACION: { label: "Alimentación y suplementos", activity: "GANADERIA" },
  SEMILLAS: { label: "Semillas", activity: "AGRICULTURA" },
  AGROQUIMICOS: { label: "Agroquímicos", activity: "AGRICULTURA" },
  FERTILIZANTES: { label: "Fertilizantes", activity: "AGRICULTURA" },
  CONTRATISTAS: { label: "Contratistas y labores", activity: "AGRICULTURA" },
  COSECHA_FLETE: { label: "Cosecha, flete y secada", activity: "AGRICULTURA" },
  COMBUSTIBLE: { label: "Combustible", activity: "GENERAL" },
  SUELDOS: { label: "Sueldos y cargas sociales", activity: "GENERAL" },
  HONORARIOS: { label: "Honorarios profesionales", activity: "GENERAL" },
  ARRENDAMIENTO: { label: "Arrendamiento", activity: "GENERAL" },
  IMPUESTOS: { label: "Impuestos y tasas", activity: "GENERAL" },
  FLETES: { label: "Fletes", activity: "GENERAL" },
  COMISIONES: { label: "Comisiones y gastos comerciales", activity: "GENERAL" },
  MANTENIMIENTO: { label: "Mantenimiento e instalaciones", activity: "GENERAL" },
  MAQUINARIA: { label: "Maquinaria y repuestos", activity: "GENERAL" },
  SEGUROS: { label: "Seguros", activity: "GENERAL" },
  SERVICIOS: { label: "Servicios (luz, internet, etc.)", activity: "GENERAL" },
  OTROS_EGRESOS: { label: "Otros gastos", activity: "GENERAL" },
};

export const INCOME_CATEGORIES = {
  VENTA_HACIENDA: { label: "Venta de hacienda", activity: "GANADERIA" },
  VENTA_GRANOS: { label: "Venta de granos y forraje", activity: "AGRICULTURA" },
  SERVICIOS_PRESTADOS: { label: "Servicios prestados (pastoreo, labores)", activity: "GENERAL" },
  ARRENDAMIENTO_COBRADO: { label: "Arrendamiento cobrado", activity: "GENERAL" },
  OTROS_INGRESOS: { label: "Otros ingresos", activity: "GENERAL" },
};

export const ACTIVITIES = ["GANADERIA", "AGRICULTURA", "GENERAL"];
export const CURRENCIES = ["ARS", "USD"];

export const categoriesFor = (direction) => (direction === "INGRESO" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES);
