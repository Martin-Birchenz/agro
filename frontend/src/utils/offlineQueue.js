/**
 * Cola de registros hechos sin conexión. Se guarda en el teléfono
 * (localStorage), por usuario, y se envía al volver la señal. Cada registro
 * lleva un clientId: si se envía dos veces, el servidor lo guarda una sola vez.
 */
const PREFIX = "agro-offline-queue:";
const listeners = new Set();
let userKey = null;

const read = () => {
  if (!userKey) return [];
  try {
    return JSON.parse(localStorage.getItem(PREFIX + userKey) ?? "[]");
  } catch {
    return [];
  }
};
const write = (items) => {
  if (!userKey) return;
  try {
    localStorage.setItem(PREFIX + userKey, JSON.stringify(items));
  } catch {
    /* almacenamiento lleno o no disponible */
  }
  listeners.forEach((fn) => fn(items));
};

export const offlineQueue = {
  setUser(userId) {
    userKey = userId ? String(userId) : null;
    listeners.forEach((fn) => fn(read()));
  },
  list: read,
  add(item) {
    write([...read(), { ...item, status: "PENDIENTE", queuedAt: new Date().toISOString() }]);
  },
  remove(clientId) {
    write(read().filter((i) => i.clientId !== clientId));
  },
  update(clientId, patch) {
    write(read().map((i) => (i.clientId === clientId ? { ...i, ...patch } : i)));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const newClientId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

/** Error de red (sin respuesta del servidor), a diferencia de un rechazo del servidor. */
export const isNetworkError = (err) => err && err.status === undefined;

let syncing = null;
/**
 * Envía los pendientes en orden. Se detiene si no hay señal; los que el
 * servidor rechaza quedan marcados con el motivo para revisarlos.
 */
export function syncQueue(send) {
  if (syncing) return syncing;
  syncing = (async () => {
    let sent = 0;
    for (const item of read().filter((i) => i.status === "PENDIENTE")) {
      try {
        await send(item.payload);
        offlineQueue.remove(item.clientId);
        sent += 1;
      } catch (err) {
        if (isNetworkError(err)) break;
        offlineQueue.update(item.clientId, { status: "RECHAZADO", error: err.message });
      }
    }
    return sent;
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}
