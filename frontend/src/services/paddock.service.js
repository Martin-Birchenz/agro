import api from "./api";

export const getPaddocksList = (farmId) => api.get("/paddocks", { params: { farmId } });

export const getPaddockMetrics = (paddockId) => api.get(`/paddocks/${paddockId}/metrics`);

export const getPaddockMovements = (paddockId) => api.get(`/paddocks/${paddockId}/movements`);

export const createPaddock = (payload) => api.post("/paddocks", payload);

export const moveAnimalPaddock = (animalId, newPaddockId, notes) =>
  api.put(`/paddocks/animals/${animalId}/move`, { newPaddockId, notes });
