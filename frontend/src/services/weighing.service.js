import api from "./api";

export const registerManualWeighing = (payload) => api.post("/weighings/manual", payload);

export const voidWeighing = (weighingId, reason) =>
  api.post(`/weighings/${weighingId}/void`, { reason });

export const getAnimalFiche = (rfidTag) => api.get(`/weighings/fiche/${rfidTag}`);

export const getCategories = () => api.get("/animals/categories");

export const registerAnimalManual = (payload) => api.post("/animals", payload);
