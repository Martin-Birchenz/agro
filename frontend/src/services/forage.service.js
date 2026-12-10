import api from "./api";

export const getForageBudget = (farmId, { months = 12, scenarioId } = {}) =>
  api.get("/forage/budget", { params: { farmId, months, ...(scenarioId ? { scenarioId } : {}) } });
export const listCurves = (farmId) => api.get("/forage/curves", { params: { farmId } });
export const createCurve = (payload) => api.post("/forage/curves", payload);
export const updateCurve = (curveId, payload) => api.put(`/forage/curves/${curveId}`, payload);
export const deleteCurve = (curveId, farmId) => api.delete(`/forage/curves/${curveId}`, { params: { farmId } });
export const createReservePlan = (payload) => api.post("/forage/reserve-plans", payload);
export const deleteReservePlan = (planId) => api.delete(`/forage/reserve-plans/${planId}`);

export const getProjection = (farmId, scenarioId) =>
  api.get("/projection", { params: { farmId, ...(scenarioId ? { scenarioId } : {}) } });
export const previewProjection = (farmId, params) => api.post("/projection/preview", { farmId, params });
export const listScenarios = (farmId) => api.get("/projection/scenarios", { params: { farmId } });
export const createScenario = (payload) => api.post("/projection/scenarios", payload);
export const updateScenario = (scenarioId, payload) => api.put(`/projection/scenarios/${scenarioId}`, payload);
export const deleteScenario = (scenarioId) => api.delete(`/projection/scenarios/${scenarioId}`);
