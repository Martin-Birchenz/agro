/** Fecha y hora local en formato de <input type="datetime-local">. */
export function localDateTimeValue(date = new Date()) {
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

/** Fecha local AAAA-MM-DD. */
export function localDateValue(date = new Date()) {
  return localDateTimeValue(date).slice(0, 10);
}

export const formatInt = (n) => Number(n ?? 0).toLocaleString("es-AR");

export const formatDateTime = (value) =>
  new Date(value).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

export const formatDayHeading = (value) =>
  new Date(value).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
