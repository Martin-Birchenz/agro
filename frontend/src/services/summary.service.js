import api from "./api";

export const getFarmSummary = (farmId, from, to) =>
  api.get("/summary", { params: { farmId, ...(from ? { from } : {}), ...(to ? { to } : {}) } });
