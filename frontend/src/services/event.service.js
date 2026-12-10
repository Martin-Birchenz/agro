import api from "./api";
import { offlineQueue, newClientId, isNetworkError } from "../utils/offlineQueue";

export const listEvents = (params) => api.get("/events", { params });

/** Envía un evento ya armado (con clientId). Lo usa la sincronización. */
export const sendEvent = (payload) => api.post("/events", payload);

/**
 * Registra un evento. Sin conexión, lo guarda en el teléfono y devuelve
 * { queued: true }: se envía solo al volver la señal.
 */
export const createEvent = async (payload, { label } = {}) => {
  const body = { ...payload, clientId: payload.clientId ?? newClientId() };
  try {
    return await sendEvent(body);
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    offlineQueue.add({ clientId: body.clientId, farmId: body.farmId, label: label ?? body.eventType, payload: body });
    return { queued: true, clientId: body.clientId };
  }
};

export const voidEvent = (eventId, reason) => api.post(`/events/${eventId}/void`, { reason });

export const listAttachments = (eventId) => api.get(`/events/${eventId}/attachments`);

export const uploadAttachments = (eventId, files) => {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return api.post(`/events/${eventId}/attachments`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });
};

/** Descarga un adjunto con la sesión y devuelve una URL local (blob). */
export const getAttachmentObjectUrl = async (attachmentId) => {
  const response = await api.get(`/attachments/${attachmentId}`, { responseType: "blob" });
  return URL.createObjectURL(response.data);
};
