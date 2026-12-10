/** Series de stock y meses compartidos por los gráficos. */
/** Grupos de stock agrupados en 5 series (máximo de la paleta categórica). */
export const STOCK_SERIES = [
  { key: "vacas", label: "Vacas madre y CUT", groups: ["VACA_MADRE", "CUT"] },
  { key: "reposicion", label: "Reposición", groups: ["REPOSICION"] },
  { key: "crias", label: "Crías al pie", groups: ["CRIA_AL_PIE"] },
  { key: "recria", label: "Recría y engorde", groups: ["RECRIA", "ENGORDE"] },
  { key: "toros", label: "Toros y otros", groups: ["TORO", "OTRO"] },
];

export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const monthLabel = (key) => {
  const [y, m] = key.split("-");
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
};

