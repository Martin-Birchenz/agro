import api from "./api";

export const listDiets = (farmId, includeInactive = false) =>
  api.get("/feeding/diets", { params: { farmId, ...(includeInactive ? { includeInactive: true } : {}) } });
export const createDiet = (payload) => api.post("/feeding/diets", payload);
export const updateDiet = (dietId, payload) => api.put(`/feeding/diets/${dietId}`, payload);

export const listFeedLoads = (farmId) => api.get("/feeding/loads", { params: { farmId } });
export const createFeedLoad = (payload) => api.post("/feeding/loads", payload);
export const voidFeedLoad = (loadId, reason) => api.post(`/feeding/loads/${loadId}/void`, { reason });

export const getFeedReserves = (farmId) => api.get("/feeding/reserves", { params: { farmId } });

export const listProductionGroups = (farmId) => api.get("/production/groups", { params: { farmId } });
export const getProductionGroup = (groupId) => api.get(`/production/groups/${groupId}`);
export const createGroupWeighing = (groupId, payload) => api.post(`/production/groups/${groupId}/weighings`, payload);
export const voidGroupWeighing = (weighingId, reason) => api.post(`/production/weighings/${weighingId}/void`, { reason });
