import api from "./api";

export const getFarmMap = (farmId) => api.get("/map", { params: { farmId } });
export const saveFarmView = (farmId, view) => api.put(`/map/farms/${farmId}/view`, view);
export const setPlotGeometry = (plotId, geometry, updateSurface = true) =>
  api.put(`/map/plots/${plotId}/geometry`, { geometry, updateSurface });
export const createFeature = (payload) => api.post("/map/features", payload);
export const updateFeature = (featureId, payload) => api.put(`/map/features/${featureId}`, payload);
export const deleteFeature = (featureId) => api.delete(`/map/features/${featureId}`);

export const createPaddock = (payload) => api.post("/paddocks", payload);
export const updatePaddock = (paddockId, payload) => api.put(`/paddocks/${paddockId}`, payload);

export const getGrazingStatus = (farmId) => api.get("/grazing/status", { params: { farmId } });
export const getOccupancyCalendar = (farmId, from, to) => api.get("/grazing/calendar", { params: { farmId, from, to } });
export const getPaddockHistory = (paddockId) => api.get(`/grazing/paddocks/${paddockId}/history`);
export const estimateGrazing = (groupId, paddockId) => api.get("/grazing/estimate", { params: { groupId, paddockId } });
export const listGrazingPlans = (farmId, includeClosed = false) =>
  api.get("/grazing/plans", { params: { farmId, ...(includeClosed ? { includeClosed: true } : {}) } });
export const createGrazingPlan = (payload) => api.post("/grazing/plans", payload);
export const updateGrazingPlan = (planId, payload) => api.put(`/grazing/plans/${planId}`, payload);
export const cancelGrazingPlan = (planId) => api.post(`/grazing/plans/${planId}/cancel`);
export const executeGrazingPlan = (planId, payload = {}) => api.post(`/grazing/plans/${planId}/execute`, payload);
