import api from "./api";

export const listEvents = (params) => api.get("/events", { params });

export const createEvent = (payload) => api.post("/events", payload);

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
