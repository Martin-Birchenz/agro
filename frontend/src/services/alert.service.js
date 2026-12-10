import api from "./api";

export const getZootechnicalAlerts = (farmId) => api.get("/alerts", { params: { farmId } });
