/** Formato de importes: USD sin decimales para totales, con 2 para precios unitarios. */
export const usd = (n, d = 0) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? "—"
    : `USD ${Number(n).toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const ars = (n) => (n === null || n === undefined ? "—" : `$ ${Number(n).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`);
export const money = (currency, n) => (currency === "ARS" ? ars(n) : usd(n, 2));
export const signedUsd = (n) => (n > 0 ? `+${usd(n)}` : usd(n));
